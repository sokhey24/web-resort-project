<?php

namespace App\Listeners;

use App\Events\BookingPaid;
use App\Models\Booking;
use App\Services\FolioService;
use App\Services\LoyaltyService;

class AwardLoyaltyOnBookingPaid
{
    public function __construct(
        protected FolioService $folios,
        protected LoyaltyService $loyalty,
    ) {}

    public function handle(BookingPaid $event): void
    {
        $booking = Booking::with('user')->find($event->bookingId);
        if (! $booking?->user) {
            return;
        }

        $booking->load(['payments', 'invoice', 'rooms']);
        if ($this->folios->outstandingBalance($booking) > 0.009) {
            return;
        }

        $this->loyalty->awardForAmount(
            $booking->user,
            (float) $booking->total_amount,
            'booking:'.$booking->id
        );
    }
}