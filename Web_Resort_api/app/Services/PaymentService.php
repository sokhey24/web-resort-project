<?php

namespace App\Services;

use App\Support\OperationalLogger;
use App\Models\Booking;
use App\Models\FoodOrder;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\PaymentTransaction;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

class PaymentService
{
    public const STATUSES = ['pending', 'paid', 'failed', 'refunded'];

    public const METHODS = ['cash', 'credit_card', 'bank_transfer', 'qr_code', 'online'];

    public const METHOD_MAP = [
        'cash' => 'cash',
        'credit_card' => 'credit_card',
        'debit_card' => 'credit_card',
        'bank_transfer' => 'bank_transfer',
        'qr_code' => 'qr_code',
        'online' => 'online',
    ];

    public function __construct(
        protected PaymentReceiptService $receipts,
        protected BakongKhqrService $khqr,
        protected ResortAccessService $resortAccess,
        protected BranchAccessService $branchAccess,
    ) {}

    public function paginateResort(array $filters, User $user): LengthAwarePaginator
    {
        $filters['source'] = $filters['source'] ?? 'resort';

        return $this->paginate($filters, $user);
    }

    public function paginate(array $filters, User $user): LengthAwarePaginator
    {
        $source = $filters['source'] ?? 'resort';
        $query = Payment::query()->with(['guest', 'transactions']);

        if ($source === 'restaurant') {
            $query->where('source', 'restaurant')
                ->with(['reference']);
            $this->applyRestaurantScope($query, $user, $filters);
        } elseif ($source === 'all') {
            $query->with([
                'booking.resort',
                'booking.rooms.roomType',
                'booking.rooms.branch',
                'reference',
            ]);
            $this->applyCombinedScope($query, $user, $filters);
        } else {
            $query->with(['booking.resort', 'booking.rooms.roomType', 'booking.rooms.branch'])
                ->where(function ($q) {
                    $q->where('source', 'resort')
                        ->orWhere(function ($legacy) {
                            $legacy->whereNull('source')->whereNotNull('booking_id');
                        });
                });
            $this->applyResortScope($query, $user, $filters);
        }

        $this->applyListFilters($query, $filters, $source);

        $perPage = min(50, max(1, (int) ($filters['per_page'] ?? 10)));

        $this->applyListSort($query, $filters);

        return $query->paginate($perPage);
    }

    public function stats(array $filters, User $user): array
    {
        $source = $filters['source'] ?? 'resort';
        $query = Payment::query();

        if ($source === 'restaurant') {
            $query->where('source', 'restaurant');
            $this->applyRestaurantScope($query, $user, $filters);
        } elseif ($source === 'all') {
            $this->applyCombinedScope($query, $user, $filters);
        } else {
            $query->where(function ($q) {
                $q->where('source', 'resort')
                    ->orWhere(function ($legacy) {
                        $legacy->whereNull('source')->whereNotNull('booking_id');
                    });
            });
            $this->applyResortScope($query, $user, $filters);
        }

        $this->applyListFilters($query, $filters, $source, false, 'paid_at');

        $paidQuery = (clone $query)->where('status', 'paid');
        $paid = (float) (clone $paidQuery)->sum('paid_amount');
        $refundsOnPaid = (float) (clone $paidQuery)->sum('refund_amount');
        $netCollected = $paid - $refundsOnPaid;
        $pending = (clone $query)->where('status', 'pending')->sum('amount');
        $refunded = (clone $query)->whereIn('status', ['paid', 'refunded'])->sum('refund_amount');

        $outstanding = 0.0;
        if ($source !== 'restaurant') {
            $bookingQ = Booking::query();
            $this->applyBookingResortScope($bookingQ, $user, $filters['resort_id'] ?? null);
            $this->branchAccess->applyBookingBranchScope($bookingQ, $user, $filters['branch_id'] ?? null);
            $outstanding = round((float) $bookingQ->sum('balance_due'), 2);
        }

        $reconciliationQ = (clone $query)->where(function ($q) {
            $q->where('needs_reconciliation', true)
                ->orWhere('status', 'reconciliation_needed');
        });

        return [
            'collected' => round((float) $paid, 2),
            'pending' => round((float) $pending, 2),
            'refunded' => round((float) $refunded, 2),
            'paid_count' => (clone $query)->where('status', 'paid')->count(),
            'pending_count' => (clone $query)->where('status', 'pending')->count(),
            'refunded_count' => (clone $query)->where('status', 'refunded')->count(),
            'reconciliation_count' => $reconciliationQ->count(),
            'outstanding' => $outstanding,
        ];
    }

    public function assertAccessible(Payment $payment, User $user): void
    {
        if ($this->resortAccess->bypassesResortScope($user)) {
            return;
        }

        if ($user->isGuestAccount()) {
            if ((int) $payment->user_id !== (int) $user->id) {
                abort(403, 'You cannot access this payment.');
            }

            return;
        }

        $assigned = $user->resorts()->pluck('resorts.id');

        if ($payment->source === 'restaurant') {
            $payment->loadMissing('reference.restaurantTable', 'reference.branch');
            /** @var FoodOrder|null $order */
            $order = $payment->reference;
            if (! $order) {
                abort(403, 'You cannot access payments for this restaurant.');
            }

            $branchId = (int) ($order->branch_id ?? $order->restaurantTable?->branch_id ?? 0);
            if ($branchId && ! $this->branchAccess->bypassesBranchScope($user)) {
                $assignedBranches = $this->branchAccess->assignedBranchIds($user);
                if ($assignedBranches === [] || ! in_array($branchId, $assignedBranches, true)) {
                    abort(403, 'You cannot access payments for this restaurant branch.');
                }

                return;
            }

            $resortId = (int) ($order->restaurantTable?->resort_id ?? 0);
            if ($resortId && ! $assigned->contains($resortId)) {
                abort(403, 'You cannot access payments for this restaurant.');
            }

            return;
        }

        $payment->loadMissing('booking');
        if (! $assigned->contains((int) $payment->booking?->resort_id)) {
            abort(403, 'You cannot access payments for this resort.');
        }
    }

    public function createResortPayment(array $input, User $actor): Payment
    {
        if ($actor->isGuestAccount()) {
            throw ValidationException::withMessages([
                'payment' => ['Direct payment creation is prohibited. Use authorized KHQR or Stripe checkout.'],
            ]);
        }

        $booking = Booking::with(['rooms', 'payments'])->find($input['booking_id'] ?? $input['reference_id'] ?? null);
        if (! $booking) {
            throw ValidationException::withMessages(['booking_id' => ['Booking not found.']]);
        }
        $this->assertBookingPayable($booking, $actor);

        $methodKey = $input['payment_method'] ?? $input['method'] ?? 'cash';
        $method = self::METHOD_MAP[$methodKey] ?? null;
        if (! $method) {
            throw ValidationException::withMessages(['payment_method' => ['Unsupported payment method.']]);
        }

        $totals = $this->bookingTotals($booking);
        $remaining = app(FolioService::class)->outstandingBalance($booking);
        if ($remaining <= 0) {
            throw ValidationException::withMessages(['amount' => ['This booking is already fully paid.']]);
        }

        $requested = isset($input['amount']) ? (float) $input['amount'] : $remaining;
        if ($requested <= 0) {
            throw ValidationException::withMessages(['amount' => ['Payment amount must be greater than zero.']]);
        }
        if ($requested > $remaining + 0.009) {
            throw ValidationException::withMessages(['amount' => ['Payment exceeds remaining balance of '.$remaining.'.']]);
        }

        $status = $input['status'] ?? 'paid';
        if (! in_array($status, self::STATUSES, true)) {
            throw ValidationException::withMessages(['status' => ['Invalid payment status.']]);
        }

        $paidAmount = $status === 'paid' ? $requested : 0.0;
        $chargesTotal = app(FolioService::class)->ledgerFor($booking)['charges_total'];
        $ratio = $chargesTotal > 0 ? ($requested / $chargesTotal) : 1;

        return DB::transaction(function () use ($booking, $actor, $method, $methodKey, $totals, $requested, $status, $paidAmount, $ratio, $input) {
            $payment = Payment::create([
                'booking_id' => $booking->id,
                'user_id' => $booking->user_id,
                'source' => 'resort',
                'reference_type' => Booking::class,
                'reference_id' => $booking->id,
                'amount' => $requested,
                'method' => $method,
                'payment_method' => $methodKey,
                'gateway' => $input['gateway'] ?? null,
                'payment_reference' => $input['payment_reference'] ?? null,
                'currency' => $input['currency'] ?? 'USD',
                'subtotal' => round($totals['subtotal'] * $ratio, 2),
                'discount' => round($totals['discount'] * $ratio, 2),
                'tax' => round($totals['tax'] * $ratio, 2),
                'service_charge' => round($totals['service'] * $ratio, 2),
                'paid_amount' => $paidAmount,
                'balance' => round($requested - $paidAmount, 2),
                'status' => $status,
                'paid_at' => $status === 'paid' ? now() : null,
                'note' => $input['note'] ?? null,
                'created_by' => $actor->id,
                'transaction_ref' => $input['transaction_ref'] ?? ('TXN-'.strtoupper(uniqid())),
            ]);

            PaymentTransaction::create([
                'payment_id' => $payment->id,
                'gateway' => $payment->gateway,
                'gateway_ref' => $payment->transaction_ref,
                'amount' => $requested,
                'status' => $status === 'failed' ? 'failed' : ($status === 'paid' ? 'success' : 'pending'),
                'response_data' => ['type' => 'charge', 'booking_id' => $booking->id],
            ]);

            $fresh = $booking->fresh(['payments', 'invoice']);
            $this->syncBookingBalance($fresh);
            $fresh->refresh();
            $this->upsertInvoice($fresh, $payment, $totals);

            if ($status === 'paid') {
                $bookingId = (int) $booking->id;
                $paymentId = (int) $payment->id;
                DB::afterCommit(function () use ($bookingId, $paymentId) {
                    event(new \App\Events\BookingPaid($bookingId, $paymentId));
                });
            }

            return $payment->fresh(['guest', 'booking.rooms.roomType', 'booking.invoice', 'transactions']);
        });
    }

    public function refund(Payment $payment, float $amount, User $actor, ?string $reason = null): Payment
    {
        $amount = round($amount, 2);
        if ($amount <= 0) {
            throw ValidationException::withMessages(['refund_amount' => ['Refund amount must be greater than zero.']]);
        }

        return DB::transaction(function () use ($payment, $amount, $actor, $reason) {
            // Serialise concurrent refunds: re-read the row under a write lock before checking limits.
            /** @var Payment $p */
            $p = Payment::whereKey($payment->id)->lockForUpdate()->firstOrFail();

            if ($p->needs_reconciliation) {
                throw ValidationException::withMessages(['status' => ['Cannot refund while payment is pending reconciliation.']]);
            }

            if (! in_array($p->status, ['paid', 'refunded'], true) || (float) $p->paid_amount <= 0) {
                throw ValidationException::withMessages(['status' => ['Only paid payments can be refunded.']]);
            }

            $alreadyRefunded = round((float) $p->refund_amount, 2);
            $open = round((float) $p->paid_amount - $alreadyRefunded, 2);
            if ($open <= 0) {
                throw ValidationException::withMessages(['refund_amount' => ['This payment has already been fully refunded.']]);
            }
            if ($amount > $open) {
                throw ValidationException::withMessages(['refund_amount' => ['Refund amount must be between 0.01 and '.number_format($open, 2, '.', '').'.']]);
            }

            $note = $reason;
            $gatewayRef = 'REFUND-'.($p->payment_id ?? $p->id);
            $txStatus = 'success';
            $responseData = ['type' => 'refund', 'reason' => $reason];

            if ($p->gateway === 'stripe') {
                // Deterministic key: a retry of the same refund (same prior total + amount) is deduplicated by Stripe.
                $idempotencyKey = sprintf('refund:%d:%d:%d', $p->id, (int) round($alreadyRefunded * 100), (int) round($amount * 100));
                $stripeRefund = app(StripePaymentService::class)->refund($p, $amount, $idempotencyKey);
                $gatewayRef = $stripeRefund['id'];
                $responseData['stripe_refund'] = $stripeRefund;
            } elseif ($p->gateway === 'bakong') {
                // KHQR/Bakong has no refund API: finance must return the money manually.
                $note = trim(($reason ? $reason.' ' : '').'[manual bakong refund required]');
                $txStatus = 'pending';
                $responseData['manual_refund_required'] = true;
            }

            $totalRefunded = round($alreadyRefunded + $amount, 2);
            $fullyRefunded = $totalRefunded >= round((float) $p->paid_amount, 2) - 0.009;

            $p->update([
                'status' => $fullyRefunded ? 'refunded' : 'paid',
                'refund_amount' => $totalRefunded,
                'refunded_at' => now(),
                'note' => $note,
                'updated_by' => $actor->id,
                'balance' => round(((float) $p->amount) - ((float) $p->paid_amount) + $totalRefunded, 2),
            ]);

            PaymentTransaction::create([
                'payment_id' => $p->id,
                'gateway' => $p->gateway,
                'gateway_ref' => $gatewayRef,
                'amount' => $amount,
                'status' => $txStatus,
                'response_data' => $responseData,
            ]);

            if ($p->booking_id) {
                $this->syncBookingBalance($p->booking()->with('payments')->first());
            }

            return $p->fresh(['guest', 'booking.rooms.roomType', 'transactions']);
        });
    }
    public function bookingTotals(Booking $booking): array
    {
        $subtotal = (float) $booking->subtotal;
        $discount = (float) $booking->discount;
        $roomDiscount = (float) ($booking->room_discount_total ?? 0);
        // Whatever the room percentages did not account for came from a coupon.
        $couponDiscount = max(0, round($discount - $roomDiscount, 2));
        $tax = (float) ($booking->tax_amount ?? 0);
        $service = (float) ($booking->service_charge_amount ?? 0);
        $total = (float) $booking->total_amount;
        if ($total <= 0) {
            $total = max(0, $subtotal - $discount + $tax + $service);
        }

        return compact('subtotal', 'discount', 'roomDiscount', 'couponDiscount', 'tax', 'service', 'total');
    }

    public function assertBookingPayable(Booking $booking, User $actor): void
    {
        if (in_array($booking->status, ['cancelled'], true)) {
            throw ValidationException::withMessages(['booking_id' => ['Cannot take payment for a cancelled booking.']]);
        }

        if ($actor->isGuestAccount()) {
            if ((int) $booking->user_id !== (int) $actor->id) {
                throw ValidationException::withMessages(['booking_id' => ['You cannot pay for this booking.']]);
            }

            return;
        }

        if (! $this->resortAccess->bypassesResortScope($actor)) {
            $assigned = $actor->assignedResortIds();
            if ($assigned === [] || ! in_array((int) $booking->resort_id, $assigned, true)) {
                throw ValidationException::withMessages(['booking_id' => ['This booking does not belong to your resort.']]);
            }
        }
    }

    /**
     * Create a pending KHQR payment for the booking's remaining balance (never from the client).
     *
     * Reuse-check and insert run under a booking row lock so a double-click cannot spawn
     * two live pending QRs. Bakong generation happens between two lock passes so the
     * external call never holds the lock.
     */
    public function initiateKhqr(Booking $booking, User $actor, string $gateway = 'aba-khqr'): Payment
    {
        $booking = Booking::with(['rooms', 'payments'])->findOrFail($booking->id);
        $this->assertBookingPayable($booking, $actor);

        // A zero-total stay (100% coupon, promotion) never needs a payment. Checked before the
        // hold-expiry guard so it is reported as complimentary, not as an expired checkout.
        if ((float) $booking->total_amount <= 0.009) {
            throw ValidationException::withMessages([
                'amount' => ['This booking is complimentary and does not require payment.'],
            ]);
        }

        if ($booking->checkout_hold_expired) {
            throw ValidationException::withMessages([
                'booking_id' => ['This checkout hold has expired. Please check availability and create a new reservation.'],
            ]);
        }

        $methodKey = self::METHOD_MAP[$gateway] ?? 'qr_code';

        // Pass 1: under the booking lock, reuse any live pending QR or snapshot the balance.
        $prepared = DB::transaction(function () use ($booking, $actor, $gateway, $methodKey) {
            $locked = Booking::whereKey($booking->id)->lockForUpdate()->firstOrFail();
            $this->assertBookingPayable($locked, $actor);

            if ($locked->checkout_hold_expired) {
                throw ValidationException::withMessages([
                    'booking_id' => ['This checkout hold has expired. Please check availability and create a new reservation.'],
                ]);
            }

            app(BookingService::class)->refreshCheckoutHold($locked, $actor);
            $locked->refresh();

            $remaining = app(FolioService::class)->outstandingBalance($locked);
            if ($remaining <= 0) {
                throw ValidationException::withMessages([
                    'amount' => ['This reservation has already been settled in full.'],
                ]);
            }

            $reusable = $this->findReusablePendingKhqr($locked->id, $methodKey, $gateway);
            if ($reusable) {
                Log::info('KHQR initiate: reusing pending QR', [
                    'payment_id' => $reusable->id,
                    'booking_id' => $locked->id,
                ]);

                return [
                    'payment' => $this->syncPaymentExpiryToBookingHold(
                        $locked,
                        $reusable->fresh(['guest', 'booking.rooms.roomType', 'transactions'])
                    ),
                ];
            }

            return [
                'payment' => null,
                'remaining' => $remaining,
                'totals' => $this->bookingTotals($locked),
                'hold_expires_at' => $locked->hold_expires_at?->copy()
                    ?? app(BookingService::class)->checkoutHoldExpiresAt(),
                'charges_total' => app(FolioService::class)->ledgerFor($locked)['charges_total'],
            ];
        });

        if ($prepared['payment'] instanceof Payment) {
            return $prepared['payment'];
        }

        $remaining = (float) $prepared['remaining'];
        $totals = $prepared['totals'];
        $holdExpiresAt = $prepared['hold_expires_at'];
        $chargesTotal = (float) $prepared['charges_total'];
        $ratio = $chargesTotal > 0 ? ($remaining / $chargesTotal) : 1;

        // External Bakong call: no DB lock held.
        $qr = $this->khqr->generate($remaining);

        // Pass 2: re-lock; another click may have inserted a QR while Bakong responded.
        return DB::transaction(function () use (
            $booking, $actor, $gateway, $methodKey, $totals, $remaining, $qr, $holdExpiresAt, $ratio
        ) {
            $locked = Booking::whereKey($booking->id)->lockForUpdate()->firstOrFail();
            $this->assertBookingPayable($locked, $actor);

            $reusable = $this->findReusablePendingKhqr($locked->id, $methodKey, $gateway);
            if ($reusable) {
                Log::info('KHQR initiate: reusing pending QR after Bakong generate', [
                    'payment_id' => $reusable->id,
                    'booking_id' => $locked->id,
                ]);

                return $this->syncPaymentExpiryToBookingHold(
                    $locked,
                    $reusable->fresh(['guest', 'booking.rooms.roomType', 'transactions'])
                );
            }

            $remainingNow = app(FolioService::class)->outstandingBalance($locked);
            if ($remainingNow <= 0) {
                throw ValidationException::withMessages([
                    'amount' => ['This reservation has already been settled in full.'],
                ]);
            }

            // QR amount is fixed at generate time; if the balance moved, keep the captured QR
            // amount only when it still covers (or equals) what is owed — otherwise refuse so
            // the client retries with a fresh initiate.
            if (abs($remainingNow - $remaining) > 0.009) {
                throw ValidationException::withMessages([
                    'amount' => ['The outstanding balance changed while generating the QR. Please try again.'],
                ]);
            }

            $payment = Payment::create([
                'booking_id' => $locked->id,
                'user_id' => $locked->user_id,
                'source' => 'resort',
                'reference_type' => Booking::class,
                'reference_id' => $locked->id,
                'amount' => $remaining,
                'method' => 'qr_code',
                'payment_method' => $gateway,
                'gateway' => 'bakong',
                'currency' => strtoupper((string) config('services.bakong.currency', 'USD')),
                'subtotal' => round($totals['subtotal'] * $ratio, 2),
                'discount' => round($totals['discount'] * $ratio, 2),
                'tax' => round($totals['tax'] * $ratio, 2),
                'service_charge' => round($totals['service'] * $ratio, 2),
                'paid_amount' => 0,
                'balance' => $remaining,
                'status' => 'pending',
                'khqr_md5' => $qr['md5'],
                'qr_payload' => $qr['qr'],
                'expires_at' => $holdExpiresAt,
                'created_by' => $actor->id,
                'transaction_ref' => 'KHQR-'.strtoupper(uniqid()),
            ]);

            PaymentTransaction::create([
                'payment_id' => $payment->id,
                'gateway' => 'bakong',
                'gateway_ref' => $payment->khqr_md5,
                'amount' => $remaining,
                'status' => 'pending',
                'response_data' => ['type' => 'khqr_init', 'booking_id' => $locked->id],
            ]);

            return $payment->fresh(['guest', 'booking.rooms.roomType', 'transactions']);
        });
    }

    protected function findReusablePendingKhqr(int $bookingId, string $methodKey, string $gateway): ?Payment
    {
        return Payment::query()
            ->where('booking_id', $bookingId)
            ->where('status', 'pending')
            ->where('method', $methodKey)
            ->where('payment_method', $gateway)
            ->whereNotNull('khqr_md5')
            // A reusable row without a stored payload would hand the client nothing to render.
            ->whereNotNull('qr_payload')
            ->where('qr_payload', '!=', '')
            ->where(function ($q) {
                $q->whereNull('expires_at')->orWhere('expires_at', '>', now());
            })
            ->latest('id')
            ->first();
    }

    public function initiateFoodOrderKhqr(FoodOrder $order, User $actor, string $gateway = 'aba-khqr'): Payment
    {
        $order = FoodOrder::with('orderItems')->findOrFail($order->id);
        if ((int) $order->user_id !== (int) $actor->id) {
            abort(403, 'You cannot pay for this order.');
        }

        $amount = (float) $order->total;
        if ($amount <= 0) {
            throw ValidationException::withMessages(['amount' => ['Order total must be greater than zero.']]);
        }

        $reusable = Payment::query()
            ->where('reference_type', FoodOrder::class)
            ->where('reference_id', $order->id)
            ->where('status', 'pending')
            ->where('method', 'qr_code')
            ->whereNotNull('khqr_md5')
            ->whereNotNull('qr_payload')
            ->where('qr_payload', '!=', '')
            ->where(function ($q) {
                $q->whereNull('expires_at')->orWhere('expires_at', '>', now());
            })
            ->latest('id')
            ->first();
        if ($reusable) {
            return $reusable->fresh(['guest', 'reference', 'transactions']);
        }

        $qr = $this->khqr->generate($amount);
        $ttl = (int) config('services.bakong.qr_ttl_seconds', 300);

        return DB::transaction(function () use ($order, $actor, $gateway, $amount, $qr, $ttl) {
            $payment = Payment::create([
                'booking_id' => $order->booking_id,
                'user_id' => $order->user_id,
                'source' => 'restaurant',
                'reference_type' => FoodOrder::class,
                'reference_id' => $order->id,
                'amount' => $amount,
                'method' => 'qr_code',
                'payment_method' => $gateway,
                'gateway' => 'bakong',
                'currency' => strtoupper((string) config('services.bakong.currency', 'USD')),
                'subtotal' => $order->subtotal,
                'tax' => $order->tax,
                'service_charge' => $order->service_charge ?? 0,
                'paid_amount' => 0,
                'balance' => $amount,
                'status' => 'pending',
                'khqr_md5' => $qr['md5'],
                'qr_payload' => $qr['qr'],
                'expires_at' => now()->addSeconds($ttl),
                'created_by' => $actor->id,
                'transaction_ref' => 'KHQR-FO-'.strtoupper(uniqid()),
            ]);

            PaymentTransaction::create([
                'payment_id' => $payment->id,
                'gateway' => 'bakong',
                'gateway_ref' => $payment->khqr_md5,
                'amount' => $amount,
                'status' => 'pending',
                'response_data' => ['type' => 'khqr_init', 'food_order_id' => $order->id],
            ]);

            return $payment->fresh(['guest', 'reference', 'transactions']);
        });
    }

    /**
     * Poll Bakong and settle a pending KHQR payment into the RMS ledger.
     *
     * @return array{status: string, message: string, paid: bool, payment?: Payment}
     */
    public function verifyKhqr(Payment $payment, User $actor): array
    {
        $this->assertAccessible($payment, $actor);

        if ($payment->status === 'paid') {
            return [
                'status' => 'paid',
                'message' => 'Payment already confirmed.',
                'paid' => true,
                'payment' => $payment->load(['booking.invoice', 'transactions']),
            ];
        }

        $awaitingKhqr = $payment->khqr_md5 && in_array($payment->status, ['pending', 'failed'], true)
            && ($payment->status === 'pending' || $payment->note === 'KHQR expired');

        if (! $awaitingKhqr) {
            throw ValidationException::withMessages(['payment' => ['This payment is not awaiting KHQR settlement.']]);
        }

        // Always ask Bakong before treating the QR as expired — guests often pay as the UI timer hits zero.
        $check = $this->khqr->checkByMd5($payment->khqr_md5);
        $logContext = OperationalLogger::paymentContext([
            'event' => 'khqr_verify',
            'payment_id' => $payment->id,
            'booking_id' => $payment->booking_id,
            'expected_amount' => (float) $payment->amount,
            'currency' => $payment->currency,
            'payment_status' => $payment->status,
            'expires_at' => $payment->expires_at?->toIso8601String(),
            'bakong_state' => $check['state'] ?? null,
            'verification_result' => $check['state'] ?? null,
        ]);

        if ($check['state'] !== 'paid') {
            if ($check['state'] === 'api_error') {
                Log::warning('KHQR verify: Bakong unavailable', $logContext);

                return [
                    'status' => 'api_error',
                    'message' => $check['message'],
                    'paid' => false,
                ];
            }

            if ($payment->expires_at && $payment->expires_at->isPast()) {
                $graceEnds = $payment->expires_at->copy()->addSeconds($this->khqrVerifyGraceSeconds());
                if ($graceEnds->isFuture()) {
                    Log::info('KHQR verify: QR TTL passed, still within verification grace', $logContext);

                    return [
                        'status' => 'pending',
                        'message' => 'Still checking for your payment…',
                        'paid' => false,
                    ];
                }

                if ($payment->status !== 'failed') {
                    $payment->update(['status' => 'failed', 'note' => 'KHQR expired']);
                    $this->releaseBookingCheckoutHoldForPayment($payment);
                }
                Log::info('KHQR verify: expired with no Bakong settlement', $logContext);

                return ['status' => 'expired', 'message' => 'This QR has expired. Please generate a new one.', 'paid' => false];
            }

            Log::debug('KHQR verify: awaiting Bakong settlement', $logContext);

            return [
                'status' => 'pending',
                'message' => $check['message'],
                'paid' => false,
            ];
        }

        $data = $check['data'] ?? [];
        if (! $this->khqr->transactionMatches((float) $payment->amount, (string) $payment->currency, $data)) {
            Log::warning('KHQR verify: Bakong amount mismatch', array_merge($logContext, [
                'bakong_amount' => $data['amount'] ?? null,
                'bakong_currency' => $data['currency'] ?? null,
                'bakong_hash' => $data['hash'] ?? null,
            ]));
            // Bakong reports the funds as captured, so this is NOT a plain failure: keep the
            // evidence, flag it for finance, and leave the checkout hold to expire on its own.
            $this->flagKhqrAmountMismatch($payment, $data);

            $mismatchMessage = $payment->source === 'restaurant'
                ? 'The paid amount did not match this order. Our team will review the transaction.'
                : 'The paid amount did not match this booking. Our team will review the transaction.';

            return ['status' => 'failed', 'message' => $mismatchMessage, 'paid' => false];
        }

        $meta = [
            'gateway' => 'bakong',
            'gateway_ref' => $data['hash'] ?? $payment->khqr_md5,
            'payment_reference' => $data['hash'] ?? $payment->khqr_md5,
            'bakong_hash' => $data['hash'] ?? null,
            'response_data' => ['type' => 'khqr_settled', 'bakong' => $data],
        ];

        if ($payment->source === 'restaurant' && $payment->reference_type === FoodOrder::class) {
            $settled = $this->settleFoodOrderKhqrPayment($payment, $meta);
        } else {
            $settled = $this->settleResortPaymentRecord($payment, $meta);
        }

        $settledPayment = $settled['payment'];
        $newlySettled = (bool) ($settled['newly_settled'] ?? false);

        if ($newlySettled && $settledPayment->booking_id && $settledPayment->source !== 'restaurant') {
            event(new \App\Events\BookingPaid((int) $settledPayment->booking_id, (int) $settledPayment->id));
        }

        Log::info('KHQR verify: payment settled', [
            'payment_id' => $settledPayment->id,
            'booking_id' => $settledPayment->booking_id,
            'food_order_id' => $settledPayment->reference_type === FoodOrder::class
                ? $settledPayment->reference_id
                : null,
            'expected_amount' => (float) $settledPayment->amount,
            'bakong_hash' => $data['hash'] ?? null,
        ]);

        return [
            'status' => 'paid',
            'message' => 'Payment confirmed.',
            'paid' => true,
            'payment' => $settledPayment,
        ];
    }

    /**
     * Captured-but-mismatched KHQR funds: mark the payment failed for the guest flow (the booking
     * is not credited), but flag payment + booking for reconciliation and record what Bakong reported.
     *
     * @param  array<string, mixed>  $data  Bakong transaction payload.
     */
    protected function flagKhqrAmountMismatch(Payment $payment, array $data): void
    {
        $expected = number_format((float) $payment->amount, 2, '.', '');
        $receivedRaw = isset($data['amount']) && is_numeric($data['amount']) ? (float) $data['amount'] : null;
        $received = $receivedRaw !== null ? number_format($receivedRaw, 2, '.', '') : 'unknown';

        $reason = "Amount mismatch: expected {$expected}, received {$received}";
        $receivedCurrency = strtoupper((string) ($data['currency'] ?? ''));
        $expectedCurrency = strtoupper((string) $payment->currency);
        if ($receivedCurrency !== '' && $receivedCurrency !== $expectedCurrency) {
            $reason .= " (currency {$receivedCurrency}, expected {$expectedCurrency})";
        }

        DB::transaction(function () use ($payment, $data, $reason, $receivedRaw) {
            $locked = Payment::whereKey($payment->id)->lockForUpdate()->firstOrFail();

            $locked->update([
                'status' => 'failed',
                'note' => 'Bakong amount mismatch',
                'bakong_hash' => $data['hash'] ?? $locked->bakong_hash,
                'needs_reconciliation' => true,
                'reconciliation_reason' => \Illuminate\Support\Str::limit($reason, 255, ''),
            ]);

            PaymentTransaction::create([
                'payment_id' => $locked->id,
                'gateway' => 'bakong',
                'gateway_ref' => $data['hash'] ?? $locked->khqr_md5,
                'amount' => $receivedRaw ?? 0,
                'status' => 'success',
                'response_data' => [
                    'type' => 'khqr_amount_mismatch',
                    'expected_amount' => (float) $locked->amount,
                    'expected_currency' => $locked->currency,
                    'bakong' => $data,
                ],
            ]);

            if ($locked->booking_id && $locked->source !== 'restaurant') {
                app(BookingService::class)->flagForReconciliation(null, $locked, $reason);
            }
        });

        $payment->refresh();
    }

    protected function syncPaymentExpiryToBookingHold(Booking $booking, Payment $payment): Payment
    {
        $booking->refresh();
        if ($booking->hold_expires_at) {
            $holdAt = $booking->hold_expires_at->copy();
            if (! $payment->expires_at || ! $payment->expires_at->equalTo($holdAt)) {
                $payment->update(['expires_at' => $holdAt]);
            }
        }

        return $payment->fresh(['guest', 'booking.rooms.roomType', 'transactions']);
    }

    protected function khqrVerifyGraceSeconds(): int
    {
        $bookingGrace = config('booking.grace_period_seconds');
        if ($bookingGrace !== null && $bookingGrace !== '') {
            return max(0, (int) $bookingGrace);
        }

        return max(0, (int) config('services.bakong.verify_grace_seconds', 180));
    }

    /**
     * Idempotent resort booking settlement (KHQR, Stripe, staff cash, etc.).
     *
     * @param  array{gateway: string, gateway_ref: string, response_data: array, payment_reference?: ?string, card_last4?: ?string, card_brand?: ?string, bakong_hash?: ?string}  $meta
     * @return array{payment: Payment, newly_settled: bool}
     */
    /**
     * Idempotent restaurant food-order KHQR settlement.
     *
     * @param  array{gateway: string, gateway_ref: string, response_data: array, payment_reference?: ?string, bakong_hash?: ?string}  $meta
     * @return array{payment: Payment, newly_settled: bool}
     */
    public function settleFoodOrderKhqrPayment(Payment $payment, array $meta): array
    {
        return DB::transaction(function () use ($payment, $meta) {
            $locked = Payment::whereKey($payment->id)->lockForUpdate()->firstOrFail();

            if ($locked->status === 'paid') {
                return [
                    'payment' => $locked->fresh(['guest', 'reference', 'transactions']),
                    'newly_settled' => false,
                ];
            }

            if ($locked->reference_type !== FoodOrder::class || ! $locked->reference_id) {
                throw ValidationException::withMessages(['payment' => ['This payment is not linked to a food order.']]);
            }

            FoodOrder::whereKey($locked->reference_id)->lockForUpdate()->firstOrFail();

            $locked->update([
                'status' => 'paid',
                'paid_amount' => $locked->amount,
                'balance' => 0,
                'paid_at' => now(),
                'payment_reference' => $meta['payment_reference'] ?? $locked->payment_reference,
                'bakong_hash' => $meta['bakong_hash'] ?? $locked->bakong_hash,
            ]);

            PaymentTransaction::create([
                'payment_id' => $locked->id,
                'gateway' => $meta['gateway'],
                'gateway_ref' => $meta['gateway_ref'],
                'amount' => $locked->amount,
                'status' => 'success',
                'response_data' => $meta['response_data'],
            ]);

            app(RestaurantService::class)->settleFoodOrderKhqrPayment($locked);

            $order = FoodOrder::with('user')->find($locked->reference_id);
            if ($order?->user) {
                app(LoyaltyService::class)->awardForAmount(
                    $order->user,
                    (float) $order->total,
                    'food_order:'.$order->id
                );
            }

            return [
                'payment' => $locked->fresh(['guest', 'reference', 'transactions']),
                'newly_settled' => true,
            ];
        });
    }

    public function settleResortPaymentRecord(Payment $payment, array $meta): array
    {
        return DB::transaction(function () use ($payment, $meta) {
            $locked = Payment::whereKey($payment->id)->lockForUpdate()->firstOrFail();
            if ($locked->status === 'paid') {
                return [
                    'payment' => $locked->fresh(['guest', 'booking.invoice', 'booking.rooms.roomType', 'transactions']),
                    'newly_settled' => false,
                ];
            }

            // Lock the booking before reading outstanding balance so concurrent settlements
            // cannot both believe the full remaining amount is still open.
            $booking = null;
            $remainingBefore = null;
            if ($locked->booking_id) {
                $booking = Booking::whereKey($locked->booking_id)->lockForUpdate()->first();
                if ($booking) {
                    $booking->load(['payments', 'invoice', 'rooms']);
                    $remainingBefore = app(FolioService::class)->outstandingBalance($booking);
                }
            }

            $patch = [
                'status' => 'paid',
                'paid_amount' => $locked->amount,
                'balance' => 0,
                'paid_at' => now(),
            ];
            if (! empty($meta['payment_reference'])) {
                $patch['payment_reference'] = $meta['payment_reference'];
            }
            if (! empty($meta['bakong_hash'])) {
                $patch['bakong_hash'] = $meta['bakong_hash'];
            }
            if (! empty($meta['card_last4'])) {
                $patch['card_last4'] = $meta['card_last4'];
            }
            if (! empty($meta['card_brand'])) {
                $patch['card_brand'] = $meta['card_brand'];
            }

            $this->guardGatewaySettlementRef($locked, $meta);
            $locked->update($patch);

            $this->recordSettlementTransaction($locked, $meta, (float) $locked->amount);

            if ($booking) {
                $settled = $locked->fresh();
                $received = (float) $settled->paid_amount;

                // Captured funds that exceed what the folio still owed: keep the payment
                // (money was taken) but flag excess for finance reconciliation.
                if ($remainingBefore !== null && $received > $remainingBefore + 0.009) {
                    $expected = number_format($remainingBefore, 2, '.', '');
                    $receivedFmt = number_format($received, 2, '.', '');
                    $excess = number_format($received - $remainingBefore, 2, '.', '');
                    app(BookingService::class)->flagForReconciliation(
                        $booking,
                        $settled,
                        "Settled amount exceeds remaining balance: expected {$expected}, received {$receivedFmt} (excess {$excess})"
                    );
                    $settled->refresh();
                    $booking->refresh();
                }

                $this->syncBookingBalance($booking);
                $booking->refresh();
                $this->upsertInvoice($booking, $settled, $this->bookingTotals($booking));
                app(BookingService::class)->confirmIfFullyPaid($booking, null, $settled->fresh());
            }

            return [
                'payment' => $locked->fresh(['guest', 'booking.invoice', 'booking.rooms.roomType', 'transactions']),
                'newly_settled' => true,
            ];
        });
    }

    protected function applyListSort($query, array $filters): void
    {
        $sortBy = $filters['sort_by'] ?? null;
        $sortDir = strtolower((string) ($filters['sort_dir'] ?? 'desc')) === 'asc' ? 'asc' : 'desc';
        $allowed = ['amount', 'paid_at', 'created_at', 'status'];
        if ($sortBy && in_array($sortBy, $allowed, true)) {
            $query->orderBy($sortBy, $sortDir);

            return;
        }
        $query->latest();
    }

    protected function applyListFilters(
        $query,
        array $filters,
        string $source,
        bool $includeStatus = true,
        string $periodColumn = 'created_at',
    ): void {
        if ($includeStatus && ! empty($filters['status']) && $filters['status'] !== 'all') {
            if ($filters['status'] === 'reconciliation_needed') {
                $query->where(function ($q) {
                    $q->where('needs_reconciliation', true)
                        ->orWhere('status', 'reconciliation_needed');
                });
            } else {
                $query->where('status', $filters['status']);
            }
        }
        if (! empty($filters['payment_method'])) {
            $method = $filters['payment_method'];
            $query->where(function ($q) use ($method) {
                $q->where('payment_method', $method)->orWhere('method', $method);
            });
        }
        if (! empty($filters['booking_id']) && $source !== 'restaurant') {
            $query->where('booking_id', $filters['booking_id']);
        }
        $search = trim((string) ($filters['search'] ?? ''));
        if ($search !== '') {
            $like = '%'.$search.'%';
            $query->where(function ($q) use ($like, $search, $source) {
                $q->where('payment_id', 'like', $like)
                    ->orWhere('payment_reference', 'like', $like)
                    ->orWhere('transaction_ref', 'like', $like)
                    ->orWhereHas('guest', fn ($g) => $g->where('name', 'like', $like)->orWhere('email', 'like', $like))
                    ->orWhereHas('transactions', fn ($t) => $t->where('gateway_ref', 'like', $like));
                if ($source !== 'restaurant') {
                    $q->orWhereHas('booking', fn ($b) => $b->where('booking_code', 'like', $like));
                }
                if ($source !== 'resort') {
                    $q->orWhereHasMorph('reference', [FoodOrder::class], fn ($o) => $o->where('order_code', 'like', $like));
                }
                if (ctype_digit($search)) {
                    $id = (int) $search;
                    $q->orWhere('id', $id)->orWhere('booking_id', $id);
                }
            });
        }

        if (! empty($filters['date'])) {
            $query->whereDate($periodColumn, $filters['date']);
        } elseif (! empty($filters['month'])) {
            $query->whereMonth($periodColumn, $filters['month'])
                ->whereYear($periodColumn, $filters['year'] ?? now()->year);
        } elseif (! empty($filters['year'])) {
            $query->whereYear($periodColumn, $filters['year']);
        }
        if (! empty($filters['date_from'])) {
            $query->whereDate($periodColumn, '>=', $filters['date_from']);
        }
        if (! empty($filters['date_to'])) {
            $query->whereDate($periodColumn, '<=', $filters['date_to']);
        }
    }

    protected function applyRestaurantScope($query, User $user, array $filters): void
    {
        $resortId = $filters['resort_id'] ?? null;
        $branchId = $filters['branch_id'] ?? null;

        $query->whereHasMorph('reference', [FoodOrder::class], function ($q) use ($user, $resortId, $branchId) {
            $this->branchAccess->applyFoodOrderBranchScope($q, $user, $branchId);
            $q->whereHas('restaurantTable', function ($t) use ($user, $resortId) {
                $this->resortAccess->applyResortColumnScope($t, $user, 'resort_id', $resortId);
            });
        });
    }

    protected function applyCombinedScope($query, User $user, array $filters): void
    {
        $query->where(function ($outer) use ($user, $filters) {
            $outer->where(function ($resortQ) use ($user, $filters) {
                $resortQ->where(function ($s) {
                    $s->where('source', 'resort')
                        ->orWhere(function ($legacy) {
                            $legacy->whereNull('source')->whereNotNull('booking_id');
                        });
                });
                $this->applyResortScope($resortQ, $user, $filters);
            })->orWhere(function ($restQ) use ($user, $filters) {
                $restQ->where('source', 'restaurant');
                $this->applyRestaurantScope($restQ, $user, $filters);
            });
        });
    }

    protected function applyResortScope($query, User $user, array $filters): void
    {
        $resortId = $filters['resort_id'] ?? null;
        $branchId = $filters['branch_id'] ?? null;

        $query->whereHas('booking', function ($b) use ($user, $resortId, $branchId) {
            $this->resortAccess->applyResortColumnScope($b, $user, 'resort_id', $resortId);
            $this->branchAccess->applyBookingBranchScope($b, $user, $branchId);
        });
    }

    protected function applyBookingResortScope($query, User $user, mixed $resortId, ?string $relation = null): void
    {
        $constrain = function ($q) use ($user, $resortId) {
            $this->resortAccess->applyResortColumnScope($q, $user, 'resort_id', $resortId);
        };

        if ($relation) {
            $query->whereHas($relation, $constrain);

            return;
        }

        $constrain($query);
    }

    protected function upsertInvoice(Booking $booking, Payment $payment, array $totals): void
    {
        $paidFully = (float) $booking->balance_due <= 0.009;
        $payload = [
            'payment_id' => $payment->id,
            'invoice_number' => 'INV-'.($booking->booking_code ?? $booking->id),
            'amount' => $totals['subtotal'],
            'discount' => $totals['discount'],
            'tax' => $totals['tax'],
            'service_charge' => $totals['service'],
            'total' => $totals['total'],
            'status' => $paidFully ? 'paid' : 'issued',
            'issued_at' => $booking->invoice?->issued_at ?? now(),
            'due_at' => $booking->invoice?->due_at ?? now()->addDays(7),
        ];
        if ($booking->invoice) {
            $booking->invoice->update($payload);

            return;
        }
        Invoice::create(array_merge($payload, ['booking_id' => $booking->id]));
    }

    protected function syncBookingBalance(?Booking $booking): void
    {
        if (! $booking) {
            return;
        }
        app(FolioService::class)->recalculateAndPersistBalance($booking);
    }

    /**
     * Finance resolution for flagged KHQR / settlement anomalies.
     *
     * @param  array{action: string, booking_id?: int, reason?: string, notes?: string}  $input
     */
    public function reconcilePayment(Payment $payment, User $actor, array $input): Payment
    {
        if (! $payment->needs_reconciliation) {
            throw ValidationException::withMessages(['payment' => ['This payment is not flagged for reconciliation.']]);
        }

        $action = (string) ($input['action'] ?? '');

        return DB::transaction(function () use ($payment, $actor, $input, $action) {
            /** @var Payment $locked */
            $locked = Payment::whereKey($payment->id)->lockForUpdate()->firstOrFail();

            $appendNote = function (string $line) use ($locked) {
                $existing = trim((string) ($locked->note ?? ''));

                return $existing === '' ? $line : "{$existing}\n{$line}";
            };

            if ($action === 'reassign') {
                $bookingId = (int) ($input['booking_id'] ?? 0);
                if ($bookingId < 1) {
                    throw ValidationException::withMessages(['booking_id' => ['A valid booking ID is required.']]);
                }
                $booking = Booking::findOrFail($bookingId);
                $noteLine = '[Reconciled: reassign to booking #'.$bookingId.']';
                if (! empty($input['notes'])) {
                    $noteLine .= ' '.trim((string) $input['notes']);
                }

                $locked->update([
                    'booking_id' => $booking->id,
                    'needs_reconciliation' => false,
                    'reconciliation_reason' => null,
                    'note' => $appendNote($noteLine),
                    'updated_by' => $actor->id,
                ]);
                if ((float) $locked->paid_amount > 0 && $locked->status === 'failed') {
                    $locked->update(['status' => 'paid', 'paid_at' => $locked->paid_at ?? now()]);
                }
                $booking->update([
                    'needs_reconciliation' => false,
                    'reconciliation_reason' => null,
                ]);
                $this->syncBookingBalance($booking->fresh());
                if ((float) $locked->paid_amount > 0) {
                    app(BookingService::class)->confirmIfFullyPaid($booking->fresh(), $actor, $locked->fresh());
                }
            } elseif ($action === 'refund') {
                $reason = trim((string) ($input['reason'] ?? 'Marked for refund during reconciliation'));
                $locked->update([
                    'needs_reconciliation' => false,
                    'reconciliation_reason' => null,
                    'note' => $appendNote('[Reconciliation: refund required] '.$reason),
                    'updated_by' => $actor->id,
                ]);
                if ($locked->booking_id) {
                    Booking::whereKey($locked->booking_id)->update([
                        'needs_reconciliation' => false,
                        'reconciliation_reason' => null,
                    ]);
                }
            } elseif ($action === 'force') {
                $notes = trim((string) ($input['notes'] ?? ''));
                if ($notes === '') {
                    throw ValidationException::withMessages(['notes' => ['Audit notes are required for force reconcile.']]);
                }
                $locked->update([
                    'needs_reconciliation' => false,
                    'reconciliation_reason' => null,
                    'note' => $appendNote('[Force reconciled] '.$notes),
                    'updated_by' => $actor->id,
                ]);
                if ($locked->booking_id) {
                    Booking::whereKey($locked->booking_id)->update([
                        'needs_reconciliation' => false,
                        'reconciliation_reason' => null,
                    ]);
                }
            } else {
                throw ValidationException::withMessages(['action' => ['Invalid reconciliation action.']]);
            }

            return $locked->fresh(['guest', 'booking.invoice', 'booking.rooms.roomType', 'transactions']);
        });
    }

    protected function releaseBookingCheckoutHoldForPayment(Payment $payment): void
    {
        if (! $payment->booking_id || $payment->source === 'restaurant') {
            return;
        }
        $booking = Booking::find($payment->booking_id);
        if (! $booking || $booking->status !== 'pending') {
            return;
        }
        if ((float) $booking->balance_due <= 0.009) {
            return;
        }
        try {
            app(BookingService::class)->releaseCheckoutHold($booking);
        } catch (\Throwable) {
            // Hold may already be released; availability queries still ignore expired holds.
        }
    }

    /**
     * Prevent the same gateway settlement reference from crediting two payment rows.
     */
    protected function guardGatewaySettlementRef(Payment $payment, array $meta): void
    {
        $gateway = (string) ($meta['gateway'] ?? '');
        $gatewayRef = (string) ($meta['gateway_ref'] ?? '');
        if ($gateway === '' || $gatewayRef === '') {
            return;
        }

        $other = PaymentTransaction::query()
            ->where('gateway', $gateway)
            ->where('gateway_ref', $gatewayRef)
            ->where('status', 'success')
            ->where('payment_id', '!=', $payment->id)
            ->exists();

        if (! $other) {
            return;
        }

        $reason = 'Duplicate gateway settlement reference';
        if ($payment->booking_id && $payment->source !== 'restaurant') {
            app(BookingService::class)->flagForReconciliation(null, $payment, $reason);
        } else {
            $payment->update([
                'needs_reconciliation' => true,
                'reconciliation_reason' => $reason,
            ]);
        }

        Log::warning('Gateway settlement reference already used', OperationalLogger::paymentContext([
            'event' => 'settlement_ref_collision',
            'payment_id' => $payment->id,
            'gateway' => $gateway,
            'gateway_ref' => $gatewayRef,
        ]));

        throw ValidationException::withMessages([
            'payment' => ['This settlement was already recorded on another payment.'],
        ]);
    }

    /**
     * Append a success ledger row once per payment + gateway reference (poll/webhook safe).
     *
     * @param  array{gateway: string, gateway_ref: string, response_data: array}  $meta
     */
    protected function recordSettlementTransaction(Payment $payment, array $meta, float $amount, string $status = 'success'): void
    {
        $gateway = (string) ($meta['gateway'] ?? '');
        $gatewayRef = (string) ($meta['gateway_ref'] ?? '');

        if ($gatewayRef !== '') {
            $exists = PaymentTransaction::query()
                ->where('payment_id', $payment->id)
                ->where('gateway', $gateway)
                ->where('gateway_ref', $gatewayRef)
                ->where('status', $status)
                ->exists();

            if ($exists) {
                return;
            }
        }

        PaymentTransaction::create([
            'payment_id' => $payment->id,
            'gateway' => $gateway,
            'gateway_ref' => $gatewayRef !== '' ? $gatewayRef : null,
            'amount' => $amount,
            'status' => $status,
            'response_data' => $meta['response_data'] ?? [],
        ]);
    }
}
