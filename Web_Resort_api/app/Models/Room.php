<?php

namespace App\Models;

use App\Traits\BelongsToBranch;
use Illuminate\Database\Eloquent\Model;

class Room extends Model
{
    use BelongsToBranch;

    protected $fillable = [
        'resort_id', 'branch_id', 'room_type_id',
        'room_number', 'floor', 'view',
        'price_per_night', 'tax_rate', 'service_charge_rate',
        'discount_percent', 'status', 'notes',
    ];

    protected $casts = [
        'discount_percent' => 'float',
        'tax_rate' => 'float',
        'service_charge_rate' => 'float',
        'price_per_night' => 'float',
    ];

    protected $appends = [
        'effective_price',
        'effective_price_per_night',
        'effective_discount_percent',
        'discounted_price_per_night',
    ];

    /** Catalogue rate: room override, otherwise the room type base price. */
    public function getEffectivePricePerNightAttribute(): float
    {
        return app(\App\Services\PricingService::class)->resolvePricePerNight($this);
    }

    /** Alias for API consumers (`effective_price`). */
    public function getEffectivePriceAttribute(): float
    {
        if ($this->price_per_night && (float) $this->price_per_night > 0) {
            return (float) $this->price_per_night;
        }

        $this->loadMissing('roomType');

        return (float) ($this->roomType?->base_price ?? 0.0);
    }

    /** Own percentage, or the room type campaign when this room has no override. */
    public function getEffectiveDiscountPercentAttribute(): float
    {
        return app(\App\Services\PricingService::class)->resolveDiscountPercent($this);
    }

    public function getDiscountedPricePerNightAttribute(): float
    {
        $price = $this->effective_price_per_night;
        $percent = $this->effective_discount_percent;

        return round($price - ($price * $percent / 100), 2);
    }

    public function resort()   
    { return $this->belongsTo(Resort::class); 
    }
    public function branch()   
    { return $this->belongsTo(Branch::class);
     }
    public function roomType() 
    { return $this->belongsTo(RoomType::class); 
    }
    public function images()
    {
        return $this->hasMany(RoomImage::class)->orderByDesc('is_primary');
    }
    public function bookings() 
    { return $this->belongsToMany(Booking::class, 'booking_rooms'); 
    }
}
