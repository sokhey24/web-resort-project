<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\Coupon;
use App\Models\CouponUsage;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\ValidationException;

/**
 * Coupons stack *after* the room percentage discount.
 *
 * The coupon always applies to the already-discounted subtotal, so a stay can
 * never have the same money taken off twice, and min_order is measured against
 * what the guest would actually pay for the rooms rather than the list price.
 */
class CouponService
{
    public function find(?string $code): ?Coupon
    {
        $code = strtoupper(trim((string) $code));

        if ($code === '') {
            return null;
        }

        return Coupon::whereRaw('UPPER(code) = ?', [$code])->first();
    }

    /**
     * Look up and validate a coupon against a discounted subtotal in cents.
     * Returns null when no code was supplied.
     */
    public function resolve(
        ?string $code,
        int $netCents,
        string $scope = 'all',
        ?int $branchId = null,
        ?int $userId = null,
        bool $lockForUpdate = false
    ): ?Coupon {
        $code = trim((string) $code);

        if ($code === '') {
            return null;
        }

        $coupon = $this->find($code);

        if (! $coupon) {
            throw ValidationException::withMessages(['coupon_code' => ['This promo code is not recognised.']]);
        }

        // Inside a booking transaction: take the row lock *before* the limit checks so two
        // concurrent redemptions queue up and the loser sees the updated used_count.
        if ($lockForUpdate) {
            $coupon = $this->lockForRedemption($coupon->id) ?? $coupon;
        }

        $this->assertUsableForScope($coupon, $scope, $netCents, $branchId, $userId);

        return $coupon;
    }

    /**
     * Re-read a coupon under a write lock. Must be called inside a transaction.
     */
    public function lockForRedemption(int $couponId): ?Coupon
    {
        return Coupon::query()->whereKey($couponId)->lockForUpdate()->first();
    }

    public function assertUsable(Coupon $coupon, int $netCents): void
    {
        $this->assertUsableForScope($coupon, 'all', $netCents, null, null);
    }

    public function assertUsableForScope(
        Coupon $coupon,
        string $scope,
        int $netCents,
        ?int $branchId,
        ?int $userId
    ): void {
        if ($coupon->status !== 'active') {
            throw ValidationException::withMessages(['coupon_code' => ['This promo code is no longer active.']]);
        }

        if ($coupon->start_date && $coupon->start_date->isFuture()) {
            throw ValidationException::withMessages(['coupon_code' => ['This promo code is not yet active.']]);
        }

        if ($coupon->expires_at && $coupon->expires_at->isPast()) {
            throw ValidationException::withMessages(['coupon_code' => ['This promo code has expired.']]);
        }

        $applicableTo = $coupon->applicable_to ?? 'all';
        if ($applicableTo !== 'all' && $scope !== 'all' && $applicableTo !== $scope) {
            $message = $applicableTo === 'rooms'
                ? 'This voucher is only valid for room bookings.'
                : 'This voucher is only valid for restaurant dining.';
            throw ValidationException::withMessages(['coupon_code' => [$message]]);
        }

        if ($coupon->branch_id && $branchId && (int) $coupon->branch_id !== (int) $branchId) {
            throw ValidationException::withMessages([
                'coupon_code' => ['This promo code is not valid at this location.'],
            ]);
        }

        if ($coupon->usage_limit !== null && (int) $coupon->used_count >= (int) $coupon->usage_limit) {
            throw ValidationException::withMessages(['coupon_code' => ['This promo code has reached its usage limit.']]);
        }

        if ($userId && Schema::hasTable('coupon_usages')) {
            $perUserLimit = (int) ($coupon->usage_per_user_limit ?? 1);
            if ($perUserLimit > 0) {
                $usedByUser = $this->activeUsages()
                    ->where('coupon_id', $coupon->id)
                    ->where('user_id', $userId)
                    ->count();
                if ($usedByUser >= $perUserLimit) {
                    throw ValidationException::withMessages([
                        'coupon_code' => ['You have already used this promo code the maximum number of times.'],
                    ]);
                }
            }
        }

        $minOrderCents = (int) round(((float) $coupon->min_order) * 100);
        if ($minOrderCents > 0 && $netCents < $minOrderCents) {
            $required = number_format($minOrderCents / 100, 2);
            $message = $scope === 'restaurant'
                ? "This promo code requires a food order subtotal of at least {$required}."
                : "This promo code requires a room subtotal of at least {$required}.";
            throw ValidationException::withMessages(['coupon_code' => [$message]]);
        }
    }

    /**
     * Discount in cents, capped at the discounted subtotal so a coupon can never
     * push a booking negative.
     */
    public function discountCentsFor(Coupon $coupon, int $netCents): int
    {
        if ($netCents <= 0) {
            return 0;
        }

        $value = (float) $coupon->value;

        if ($value <= 0) {
            return 0;
        }

        $cents = $coupon->type === 'percent'
            ? (int) round(($netCents * min(100, $value)) / 100)
            : (int) round($value * 100);

        if ($coupon->max_discount_amount !== null && $coupon->type === 'percent') {
            $maxCents = (int) round(((float) $coupon->max_discount_amount) * 100);
            $cents = min($cents, $maxCents);
        }

        return max(0, min($netCents, $cents));
    }

    public function describe(Coupon $coupon): string
    {
        if ($coupon->type === 'percent') {
            $label = rtrim(rtrim(number_format((float) $coupon->value, 2), '0'), '.').'% off';
            if ($coupon->max_discount_amount !== null) {
                $label .= ' (max $'.number_format((float) $coupon->max_discount_amount, 2).')';
            }

            return $label;
        }

        return '$'.number_format((float) $coupon->value, 2).' off';
    }

    public function recordUsage(
        Coupon $coupon,
        ?int $userId,
        ?int $bookingId,
        ?int $foodOrderId,
        float $discountAmount
    ): void {
        $coupon->increment('used_count');

        if (Schema::hasTable('coupon_usages')) {
            CouponUsage::create([
                'coupon_id' => $coupon->id,
                'user_id' => $userId,
                'booking_id' => $bookingId,
                'food_order_id' => $foodOrderId,
                'discount_amount' => round($discountAmount, 2),
            ]);
        }
    }

    /**
     * Give a redemption back when its booking is cancelled or its checkout hold expires.
     *
     * Marks the booking's coupon_usages rows as voided (kept for audit) and decrements
     * used_count by the number of rows voided. Idempotent: a second call finds nothing to void.
     * Safe to call inside the cancelling transaction; it takes the coupon row lock.
     */
    public function releaseUsage(Coupon $coupon, ?User $user, Booking $booking): void
    {
        DB::transaction(function () use ($coupon, $user, $booking) {
            $locked = $this->lockForRedemption($coupon->id);
            if (! $locked) {
                return;
            }

            if (! Schema::hasTable('coupon_usages') || ! $this->supportsVoiding()) {
                // Legacy schema without per-usage rows: only the booking-linked counter can be undone.
                $locked->used_count = max(0, (int) $locked->used_count - 1);
                $locked->save();

                return;
            }

            $voided = CouponUsage::query()
                ->where('coupon_id', $locked->id)
                ->where('booking_id', $booking->id)
                ->whereNull('voided_at')
                ->update(['voided_at' => now()]);

            if ($voided > 0) {
                $locked->used_count = max(0, (int) $locked->used_count - $voided);
                $locked->save();

                Log::info('Coupon usage released', [
                    'coupon_id' => $locked->id,
                    'booking_id' => $booking->id,
                    'user_id' => $user?->id,
                    'voided' => $voided,
                ]);
            }
        });
    }

    /**
     * Give a redemption back when an unpaid food order is cancelled. Same rules as releaseUsage().
     */
    public function releaseFoodOrderUsage(Coupon $coupon, int $foodOrderId): void
    {
        DB::transaction(function () use ($coupon, $foodOrderId) {
            $locked = $this->lockForRedemption($coupon->id);
            if (! $locked) {
                return;
            }

            if (! Schema::hasTable('coupon_usages') || ! $this->supportsVoiding()) {
                $locked->used_count = max(0, (int) $locked->used_count - 1);
                $locked->save();

                return;
            }

            $voided = CouponUsage::query()
                ->where('coupon_id', $locked->id)
                ->where('food_order_id', $foodOrderId)
                ->whereNull('voided_at')
                ->update(['voided_at' => now()]);

            if ($voided > 0) {
                $locked->used_count = max(0, (int) $locked->used_count - $voided);
                $locked->save();
            }
        });
    }

    /** @return \Illuminate\Database\Eloquent\Builder<CouponUsage> */
    protected function activeUsages()
    {
        $query = CouponUsage::query();

        return $this->supportsVoiding() ? $query->whereNull('voided_at') : $query;
    }

    protected function supportsVoiding(): bool
    {
        static $supported = null;

        return $supported ??= Schema::hasColumn('coupon_usages', 'voided_at');
    }

    /** @deprecated Use recordUsage() */
    public function markUsed(Coupon $coupon): void
    {
        $coupon->increment('used_count');
    }
}
