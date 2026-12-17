<?php

namespace App\Listeners;

use App\Events\BookingPaid;
use App\Models\Booking;
use App\Services\BookingService;

class ConfirmBookingWhenFullyPaid
{
    public function __construct(protected BookingService $bookings) {}

    public function handle(BookingPaid $event): void
    {
        $booking = Booking::find($event->bookingId);
        if (! $booking) {
            return;
        }

        $actor = $booking->user_id ? \App\Models\User::find($booking->user_id) : null;
        $payment = \App\Models\Payment::find($event->paymentId);
        $this->bookings->confirmIfFullyPaid($booking, $actor, $payment);
    }
}
