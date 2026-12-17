<?php

namespace App\Services;

use App\Events\BookingPaid;
use App\Models\Booking;
use App\Models\DomainTaskDedupe;
use App\Models\FoodOrder;
use App\Models\Payment;
use App\Models\PaymentTransaction;
use App\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Stripe\Exception\ApiConnectionException;
use Stripe\Exception\ApiErrorException;
use Stripe\Exception\AuthenticationException;
use Stripe\Exception\InvalidRequestException;
use Stripe\Exception\RateLimitException;
use Stripe\Exception\SignatureVerificationException;
use Stripe\StripeClient;
use Stripe\Webhook;

class StripePaymentService
{
    /** @var list<string> */
    private const ZERO_DECIMAL_CURRENCIES = [
        'BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF',
        'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF',
    ];

    public function __construct(
        protected PaymentService $payments,
        protected BookingService $bookings,
        protected FolioService $folios,
    ) {}

    public function isEnabled(): bool
    {
        return $this->configurationProblem() === null;
    }

    /**
     * Why card payments cannot run with the current keys, or null when they can.
     * Keys from two different Stripe accounts make the browser fail with "No such payment_intent".
     */
    public function configurationProblem(): ?string
    {
        $key = trim((string) config('services.stripe.key'));
        $secret = trim((string) config('services.stripe.secret'));

        if ($key === '' || $secret === '') {
            return 'STRIPE_KEY (pk_…) and STRIPE_SECRET (sk_…) must both be set.';
        }
        if (! str_starts_with($key, 'pk_')) {
            return 'STRIPE_KEY must be a publishable key (pk_test_… or pk_live_…).';
        }
        if (! preg_match('/^(sk|rk)_/', $secret)) {
            return 'STRIPE_SECRET must be a secret key (sk_test_… or sk_live_…).';
        }

        $keyParts = $this->keyParts($key);
        $secretParts = $this->keyParts($secret);
        if ($keyParts && $secretParts) {
            if ($keyParts['mode'] !== $secretParts['mode']) {
                return 'STRIPE_KEY and STRIPE_SECRET mix test and live mode.';
            }
            if ($keyParts['account'] !== $secretParts['account']) {
                return 'STRIPE_KEY and STRIPE_SECRET belong to different Stripe accounts.';
            }
        }

        return null;
    }

    /** @return array{mode: string, account: string}|null */
    protected function keyParts(string $key): ?array
    {
        // The characters after the mode prefix encode the owning account.
        if (! preg_match('/^(?:pk|sk|rk)_(test|live)_([A-Za-z0-9]{1,17})/', $key, $m)) {
            return null;
        }

        return ['mode' => $m[1], 'account' => $m[2]];
    }

    protected function assertConfigured(): void
    {
        $problem = $this->configurationProblem();
        if ($problem === null) {
            return;
        }

        Log::warning('Stripe card payments disabled: '.$problem);

        throw ValidationException::withMessages([
            'stripe' => ['Card payments are not available right now. Please pay with KHQR or try again later.'],
        ]);
    }

    /**
     * Run a Stripe API call; gateway failures become a 422 for the guest instead of a 500.
     *
     * @template T
     *
     * @param  callable(): T  $call
     * @return T
     */
    protected function stripeCall(string $action, callable $call, array $context = []): mixed
    {
        try {
            return $call();
        } catch (ApiErrorException $e) {
            Log::warning("Stripe {$action} failed", $context + [
                'exception' => $e::class,
                'http_status' => $e->getHttpStatus(),
                'stripe_code' => $e->getStripeCode(),
                'error' => $e->getMessage(),
            ]);

            $message = match (true) {
                $e->getStripeCode() === 'amount_too_small' => 'This amount is below the card minimum. Please pay with KHQR.',
                $e instanceof AuthenticationException => 'Card payments are not available right now. Please pay with KHQR or try again later.',
                $e instanceof ApiConnectionException => 'Could not reach the card processor. Please try again.',
                $e instanceof RateLimitException => 'The card processor is busy. Please try again in a moment.',
                default => 'Card payment could not be processed. Please try again or pay with KHQR.',
            };

            throw ValidationException::withMessages(['stripe' => [$message]]);
        }
    }

    public function publishableKey(): ?string
    {
        $key = trim((string) config('services.stripe.key'));

        return $key !== '' ? $key : null;
    }

    protected function client(): StripeClient
    {
        $this->assertConfigured();

        if (app()->bound(StripeClient::class)) {
            return app(StripeClient::class);
        }

        return new StripeClient([
            'api_key' => trim((string) config('services.stripe.secret')),
            'max_network_retries' => 2,
        ]);
    }

    /** Smallest charge Stripe accepts, in minor units (USD $0.50). */
    public function minimumMinorUnits(string $currency): int
    {
        return match (strtoupper($currency)) {
            'GBP' => 30,
            'JPY' => 50,
            'HKD' => 400,
            'THB' => 1000,
            default => 50,
        };
    }

    /** Card minimum in major units, e.g. 0.5 for USD or 50 for JPY. */
    public function minimumAmount(string $currency): float
    {
        return $this->fromMinorUnits($this->minimumMinorUnits($currency), $currency);
    }

    /** Fails with a guest-facing 422 when this amount cannot be charged by card right now. */
    public function assertChargeable(float $amount): void
    {
        $this->assertConfigured();
        $this->assertAboveStripeMinimum($amount, strtoupper((string) config('services.stripe.currency', 'USD')));
    }

    protected function assertAboveStripeMinimum(float $amount, string $currency): void
    {
        if ($this->toMinorUnits($amount, $currency) >= $this->minimumMinorUnits($currency)) {
            return;
        }

        $minimum = $this->formatMoney($this->minimumAmount($currency), $currency);
        $due = $this->formatMoney($amount, $currency);

        throw ValidationException::withMessages([
            'stripe' => ["Card payments require a minimum of {$minimum}. Please pay this {$due} balance with KHQR (Bakong) instead."],
        ]);
    }

    protected function formatMoney(float $amount, string $currency): string
    {
        $currency = strtoupper($currency);
        $value = number_format($amount, in_array($currency, self::ZERO_DECIMAL_CURRENCIES, true) ? 0 : 2);

        return $currency === 'USD' ? "\${$value} USD" : "{$value} {$currency}";
    }

    public function toMinorUnits(float $amount, string $currency): int
    {
        $currency = strtoupper($currency);
        if (in_array($currency, self::ZERO_DECIMAL_CURRENCIES, true)) {
            return (int) round($amount);
        }

        return (int) round($amount * 100);
    }

    public function fromMinorUnits(int $minor, string $currency): float
    {
        $currency = strtoupper($currency);
        if (in_array($currency, self::ZERO_DECIMAL_CURRENCIES, true)) {
            return (float) $minor;
        }

        return round($minor / 100, 2);
    }

    /**
     * @return array<string, mixed>
     */
    public function createPaymentIntent(Booking $booking, User $actor, ?string $clientRequestId = null): array
    {
        $this->assertConfigured();

        $this->bookings->assertAccessible($booking, $actor);
        $booking = Booking::with(['rooms', 'payments'])->findOrFail($booking->id);
        $this->payments->assertBookingPayable($booking, $actor);

        if ($clientRequestId) {
            $prior = Payment::query()
                ->where('client_request_id', $clientRequestId)
                ->where('gateway', 'stripe')
                ->first();
            if ($prior?->stripe_payment_intent_id) {
                $resolved = $this->resolveIntentResponse($prior);
                if ($resolved !== null) {
                    return $resolved;
                }
                // The earlier intent is settled or gone; its request id cannot be reused for a new one.
                $clientRequestId = null;
            }
        }

        $remaining = $this->folios->outstandingBalance($booking);
        if ($remaining <= 0) {
            throw ValidationException::withMessages(['amount' => ['This booking is already fully paid.']]);
        }

        $currency = strtoupper((string) config('services.stripe.currency', 'USD'));
        $this->assertAboveStripeMinimum($remaining, $currency);
        $totals = $this->payments->bookingTotals($booking);
        $chargesTotal = $this->folios->ledgerFor($booking)['charges_total'];
        $ratio = $chargesTotal > 0 ? ($remaining / $chargesTotal) : 1;

        $reusable = Payment::query()
            ->where('booking_id', $booking->id)
            ->where('reference_type', Booking::class)
            ->where('gateway', 'stripe')
            ->where('status', 'pending')
            ->whereNotNull('stripe_payment_intent_id')
            ->latest('id')
            ->first();

        if ($reusable) {
            $resolved = $this->resolveIntentResponse($reusable);
            if ($resolved !== null) {
                return $resolved;
            }
        }

        $payment = null;
        $clientSecret = null;

        DB::transaction(function () use ($booking, $actor, $remaining, $currency, $totals, $ratio, $clientRequestId, &$payment, &$clientSecret) {
            $payment = Payment::create([
                'booking_id' => $booking->id,
                'user_id' => $booking->user_id,
                'source' => 'resort',
                'reference_type' => Booking::class,
                'reference_id' => $booking->id,
                'amount' => $remaining,
                'method' => 'credit_card',
                'payment_method' => 'credit_card',
                'gateway' => 'stripe',
                'currency' => $currency,
                'subtotal' => round($totals['subtotal'] * $ratio, 2),
                'discount' => round($totals['discount'] * $ratio, 2),
                'tax' => round($totals['tax'] * $ratio, 2),
                'service_charge' => round($totals['service'] * $ratio, 2),
                'paid_amount' => 0,
                'balance' => $remaining,
                'status' => 'pending',
                'created_by' => $actor->id,
                'transaction_ref' => 'STR-'.strtoupper(uniqid()),
                'client_request_id' => $clientRequestId,
            ]);

            // Scoped to the payment row: a retry after a rolled-back attempt gets a new row (and new
            // metadata), and Stripe rejects a reused key whose parameters changed.
            $idempotencyKey = 'solara-pi-booking-'.$booking->id.'-'.$payment->id
                .($clientRequestId ? '-'.substr(hash('sha256', $clientRequestId), 0, 16) : '');

            $intent = $this->stripeCall('create payment intent', fn () => $this->client()->paymentIntents->create([
                'amount' => $this->toMinorUnits($remaining, $currency),
                'currency' => strtolower($currency),
                'automatic_payment_methods' => ['enabled' => true],
                'metadata' => [
                    'booking_id' => (string) $booking->id,
                    'payment_id' => (string) $payment->id,
                    'user_id' => (string) $booking->user_id,
                ],
            ], ['idempotency_key' => $idempotencyKey]), ['booking_id' => $booking->id]);

            $payment->update([
                'stripe_payment_intent_id' => $intent->id,
                'payment_reference' => $intent->id,
            ]);

            PaymentTransaction::create([
                'payment_id' => $payment->id,
                'gateway' => 'stripe',
                'gateway_ref' => $intent->id,
                'amount' => $remaining,
                'status' => 'pending',
                'response_data' => ['type' => 'stripe_intent_created', 'status' => $intent->status],
            ]);

            $clientSecret = $intent->client_secret;
        });

        return $this->formatIntentPayload($payment->fresh(), $clientSecret);
    }

    /**
     * Card payment for a guest food order placed with payment_method "card".
     *
     * @return array<string, mixed>
     */
    public function createFoodOrderPaymentIntent(FoodOrder $order, User $actor, ?string $clientRequestId = null): array
    {
        $this->assertConfigured();

        $order = FoodOrder::findOrFail($order->id);
        if ((int) $order->user_id !== (int) $actor->id) {
            abort(403, 'You cannot pay for this order.');
        }
        if ($order->payment_method !== 'card') {
            throw ValidationException::withMessages(['payment_method' => ['This order does not use card payment.']]);
        }

        $orderPayments = fn () => Payment::query()
            ->where('reference_type', FoodOrder::class)
            ->where('reference_id', $order->id)
            ->where('gateway', 'stripe');

        if ($order->paid_at || $orderPayments()->where('status', 'paid')->exists()) {
            throw ValidationException::withMessages(['amount' => ['This order is already paid.']]);
        }
        if ($order->status !== 'pending') {
            throw ValidationException::withMessages(['status' => ['This order can no longer be paid by card.']]);
        }

        if ($clientRequestId) {
            $prior = $orderPayments()->where('client_request_id', $clientRequestId)->first();
            if ($prior?->stripe_payment_intent_id) {
                $resolved = $this->resolveIntentResponse($prior);
                if ($resolved !== null) {
                    return $resolved;
                }
                $clientRequestId = null;
            }
        }

        $amount = round((float) $order->total, 2);
        if ($amount <= 0) {
            throw ValidationException::withMessages(['amount' => ['Order total must be greater than zero.']]);
        }

        $currency = strtoupper((string) config('services.stripe.currency', 'USD'));
        $this->assertAboveStripeMinimum($amount, $currency);

        $reusable = $orderPayments()
            ->where('status', 'pending')
            ->whereNotNull('stripe_payment_intent_id')
            ->latest('id')
            ->first();
        if ($reusable) {
            $resolved = $this->resolveIntentResponse($reusable);
            if ($resolved !== null) {
                return $resolved;
            }
            if ($order->fresh()->paid_at) {
                throw ValidationException::withMessages(['amount' => ['This order is already paid.']]);
            }
        }

        $payment = null;
        $clientSecret = null;

        DB::transaction(function () use ($order, $actor, $amount, $currency, $clientRequestId, &$payment, &$clientSecret) {
            $payment = Payment::create([
                'booking_id' => $order->booking_id,
                'user_id' => $order->user_id,
                'source' => 'restaurant',
                'reference_type' => FoodOrder::class,
                'reference_id' => $order->id,
                'amount' => $amount,
                'method' => 'credit_card',
                'payment_method' => 'credit_card',
                'gateway' => 'stripe',
                'currency' => $currency,
                'subtotal' => $order->subtotal,
                'discount' => $order->discount_amount ?? 0,
                'tax' => $order->tax,
                'service_charge' => $order->service_charge ?? 0,
                'paid_amount' => 0,
                'balance' => $amount,
                'status' => 'pending',
                'created_by' => $actor->id,
                'transaction_ref' => 'STR-FO-'.strtoupper(uniqid()),
                'client_request_id' => $clientRequestId,
            ]);

            $idempotencyKey = 'solara-pi-food-'.$order->id.'-'.$payment->id
                .($clientRequestId ? '-'.substr(hash('sha256', $clientRequestId), 0, 16) : '');

            $intent = $this->stripeCall('create food order payment intent', fn () => $this->client()->paymentIntents->create([
                'amount' => $this->toMinorUnits($amount, $currency),
                'currency' => strtolower($currency),
                'automatic_payment_methods' => ['enabled' => true],
                'description' => 'Food order '.$order->order_code,
                'metadata' => [
                    'food_order_id' => (string) $order->id,
                    'payment_id' => (string) $payment->id,
                    'user_id' => (string) $order->user_id,
                ],
            ], ['idempotency_key' => $idempotencyKey]), ['food_order_id' => $order->id]);

            $payment->update([
                'stripe_payment_intent_id' => $intent->id,
                'payment_reference' => $intent->id,
            ]);

            PaymentTransaction::create([
                'payment_id' => $payment->id,
                'gateway' => 'stripe',
                'gateway_ref' => $intent->id,
                'amount' => $amount,
                'status' => 'pending',
                'response_data' => ['type' => 'stripe_intent_created', 'food_order_id' => $order->id, 'status' => $intent->status],
            ]);

            $clientSecret = $intent->client_secret;
        });

        return $this->formatIntentPayload($payment->fresh(), $clientSecret);
    }

    /**
     * Before an unpaid card food order is expired: settle it if Stripe captured the money, otherwise
     * cancel its open intents so a late confirmation cannot charge a cancelled order.
     *
     * @return bool true when the order holds no live intent and may be cancelled
     */
    public function releaseAbandonedFoodOrderIntents(FoodOrder $order): bool
    {
        $pending = Payment::query()
            ->where('reference_type', FoodOrder::class)
            ->where('reference_id', $order->id)
            ->where('gateway', 'stripe')
            ->where('status', 'pending')
            ->whereNotNull('stripe_payment_intent_id')
            ->get();

        if ($pending->isEmpty()) {
            return true;
        }

        if (! $this->isEnabled()) {
            // Cannot prove the intents were never paid; leave the order for a run with working keys.
            Log::warning('Abandoned food order kept: Stripe is not configured', ['food_order_id' => $order->id]);

            return false;
        }

        foreach ($pending as $payment) {
            $intentId = $payment->stripe_payment_intent_id;

            try {
                $intent = $this->client()->paymentIntents->retrieve($intentId);
            } catch (InvalidRequestException $e) {
                continue; // Unknown to this Stripe account: nothing can be charged on it.
            } catch (ApiErrorException $e) {
                Log::warning('Abandoned food order kept: Stripe lookup failed', ['payment_id' => $payment->id, 'error' => $e->getMessage()]);

                return false;
            }

            if ($intent->status === 'succeeded') {
                $this->settleFromIntentObject($payment, $intent->toArray());

                return false;
            }
            if ($intent->status === 'canceled') {
                continue;
            }
            if ($intent->status === 'processing') {
                return false;
            }

            try {
                $this->client()->paymentIntents->cancel($intentId, ['cancellation_reason' => 'abandoned']);
            } catch (ApiErrorException $e) {
                // Usually a confirmation raced the cancel; the next run sees the final intent status.
                Log::warning('Abandoned food order kept: Stripe cancel failed', ['payment_id' => $payment->id, 'error' => $e->getMessage()]);

                return false;
            }
        }

        return true;
    }

    /**
     * Server-side sync after Payment Element confirmation (never trusts client amount).
     *
     * @return array{status: string, paid: bool, message: string, payment?: Payment}
     */
    public function syncPaymentIntent(Payment $payment, User $actor): array
    {
        $this->assertPaymentOwnedByActor($payment, $actor);

        if ($payment->status === 'paid') {
            return ['status' => 'paid', 'paid' => true, 'message' => 'Payment already recorded.', 'payment' => $payment];
        }

        if ($payment->gateway !== 'stripe' || ! $payment->stripe_payment_intent_id) {
            throw ValidationException::withMessages(['payment' => ['Not a Stripe payment.']]);
        }

        $intent = $this->stripeCall(
            'retrieve payment intent',
            fn () => $this->client()->paymentIntents->retrieve($payment->stripe_payment_intent_id),
            ['payment_id' => $payment->id]
        );

        if ($intent->status === 'succeeded') {
            return $this->settleFromIntentObject($payment, $intent->toArray());
        }

        if (in_array($intent->status, ['canceled', 'requires_payment_method'], true)) {
            $payment->update(['status' => 'failed', 'note' => 'Stripe: '.$intent->status]);

            return ['status' => 'failed', 'paid' => false, 'message' => 'Card payment was not completed.'];
        }

        return ['status' => 'pending', 'paid' => false, 'message' => 'Payment is still processing.'];
    }

    /**
     * Refund (part of) a settled Stripe payment on the gateway.
     * The idempotency key makes retries of the same refund return the same Stripe refund.
     *
     * @return array{id: string, status: string}
     */
    public function refund(Payment $payment, float $amount, string $idempotencyKey): array
    {
        if ($payment->gateway !== 'stripe' || ! $payment->stripe_payment_intent_id) {
            throw ValidationException::withMessages(['payment' => ['Not a Stripe payment.']]);
        }

        $minor = $this->toMinorUnits($amount, (string) ($payment->currency ?: 'USD'));
        if ($minor <= 0) {
            throw ValidationException::withMessages(['refund_amount' => ['Refund amount is too small.']]);
        }

        try {
            $refund = $this->client()->refunds->create([
                'payment_intent' => $payment->stripe_payment_intent_id,
                'amount' => $minor,
                'metadata' => [
                    'payment_id' => (string) $payment->id,
                    'booking_id' => (string) ($payment->booking_id ?? ''),
                ],
            ], ['idempotency_key' => $idempotencyKey]);
        } catch (ApiErrorException $e) {
            Log::warning('Stripe refund failed', ['payment_id' => $payment->id, 'error' => $e->getMessage()]);

            throw ValidationException::withMessages([
                'refund_amount' => ['The card refund was rejected by Stripe: '.$e->getMessage()],
            ]);
        }

        return ['id' => (string) $refund->id, 'status' => (string) $refund->status];
    }

    public function handleWebhook(string $payload, ?string $signatureHeader): void
    {
        $secret = config('services.stripe.webhook_secret');
        if (! $secret || ! $signatureHeader) {
            abort(400, 'Webhook not configured.');
        }

        try {
            $event = Webhook::constructEvent($payload, $signatureHeader, $secret);
        } catch (SignatureVerificationException $e) {
            Log::warning('Stripe webhook signature invalid', ['error' => $e->getMessage()]);
            abort(400, 'Invalid signature.');
        }

        $dedupeKey = 'stripe_evt_'.$event->id;
        $claimed = false;

        // The dedupe row and the settlement commit (or roll back) together: if settlement throws,
        // the claim disappears and Stripe's retry is processed instead of being dropped as a duplicate.
        try {
            DB::transaction(function () use ($dedupeKey, $event, &$claimed) {
                DomainTaskDedupe::query()->create(['task_key' => $dedupeKey]);
                $claimed = true;

                $this->processWebhookEvent($event);
            });
        } catch (UniqueConstraintViolationException $e) {
            // Only a failed dedupe insert means "already processed"; any later unique violation is a real error.
            if ($claimed) {
                throw $e;
            }
        }
    }

    protected function processWebhookEvent(object $event): void
    {
        $type = $event->type;
        $object = $event->data->object ?? null;

        if ($type === 'payment_intent.succeeded' && $object) {
            $payment = $this->findPaymentForIntentId($object->id ?? null);
            if ($payment) {
                $this->settleFromIntentObject($payment, $object->toArray());
            }

            return;
        }

        if ($type === 'payment_intent.payment_failed' && $object) {
            $payment = $this->findPaymentForIntentId($object->id ?? null);
            if ($payment && $payment->status === 'pending') {
                $payment->update([
                    'status' => 'failed',
                    'note' => 'Stripe payment failed',
                ]);
            }
        }
    }

    /**
     * @param  array<string, mixed>  $intent
     * @return array{status: string, paid: bool, message: string, payment?: Payment}
     */
    public function settleFromIntentObject(Payment $payment, array $intent): array
    {
        if ($payment->status === 'paid') {
            return ['status' => 'paid', 'paid' => true, 'message' => 'Already settled.', 'payment' => $payment];
        }

        if (! $this->intentMatchesPayment($payment, $intent)) {
            $payment->update(['status' => 'failed', 'note' => 'Stripe amount or reference mismatch']);
            Log::warning('Stripe settlement rejected', [
                'payment_id' => $payment->id,
                'intent_id' => $intent['id'] ?? null,
            ]);

            return ['status' => 'failed', 'paid' => false, 'message' => 'Payment could not be reconciled.'];
        }

        [$cardLast4, $cardBrand] = $this->cardDetailsFromIntent($intent);

        $meta = [
            'gateway' => 'stripe',
            'gateway_ref' => (string) ($intent['id'] ?? $payment->stripe_payment_intent_id),
            'payment_reference' => (string) ($intent['id'] ?? ''),
            'card_last4' => $cardLast4,
            'card_brand' => $cardBrand,
            'response_data' => ['type' => 'stripe_settled', 'intent' => ['id' => $intent['id'] ?? null, 'status' => $intent['status'] ?? null]],
        ];

        if ($payment->reference_type === FoodOrder::class) {
            $settled = $this->payments->settleFoodOrderKhqrPayment($payment, $meta);
            if ($settled['newly_settled'] && ($cardLast4 || $cardBrand)) {
                $settled['payment']->update(array_filter([
                    'card_last4' => $cardLast4,
                    'card_brand' => $cardBrand,
                ]));
            }

            return [
                'status' => 'paid',
                'paid' => true,
                'message' => 'Payment confirmed.',
                'payment' => $settled['payment'],
            ];
        }

        $settled = $this->payments->settleResortPaymentRecord($payment, $meta);

        if ($settled['newly_settled'] && $settled['payment']->booking_id) {
            $bookingId = (int) $settled['payment']->booking_id;
            $paymentId = (int) $settled['payment']->id;
            // Fire only after the surrounding (webhook) transaction commits.
            DB::afterCommit(fn () => event(new BookingPaid($bookingId, $paymentId)));
        }

        return [
            'status' => 'paid',
            'paid' => true,
            'message' => 'Payment confirmed.',
            'payment' => $settled['payment'],
        ];
    }

    protected function findPaymentForIntentId(?string $intentId): ?Payment
    {
        if (! $intentId) {
            return null;
        }

        return Payment::query()
            ->where('stripe_payment_intent_id', $intentId)
            ->where('gateway', 'stripe')
            ->first();
    }

    /**
     * @param  array<string, mixed>  $intent
     */
    protected function intentMatchesPayment(Payment $payment, array $intent): bool
    {
        $meta = $intent['metadata'] ?? [];
        $bookingId = (int) ($meta['booking_id'] ?? 0);
        $paymentId = (int) ($meta['payment_id'] ?? 0);
        $foodOrderId = (int) ($meta['food_order_id'] ?? 0);

        if ($bookingId && (int) $payment->booking_id !== $bookingId) {
            return false;
        }
        if ($foodOrderId && ($payment->reference_type !== FoodOrder::class || (int) $payment->reference_id !== $foodOrderId)) {
            return false;
        }
        if ($paymentId && (int) $payment->id !== $paymentId) {
            return false;
        }

        $currency = strtoupper((string) ($intent['currency'] ?? $payment->currency));
        if (strtoupper((string) $payment->currency) !== $currency) {
            return false;
        }

        $minor = (int) ($intent['amount_received'] ?? $intent['amount'] ?? 0);
        $expectedMinor = $this->toMinorUnits((float) $payment->amount, $currency);

        return $minor === $expectedMinor;
    }

    /**
     * @return array<string, mixed>|null
     */
    protected function resolveIntentResponse(Payment $payment): ?array
    {
        if (! $payment->stripe_payment_intent_id) {
            return null;
        }

        try {
            $intent = $this->client()->paymentIntents->retrieve($payment->stripe_payment_intent_id);
        } catch (InvalidRequestException $e) {
            // Intent no longer exists for these keys (e.g. created under another Stripe account):
            // retire the stale row so a fresh intent can be created.
            if ($payment->status === 'pending') {
                $payment->update(['status' => 'failed', 'note' => 'Stripe intent unavailable: '.$e->getStripeCode()]);
            }
            Log::warning('Stripe intent unavailable; creating a new one', [
                'payment_id' => $payment->id,
                'intent_id' => $payment->stripe_payment_intent_id,
                'error' => $e->getMessage(),
            ]);

            return null;
        } catch (ApiErrorException $e) {
            return $this->stripeCall('retrieve payment intent', fn () => throw $e, ['payment_id' => $payment->id]);
        }

        if ($intent->status === 'succeeded') {
            $this->settleFromIntentObject($payment, $intent->toArray());

            return null;
        }

        if (in_array($intent->status, ['requires_payment_method', 'requires_confirmation', 'requires_action', 'processing'], true)) {
            if (! $this->intentMatchesPayment($payment, $intent->toArray())) {
                return null;
            }

            return $this->formatIntentPayload($payment, $intent->client_secret);
        }

        return null;
    }

    /**
     * @return array<string, mixed>
     */
    protected function formatIntentPayload(Payment $payment, ?string $clientSecret): array
    {
        return [
            'payment_id' => $payment->payment_id,
            'id' => $payment->id,
            'amount' => (float) $payment->amount,
            'currency' => $payment->currency,
            'status' => $payment->status,
            'client_secret' => $clientSecret,
            // Always sent so the browser loads Stripe.js with the same account as STRIPE_SECRET,
            // even when the frontend build has no VITE_STRIPE_PUBLISHABLE_KEY.
            'publishable_key' => $this->publishableKey(),
            'minimum_amount' => $this->minimumAmount((string) ($payment->currency ?: 'USD')),
            'stripe_payment_intent_id' => $payment->stripe_payment_intent_id,
            'booking_id' => $payment->booking_id,
            'food_order_id' => $payment->reference_type === FoodOrder::class ? $payment->reference_id : null,
        ];
    }

    protected function assertPaymentOwnedByActor(Payment $payment, User $actor): void
    {
        $this->payments->assertAccessible($payment, $actor);
        if ($actor->isGuestAccount() && (int) $payment->user_id !== (int) $actor->id) {
            abort(403, 'You cannot access this payment.');
        }
    }

    /**
     * @param  array<string, mixed>  $intent
     * @return array{0: ?string, 1: ?string}
     */
    protected function cardDetailsFromIntent(array $intent): array
    {
        $charge = $intent['charges']['data'][0] ?? null;
        if (is_array($charge)) {
            $card = $charge['payment_method_details']['card'] ?? null;
            if (is_array($card)) {
                return [$card['last4'] ?? null, $card['brand'] ?? null];
            }
        }

        $latest = $intent['latest_charge'] ?? null;
        if (is_array($latest)) {
            $card = $latest['payment_method_details']['card'] ?? null;
            if (is_array($card)) {
                return [$card['last4'] ?? null, $card['brand'] ?? null];
            }
        }

        if (is_string($latest) && $latest !== '') {
            try {
                $chargeObj = $this->client()->charges->retrieve($latest);
                $card = $chargeObj->payment_method_details->card ?? null;

                return [$card->last4 ?? null, $card->brand ?? null];
            } catch (\Throwable) {
                return [null, null];
            }
        }

        return [null, null];
    }
}
