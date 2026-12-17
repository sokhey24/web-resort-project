<?php

namespace App\Notifications;

use App\Models\Booking;

class BookingCancelledStaffNotification extends RmsDatabaseNotification
{
    /**
     * @param  array<string, mixed>  $payload  Enriched payload built by NotificationService::bookingPayload().
     */
    public function __construct(protected Booking $booking, protected array $payload = []) {}

    public function preferenceCategory(): string
    {
        return 'booking';
    }

    public function toDatabase(object $notifiable): array
    {
        $this->booking->loadMissing(['user']);
        $guestName = $this->payload['guest_name'] ?? $this->booking->user?->name ?? 'Guest';

        return array_merge([
            'category' => 'bookings',
            'action' => 'cancelled',
            'title' => 'Booking cancelled',
            'message' => ($this->booking->booking_code ?? 'Booking').' · '.$guestName,
            'user_name' => $guestName,
            'entity_type' => 'booking',
            'entity_id' => $this->booking->id,
            'url' => '/booking/bookings',
        ], $this->payload);
    }
}
