<?php

namespace App\Console\Commands;

use App\Services\RestaurantService;
use Illuminate\Console\Command;

class ExpireUnpaidFoodOrdersCommand extends Command
{
    protected $signature = 'dining:expire-unpaid-orders {--minutes=60 : Cancel card/KHQR orders still unpaid after this many minutes}';

    protected $description = 'Cancel abandoned card / KHQR food orders that were never paid';

    public function handle(RestaurantService $restaurant): int
    {
        $minutes = (int) $this->option('minutes');
        if ($minutes < 15) {
            $this->error('--minutes must be at least 15 so guests mid-checkout are not cancelled.');

            return self::INVALID;
        }

        $count = $restaurant->expireAbandonedOnlineOrders($minutes);
        $this->info("Cancelled {$count} unpaid food order(s) older than {$minutes} minutes.");

        return self::SUCCESS;
    }
}
