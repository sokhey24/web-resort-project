<?php

namespace App\Notifications;

use App\Models\Booking;
use App\Models\Payment;

class BookingReconciliationRequiredStaffNotification extends RmsDatabaseNotification
{
    /**
     * @param  array<string, mixed>  $payload  Enriched payload built by NotificationService::bookingPayload().
     */
    public function __construct(
        protected Booking $booking,
        protected ?Payment $payment,
        protected string $reason,
        protected array $payload = [],
    ) {}

    public function preferenceCategory(): string
    {
        return 'payment';
    }

    public function toDatabase(object $notifiable): array
    {
        $code = $this->booking->booking_code ?? ('#BK-'.$this->booking->id);

        return array_merge([
            'category' => 'bookings',
            'action' => 'reconciliation_required',
            'title' => 'Payment reconciliation required',
            'message' => "{$code} · {$this->reason}",
            'reason' => $this->reason,
            'payment_id' => $this->payment?->id,
            'payment_code' => $this->payment?->payment_id,
            'paid_amount' => $this->payment ? (float) $this->payment->paid_amount : null,
            'entity_type' => 'booking',
            'entity_id' => $this->booking->id,
            'url' => '/booking/bookings',
        ], $this->payload);
    }
}
