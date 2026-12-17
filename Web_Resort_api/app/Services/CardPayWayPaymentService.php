<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\FoodOrder;
use App\Models\Payment;
use App\Models\User;
use Illuminate\Validation\ValidationException;

/**
 * ABA Card PayWay integration (hosted checkout + IPN).
 *
 * Implement createPurchase(), verifyHash(), and settlement hooks here, then wire
 * PaymentService::{settleResortPaymentRecord,settleFoodOrderKhqrPayment}-style paths.
 */
class CardPayWayPaymentService
{
    public function __construct(
        protected PaymentService $payments,
        protected BookingService $bookings,
    ) {}

    public function isEnabled(): bool
    {
        return filled(config('services.payway.merchant_id'))
            && filled(config('services.payway.api_key'));
    }

    protected function assertEnabled(): void
    {
        if (! $this->isEnabled()) {
            throw ValidationException::withMessages([
                'payway' => ['Card PayWay is not configured on this server.'],
            ]);
        }
    }

    /**
     * @return array<string, mixed> checkout payload for the guest SPA
     */
    public function createBookingCheckout(
        Booking $booking,
        User $actor,
        ?string $clientRequestId = null,
        ?string $returnUrl = null,
        ?string $cancelUrl = null,
    ): array {
        $this->assertEnabled();
        $this->bookings->assertAccessible($booking, $actor);

        throw ValidationException::withMessages([
            'payway' => ['Card PayWay checkout is not implemented yet.'],
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    public function createFoodCheckout(
        FoodOrder $order,
        User $actor,
        ?string $clientRequestId = null,
        ?string $returnUrl = null,
        ?string $cancelUrl = null,
    ): array {
        $this->assertEnabled();

        throw ValidationException::withMessages([
            'payway' => ['Card PayWay food checkout is not implemented yet.'],
        ]);
    }

    /**
     * @return array{status: string, paid: bool, message: string, payment?: Payment}
     */
    public function syncTransaction(Payment $payment, User $actor): array
    {
        $this->assertEnabled();
        $this->payments->assertAccessible($payment, $actor);

        throw ValidationException::withMessages([
            'payway' => ['Card PayWay sync is not implemented yet.'],
        ]);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @param  array<string, mixed>  $headers
     */
    public function handleCallback(array $payload, array $headers): void
    {
        $this->assertEnabled();

        throw ValidationException::withMessages([
            'payway' => ['Card PayWay callback is not implemented yet.'],
        ]);
    }

    /**
     * @param  array<string, mixed>  $query
     * @param  array<string, mixed>  $body
     * @return array<string, mixed>
     */
    public function handleReturn(array $query, array $body): array
    {
        return [
            'status' => 'pending',
            'message' => 'Return received. Confirm payment status via sync or staff folio.',
            'tran_id' => $query['tran_id'] ?? $body['tran_id'] ?? null,
        ];
    }
}