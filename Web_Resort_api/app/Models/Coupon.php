<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Coupon extends Model
{
    protected $fillable = [
        'code',
        'type',
        'value',
        'min_order',
        'max_discount_amount',
        'usage_limit',
        'usage_per_user_limit',
        'used_count',
        'start_date',
        'expires_at',
        'status',
        'applicable_to',
        'branch_id',
    ];

    protected $casts = [
        'expires_at' => 'datetime',
        'start_date' => 'datetime',
        'max_discount_amount' => 'decimal:2',
    ];

    /**
     * Whether the coupon can currently be redeemed (status, date window, global usage cap).
     */
    public function isCurrentlyRedeemable(): bool
    {
        if ($this->status !== 'active') {
            return false;
        }

        if ($this->start_date && $this->start_date->isFuture()) {
            return false;
        }

        if ($this->expires_at && $this->expires_at->isPast()) {
            return false;
        }

        if ($this->usage_limit !== null && (int) $this->used_count >= (int) $this->usage_limit) {
            return false;
        }

        return true;
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function usages(): HasMany
    {
        return $this->hasMany(CouponUsage::class);
    }
}
