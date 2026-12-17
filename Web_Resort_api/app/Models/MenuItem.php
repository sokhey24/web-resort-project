<?php

namespace App\Models;

use App\Support\MediaDisk;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Cache;

class MenuItem extends Model
{
    /** Bumping this key invalidates every cached popular-dishes response at once. */
    public const POPULAR_CACHE_VERSION_KEY = 'menu:popular:version';

    protected $fillable = [
        'food_category_id', 'name', 'name_km', 'description', 'price', 'image',
        'is_available', 'is_featured', 'is_vegetarian', 'is_spicy', 'is_chefs_pick',
        'rating', 'status',
    ];

    protected $casts = [
        'price' => 'decimal:2',
        'rating' => 'float',
        'is_available' => 'boolean',
        'is_featured' => 'boolean',
        'is_vegetarian' => 'boolean',
        'is_spicy' => 'boolean',
        'is_chefs_pick' => 'boolean',
    ];

    protected static function booted(): void
    {
        $flush = static fn () => static::flushPopularCache();

        static::saved($flush);
        static::deleted($flush);
    }

    public static function flushPopularCache(): void
    {
        Cache::forever(self::POPULAR_CACHE_VERSION_KEY, (int) Cache::get(self::POPULAR_CACHE_VERSION_KEY, 1) + 1);
    }

    public function category(){ 
        return $this->belongsTo(FoodCategory::class, 'food_category_id'); }
    public function orderItems()
    {
        return $this->hasMany(FoodOrderItem::class);
    }

    public function reviews()
    {
        return $this->hasMany(MenuItemReview::class);
    }

    public function approvedReviews()
    {
        return $this->hasMany(MenuItemReview::class)->where('status', 'approved');
    }

    /** Items a guest can actually order right now. */
    public function scopeOrderable(Builder $query): Builder
    {
        return $query->where('status', 'active')->where('is_available', true);
    }

    /**
     * Popularity ranking: chef-featured first, then best rated (unrated last), then
     * most ordered. `order_count` is the number of units sold, selected by the caller.
     */
    public function scopeRankedByPopularity(Builder $query): Builder
    {
        return $query
            ->orderByDesc('is_featured')
            ->orderByRaw('rating IS NULL')
            ->orderByDesc('rating')
            ->orderByDesc('order_count')
            ->orderBy('name');
    }

    /** Absolute public URL (R2 CDN) of the dish photo, or null. */
    public function getImageUrlAttribute(): ?string
    {
        return MediaDisk::url($this->image);
    }
}
