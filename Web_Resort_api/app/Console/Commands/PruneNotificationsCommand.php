<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class PruneNotificationsCommand extends Command
{
    protected $signature = 'notifications:prune {--days=60 : Delete read/dismissed notifications older than this many days} {--inactive-days=90 : Delete unread notifications for inactive accounts older than this many days}';

    protected $description = 'Permanently delete old read/dismissed notifications and stale unread rows for inactive accounts';

    public function handle(): int
    {
        $days = max(1, (int) $this->option('days'));
        $inactiveDays = max(1, (int) $this->option('inactive-days'));
        $readCutoff = now()->subDays($days);
        $inactiveCutoff = now()->subDays($inactiveDays);
        $hasDismissed = Schema::hasColumn('notifications', 'dismissed_at');

        $deletedRead = DB::table('notifications')
            ->where('created_at', '<', $readCutoff)
            ->where(function ($q) use ($hasDismissed) {
                $q->whereNotNull('read_at');
                if ($hasDismissed) {
                    $q->orWhereNotNull('dismissed_at');
                }
            })
            ->delete();

        $inactiveUserIds = User::query()
            ->where(function ($q) use ($inactiveCutoff) {
                $q->whereNull('last_login_at')
                    ->orWhere('last_login_at', '<', $inactiveCutoff);
            })
            ->pluck('id');

        $deletedInactive = 0;
        if ($inactiveUserIds->isNotEmpty()) {
            $deletedInactive = DB::table('notifications')
                ->where('notifiable_type', User::class)
                ->whereIn('notifiable_id', $inactiveUserIds)
                ->whereNull('read_at')
                ->when($hasDismissed, fn ($q) => $q->whereNull('dismissed_at'))
                ->where('created_at', '<', $inactiveCutoff)
                ->delete();
        }

        $this->info("Pruned {$deletedRead} read/dismissed notification(s) older than {$days} day(s).");
        $this->info("Pruned {$deletedInactive} unread notification(s) for inactive accounts older than {$inactiveDays} day(s).");

        return self::SUCCESS;
    }
}
