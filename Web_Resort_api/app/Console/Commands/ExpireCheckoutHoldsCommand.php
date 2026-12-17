<?php

namespace App\Console\Commands;

use App\Services\BookingService;
use Illuminate\Console\Command;

class ExpireCheckoutHoldsCommand extends Command
{
    protected $signature = 'bookings:expire-checkout-holds';

    protected $description = 'Cancel website pending bookings whose checkout hold has expired (optional cleanup)';

    public function handle(BookingService $bookings): int
    {
        $count = $bookings->expireStaleCheckoutHolds();
        $this->info("Cancelled {$count} expired checkout hold(s).");

        return self::SUCCESS;
    }
}
