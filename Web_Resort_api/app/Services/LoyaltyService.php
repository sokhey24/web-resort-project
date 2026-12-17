<?php

namespace App\Services;

use App\Models\ActivityLog;
use App\Models\CustomerLoyalty;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Throwable;

class LoyaltyService
{
    public const POINTS_PER_USD = 10;

    public const AWARD_ACTION = 'loyalty_points_awarded';

    /**
     * @return array{tier: string, points_target: int|null}
     */
    public static function tierMetaForPoints(int $points): array
    {
        if ($points >= 15000) {
            return [
                'tier' => CustomerLoyalty::TIER_PLATINUM,
                'points_target' => null,
            ];
        }

        if ($points >= 5000) {
            return [
                'tier' => CustomerLoyalty::TIER_GOLD,
                'points_target' => 15000,
            ];
        }

        if ($points >= 1000) {
            return [
                'tier' => CustomerLoyalty::TIER_SILVER,
                'points_target' => 5000,
            ];
        }

        return [
            'tier' => CustomerLoyalty::TIER_BRONZE,
            'points_target' => 1000,
        ];
    }

    public function ensureForUser(User $user): ?CustomerLoyalty
    {
        if (! $user->isGuestAccount() && ! $user->isCustomer()) {
            return null;
        }

        if (! Schema::hasTable('customer_loyalty')) {
            return null;
        }

        try {
            return CustomerLoyalty::firstOrCreate(
                ['user_id' => $user->id],
                [
                    'points' => 0,
                    'tier' => CustomerLoyalty::TIER_BRONZE,
                    'points_target' => 1000,
                ]
            );
        } catch (Throwable) {
            return null;
        }
    }

    public function awardForAmount(User $user, float $amountUsd, string $referenceKey): ?CustomerLoyalty
    {
        if ($amountUsd <= 0) {
            return $this->ensureForUser($user);
        }

        if (! $user->isGuestAccount() && ! $user->isCustomer()) {
            return null;
        }

        if (! Schema::hasTable('customer_loyalty')) {
            return null;
        }

        $pointsDelta = (int) floor($amountUsd * self::POINTS_PER_USD);
        if ($pointsDelta <= 0) {
            return $this->ensureForUser($user);
        }

        try {
            return DB::transaction(function () use ($user, $pointsDelta, $referenceKey, $amountUsd) {
                if ($this->awardAlreadyRecorded($referenceKey)) {
                    return CustomerLoyalty::where('user_id', $user->id)->first();
                }

                $record = CustomerLoyalty::query()
                    ->where('user_id', $user->id)
                    ->lockForUpdate()
                    ->first();

                if (! $record) {
                    $record = $this->ensureForUser($user);
                }

                if (! $record) {
                    return null;
                }

                $record = CustomerLoyalty::query()
                    ->whereKey($record->id)
                    ->lockForUpdate()
                    ->firstOrFail();

                $newPoints = (int) $record->points + $pointsDelta;
                $meta = self::tierMetaForPoints($newPoints);

                $record->update([
                    'points' => $newPoints,
                    'tier' => $meta['tier'],
                    'points_target' => $meta['points_target'],
                ]);

                $this->recordAward($user, $referenceKey, $pointsDelta, $amountUsd, $newPoints);

                return $record->fresh();
            });
        } catch (Throwable) {
            return CustomerLoyalty::where('user_id', $user->id)->first();
        }
    }

    protected function awardAlreadyRecorded(string $referenceKey): bool
    {
        if (! Schema::hasTable('activity_logs')) {
            return false;
        }

        return ActivityLog::query()
            ->where('action', self::AWARD_ACTION)
            ->where('description', $referenceKey)
            ->exists();
    }

    protected function recordAward(
        User $user,
        string $referenceKey,
        int $pointsDelta,
        float $amountUsd,
        int $newBalance
    ): void {
        if (! Schema::hasTable('activity_logs')) {
            return;
        }

        ActivityLog::create([
            'user_id' => $user->id,
            'action' => self::AWARD_ACTION,
            'model_type' => CustomerLoyalty::class,
            'model_id' => $user->id,
            'description' => $referenceKey,
            'changes' => [
                'reference_key' => $referenceKey,
                'amount_usd' => round($amountUsd, 2),
                'points_awarded' => $pointsDelta,
                'points_balance' => $newBalance,
            ],
        ]);
    }
}