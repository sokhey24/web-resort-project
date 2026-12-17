<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class EmailCampaignSetting extends Model
{
    public const TRIGGERS = ['first_booking_only', 'all_bookings', 'all_orders'];

    protected $fillable = [
        'promo_invoice_enabled',
        'promo_invoice_trigger',
        'promo_invoice_coupon_id',
        'festival_mode_enabled',
        'festival_campaign_name',
        'festival_coupon_id',
    ];

    protected $casts = [
        'promo_invoice_enabled' => 'boolean',
        'festival_mode_enabled' => 'boolean',
        'promo_invoice_coupon_id' => 'integer',
        'festival_coupon_id' => 'integer',
    ];

    /**
     * The campaign configuration is a singleton row; create it on first access.
     */
    public static function current(): self
    {
        return static::query()->orderBy('id')->first()
            ?? static::create([
                'promo_invoice_enabled' => false,
                'promo_invoice_trigger' => 'first_booking_only',
                'festival_mode_enabled' => false,
            ]);
    }

    public function promoCoupon(): BelongsTo
    {
        return $this->belongsTo(Coupon::class, 'promo_invoice_coupon_id');
    }

    public function festivalCoupon(): BelongsTo
    {
        return $this->belongsTo(Coupon::class, 'festival_coupon_id');
    }
}
