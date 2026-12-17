<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\Coupon;
use App\Models\FoodOrder;
use App\Models\FoodOrderItem;
use App\Models\MenuItem;
use App\Models\Payment;
use App\Models\RestaurantBill;
use App\Models\RestaurantTable;
use App\Models\User;
use App\Scopes\BranchScope;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class RestaurantService 
{
    /** Methods paid online before the kitchen starts; anything else is collected on delivery or billed. */
    private const ONLINE_PAYMENT_METHODS = ['card', 'khqr'];

    public function __construct(
        protected PaymentService $payments,
        protected FolioService $folios,
        protected BookingService $bookings,
        protected KhqrQrImageService $khqrImages,
        protected CouponService $coupons,
    ) {}

    public function createOrder(array $data): FoodOrder
    {
        $table = RestaurantTable::findOrFail($data['table_id']);

        $lines = $this->buildLinesFromInput($data['items'] ?? []);
        $totals = $this->calculateTotals($lines['subtotal']);
        $branchId = $table->branch_id;

        $order = DB::transaction(function () use ($data, $table, $lines, $totals, $branchId) {
            $order = $this->createOrderRecord([
                'restaurant_table_id' => $table->id,
                'branch_id' => $branchId,
                'user_id' => auth()->id(),
                'note' => $data['note'] ?? null,
                'fulfillment_type' => 'dine_in',
                'payment_method' => $data['payment_method'] ?? 'cash',
            ], $totals);

            $this->persistLines($order, $lines['lines']);

            return $order->fresh(['orderItems']);
        });

        app(NotificationService::class)->onFoodOrderPlaced($order->id);

        return $order;
    }

    /**
     * @return array{order: FoodOrder, khqr?: array<string, mixed>}
     */
    public function createGuestOrder(User $user, array $data): array
    {
        if (! empty($data['client_request_id'])) {
            $existing = FoodOrder::query()
                ->where('client_request_id', $data['client_request_id'])
                ->where('user_id', $user->id)
                ->with('orderItems')
                ->first();
            if ($existing) {
                return $this->wrapGuestOrderResponse($existing, $user, $data['payment_method'] ?? null);
            }
        }

        $booking = null;
        if (($data['fulfillment_type'] ?? '') === 'room_delivery') {
            $booking = $this->resolveGuestChargeBooking($user, (int) $data['booking_id']);
        }

        if (($data['payment_method'] ?? '') === 'charge_to_room') {
            if (! $booking) {
                throw ValidationException::withMessages([
                    'payment_method' => ['Charge to room requires an active in-house booking.'],
                ]);
            }
        }

        $lines = $this->buildLinesFromInput($data['items'] ?? []);
        $branchId = $lines['branch_id'] ?? $booking?->branch_id;
        $coupon = null;
        $discountAmount = 0.0;
        $netCents = (int) round($lines['subtotal'] * 100);

        if (! empty($data['coupon_code'])) {
            $coupon = $this->coupons->resolve(
                $data['coupon_code'],
                $netCents,
                'restaurant',
                $branchId ? (int) $branchId : null,
                $user->id
            );
            $discountAmount = round($this->coupons->discountCentsFor($coupon, $netCents) / 100, 2);
        }

        $totals = $this->calculateTotals($lines['subtotal'], $discountAmount);

        if ($data['payment_method'] === 'card') {
            $this->assertCardPayable((float) $totals['total']);
        }

        $order = DB::transaction(function () use ($user, $data, $booking, $lines, $totals, $branchId, $coupon, $discountAmount) {
            $order = $this->createOrderRecord([
                'user_id' => $user->id,
                'booking_id' => $booking?->id,
                'branch_id' => $branchId,
                'restaurant_table_id' => null,
                'note' => $data['note'] ?? null,
                'fulfillment_type' => $data['fulfillment_type'],
                'payment_method' => $data['payment_method'],
                'client_request_id' => $data['client_request_id'] ?? null,
                'coupon_id' => $coupon?->id,
                'discount_amount' => $discountAmount,
            ], $totals);

            $this->persistLines($order, $lines['lines']);

            if ($coupon) {
                $this->coupons->recordUsage($coupon, $user->id, null, $order->id, $discountAmount);
            }

            if ($data['payment_method'] === 'charge_to_room' && $booking) {
                $this->createRoomChargeRecords($order, $booking);
                $this->folios->importFoodOrderCharge($order->fresh(), $booking);
            }

            if (in_array($data['payment_method'], ['cash', 'charge_to_room'], true)) {
                $order->update(['status' => 'preparing']);
            }

            return $order->fresh(['orderItems']);
        });

        // Prepaid (card / KHQR) orders reach the kitchen when payment settles, not while unpaid.
        if (! $this->awaitsOnlinePayment($order)) {
            $this->announceToKitchen($order->id);
        }

        return $this->wrapGuestOrderResponse($order, $user, $data['payment_method']);
    }

    public function updateOrder(FoodOrder $order, array $data): FoodOrder
    {
        $allowed = ['pending', 'preparing', 'served', 'cancelled', 'completed'];
        if (isset($data['status']) && ! in_array($data['status'], $allowed, true)) {
            throw ValidationException::withMessages(['status' => ['Invalid order status.']]);
        }

        $order->update(array_filter(
            array_intersect_key($data, array_flip(['status', 'note'])),
            fn ($v) => ! is_null($v)
        ));

        return $order->fresh()->load('orderItems');
    }

    /**
     * @param  array<int, array{menu_item_id: int, quantity: int}>  $items
     * @return array{subtotal: float, branch_id: ?int, lines: list<array>}
     */
    protected function buildLinesFromInput(array $items): array
    {
        if ($items === []) {
            throw ValidationException::withMessages(['items' => ['Add at least one menu item.']]);
        }

        $menuIds = array_values(array_unique(array_map(fn ($row) => (int) $row['menu_item_id'], $items)));
        $menuItems = MenuItem::query()
            ->with('category')
            ->whereIn('id', $menuIds)
            ->get()
            ->keyBy('id');

        if ($menuItems->count() !== count($menuIds)) {
            throw ValidationException::withMessages(['items' => ['One or more menu items are invalid.']]);
        }

        $lines = [];
        $subtotal = 0.0;
        $branchId = null;

        foreach ($items as $row) {
            $menuItem = $menuItems->get((int) $row['menu_item_id']);
            if (! $menuItem || ! $menuItem->is_available || $menuItem->status === 'inactive') {
                throw ValidationException::withMessages([
                    'items' => ["{$menuItem?->name} is not available for ordering."],
                ]);
            }

            $qty = (int) $row['quantity'];
            $unit = (float) $menuItem->price;
            $lineSubtotal = round($unit * $qty, 2);
            $subtotal += $lineSubtotal;

            $catBranch = $menuItem->category?->branch_id;
            if ($catBranch) {
                $catBranch = (int) $catBranch;
                if ($branchId === null) {
                    $branchId = $catBranch;
                } elseif ($catBranch !== $branchId) {
                    throw ValidationException::withMessages([
                        'items' => ['All items must belong to the same restaurant branch.'],
                    ]);
                }
            }

            $lines[] = [
                'menu_item_id' => $menuItem->id,
                'item_name' => $menuItem->name,
                'quantity' => $qty,
                'unit_price' => $unit,
                'subtotal' => $lineSubtotal,
            ];
        }

        return [
            'subtotal' => round($subtotal, 2),
            'branch_id' => $branchId,
            'lines' => $lines,
        ];
    }

    /**
     * F&B totals honour admin tax/service rates and inclusive vs exclusive menu pricing.
     *
     * @return array{subtotal: float, tax: float, service_charge: float, total: float, tax_rate?: float, service_charge_rate?: float, tax_inclusive?: bool}
     */
    protected function assertCardPayable(float $total): void
    {
        app(StripePaymentService::class)->assertChargeable($total);
    }

    protected function calculateTotals(float $subtotal, float $discountAmount = 0.0): array
    {
        return app(PricingService::class)->diningTotals($subtotal, $discountAmount);
    }

    protected function createOrderRecord(array $meta, array $totals): FoodOrder
    {
        $payload = [
            'user_id' => $meta['user_id'] ?? auth()->id(),
            'restaurant_table_id' => $meta['restaurant_table_id'] ?? null,
            'booking_id' => $meta['booking_id'] ?? null,
            'order_code' => 'ORD-'.strtoupper(Str::random(10)),
            'status' => 'pending',
            'note' => $meta['note'] ?? null,
            'subtotal' => $totals['subtotal'],
            'tax' => $totals['tax'],
            'service_charge' => $totals['service_charge'],
            'total' => $totals['total'],
            'fulfillment_type' => $meta['fulfillment_type'] ?? 'dine_in',
            'payment_method' => $meta['payment_method'] ?? null,
            'client_request_id' => $meta['client_request_id'] ?? null,
        ];

        if (Schema::hasColumn('food_orders', 'discount_amount')) {
            $payload['discount_amount'] = $meta['discount_amount'] ?? $totals['discount_amount'] ?? 0;
        }

        if (Schema::hasColumn('food_orders', 'coupon_id') && ! empty($meta['coupon_id'])) {
            $payload['coupon_id'] = $meta['coupon_id'];
        }

        if (Schema::hasColumn('food_orders', 'branch_id') && ! empty($meta['branch_id'])) {
            $payload['branch_id'] = $meta['branch_id'];
        }

        return FoodOrder::create($payload);
    }

    /**
     * @param  list<array>  $lines
     */
    protected function persistLines(FoodOrder $order, array $lines): void
    {
        foreach ($lines as $line) {
            FoodOrderItem::create([
                'food_order_id' => $order->id,
                'menu_item_id' => $line['menu_item_id'],
                'item_name' => $line['item_name'],
                'quantity' => $line['quantity'],
                'unit_price' => $line['unit_price'],
                'subtotal' => $line['subtotal'],
            ]);
        }
    }

    protected function resolveGuestChargeBooking(User $user, int $bookingId): Booking
    {
        $booking = Booking::with('rooms')->find($bookingId);
        if (! $booking) {
            throw ValidationException::withMessages(['booking_id' => ['Booking not found.']]);
        }

        $this->bookings->assertAccessible($booking, $user);

        if (! in_array($booking->status, ['confirmed', 'checked_in'], true)) {
            throw ValidationException::withMessages([
                'booking_id' => ['Room service is only available for confirmed or in-house stays.'],
            ]);
        }

        return $booking;
    }

    protected function createRoomChargeRecords(FoodOrder $order, Booking $booking): void
    {
        if (RestaurantBill::query()->where('food_order_id', $order->id)->exists()) {
            return;
        }

        RestaurantBill::create([
            'food_order_id' => $order->id,
            'bill_number' => 'BILL-'.strtoupper(Str::random(8)),
            'subtotal' => $order->subtotal,
            'tax' => $order->tax + (float) ($order->service_charge ?? 0),
            'discount' => 0,
            'total' => $order->total,
            'payment_method' => 'room_charge',
            'status' => 'unpaid',
        ]);

        Payment::create([
            'booking_id' => $booking->id,
            'user_id' => $order->user_id,
            'source' => 'restaurant',
            'reference_type' => FoodOrder::class,
            'reference_id' => $order->id,
            'amount' => $order->total,
            'method' => 'online',
            'payment_method' => 'room_charge',
            'currency' => 'USD',
            'subtotal' => $order->subtotal,
            'tax' => $order->tax,
            'service_charge' => $order->service_charge ?? 0,
            'paid_amount' => 0,
            'balance' => $order->total,
            'status' => 'pending',
            'created_by' => $order->user_id,
            'transaction_ref' => 'FO-'.strtoupper(uniqid()),
        ]);
    }

    /**
     * @return array{order: FoodOrder, khqr?: array<string, mixed>}
     */
    protected function wrapGuestOrderResponse(FoodOrder $order, User $user, ?string $paymentMethod): array
    {
        $payload = ['order' => $order->load('orderItems')];

        if ($paymentMethod === 'khqr') {
            $payment = $this->payments->initiateFoodOrderKhqr($order, $user);
            $qrPayload = (string) $payment->qr_payload;
            $seconds = $payment->expires_at
                ? max(0, (int) $payment->expires_at->diffInSeconds(now()))
                : (int) config('services.bakong.qr_ttl_seconds', 300);
            $payload['khqr'] = [
                'payment_id' => $payment->payment_id,
                'id' => $payment->id,
                'amount' => (float) $payment->amount,
                'currency' => $payment->currency,
                'status' => $payment->status,
                'khqr_md5' => $payment->khqr_md5,
                'qr_payload' => $qrPayload,
                'qr_svg' => $qrPayload !== '' ? $this->khqrImages->svg($qrPayload) : '',
                'expires_at' => $payment->expires_at?->toIso8601String(),
                'seconds_remaining' => $seconds,
            ];
        }

        return $payload;
    }

    /**
     * After KHQR funds are verified, advance the kitchen queue for the linked food order.
     */
    public function settleFoodOrderKhqrPayment(Payment $payment): void
    {
        $payment->loadMissing('payable');
        $order = $payment->payable;

        if (! $order instanceof FoodOrder) {
            return;
        }

        if ($order->status === 'cancelled') {
            // Funds captured after the order expired or was cancelled: finance must refund or revive it.
            $payment->update([
                'needs_reconciliation' => true,
                'reconciliation_reason' => 'Payment received for cancelled food order '.($order->order_code ?: '#'.$order->id),
            ]);
            Log::warning('Food order paid after cancellation', ['food_order_id' => $order->id, 'payment_id' => $payment->id]);

            return;
        }

        if ($order->status !== 'pending') {
            return;
        }

        $patch = [
            'status' => 'preparing',
        ];
        if (Schema::hasColumn('food_orders', 'paid_at')) {
            $patch['paid_at'] = now();
        }

        $order->update($patch);

        $orderId = $order->id;
        DB::afterCommit(fn () => $this->announceToKitchen($orderId));
    }

    /**
     * Cancel card / KHQR orders that were never paid, so abandoned checkouts do not linger as pending.
     * Card orders are checked against Stripe first: a captured intent is settled, never cancelled.
     *
     * @return int orders cancelled
     */
    public function expireAbandonedOnlineOrders(int $minutes = 60): int
    {
        $cutoff = now()->subMinutes(max(1, $minutes));
        $expired = 0;

        FoodOrder::withoutGlobalScope(BranchScope::class)
            ->where('status', 'pending')
            ->whereIn('payment_method', self::ONLINE_PAYMENT_METHODS)
            ->when(Schema::hasColumn('food_orders', 'paid_at'), fn ($q) => $q->whereNull('paid_at'))
            ->where('created_at', '<', $cutoff)
            ->chunkById(100, function ($orders) use (&$expired) {
                foreach ($orders as $order) {
                    if ($this->expireAbandonedOnlineOrder($order)) {
                        $expired++;
                    }
                }
            });

        return $expired;
    }

    protected function expireAbandonedOnlineOrder(FoodOrder $order): bool
    {
        if ($order->payment_method === 'card'
            && ! app(StripePaymentService::class)->releaseAbandonedFoodOrderIntents($order)) {
            return false;
        }

        return DB::transaction(function () use ($order) {
            $locked = FoodOrder::withoutGlobalScope(BranchScope::class)->whereKey($order->id)->lockForUpdate()->first();
            if (! $locked || $locked->status !== 'pending' || $locked->paid_at) {
                return false;
            }

            Payment::query()
                ->where('reference_type', FoodOrder::class)
                ->where('reference_id', $locked->id)
                ->where('status', 'pending')
                ->update(['status' => 'failed', 'note' => 'Expired: food order abandoned before payment']);

            $locked->update(['status' => 'cancelled']);

            if ($locked->coupon_id && ($coupon = Coupon::find($locked->coupon_id))) {
                $this->coupons->releaseFoodOrderUsage($coupon, $locked->id);
            }

            return true;
        });
    }

    protected function awaitsOnlinePayment(FoodOrder $order): bool
    {
        return $order->status === 'pending' && in_array($order->payment_method, self::ONLINE_PAYMENT_METHODS, true);
    }

    protected function announceToKitchen(int $orderId): void
    {
        $order = FoodOrder::withoutGlobalScope(BranchScope::class)->find($orderId);
        if (! $order) {
            return;
        }

        app(NotificationService::class)->onFoodOrderPlaced($order->id);
        app(TelegramAlertService::class)->foodOrderPlaced($order);
    }
}
