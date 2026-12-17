<?php

namespace App\Notifications;

use App\Models\Booking;
use App\Models\Payment;

class BookingPaidStaffNotification extends RmsDatabaseNotification
{
    /**
     * @param  array<string, mixed>  $payload  Enriched payload built by NotificationService::bookingPayload().
     */
    public function __construct(
        protected Booking $booking,
        protected Payment $payment,
        protected array $payload = [],
    ) {}

    public function preferenceCategory(): string
    {
        return 'payment';
    }

    public function toDatabase(object $notifiable): array
    {
        $this->booking->loadMissing(['user']);
        $guestName = $this->payload['guest_name'] ?? $this->booking->user?->name ?? 'Guest';

        return array_merge([
            'category' => 'bookings',
            'action' => 'paid',
            'title' => 'Payment received',
            'message' => ($this->booking->booking_code ?? 'Booking').' · $'.number_format((float) $this->payment->paid_amount, 2),
            'user_name' => $guestName,
            'payment_amount' => (float) $this->payment->paid_amount,
            'entity_type' => 'booking',
            'entity_id' => $this->booking->id,
            'url' => '/resort/payments',
        ], $this->payload);
    }
}
