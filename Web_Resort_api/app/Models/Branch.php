<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class Branch extends Model
{
    protected $fillable = [
        'resort_id',
        'name',
        'name_km',
        'slug',
        'city',
        'province',
        'address',
        'description',
        'description_km',
        'tagline',
        'tagline_km',
        'phone',
        'email',
        'cover_image',
        'background_image',
        'hero_video_url',
        'hero_video_path',
        'hero_media_type',
        'gallery_images',
        'latitude',
        'longitude',
        'region_group',
        'google_maps_url',
        'arrival_guide',
        'arrival_guide_km',
        'display_order',
        'stars',
        'manager_name',
        'status',
        'checkin_time',
        'checkout_time',
        'is_active',
        'amenities',
        'dining_showcase_enabled',
        'dining_showcase_config',
    ];

    protected $casts = [
        'latitude' => 'float',
        'longitude' => 'float',
        'display_order' => 'integer',
        'stars' => 'integer',
        'is_active' => 'boolean',
        'amenities' => 'array',
        'gallery_images' => 'array',
        'hero_media_type' => 'string',
        'dining_showcase_enabled' => 'boolean',
        'dining_showcase_config' => 'array',
    ];

    /**
     * Guarantee every branch has a unique, URL-safe slug (generated from the name when blank).
     */
    protected static function booted(): void
    {
        static::saving(function (Branch $branch) {
            if (blank($branch->slug) && filled($branch->name)) {
                $base = Str::slug($branch->name) ?: 'branch';
                $slug = $base;
                $i = 2;
                while (static::where('slug', $slug)->where('id', '!=', $branch->id ?? 0)->exists()) {
                    $slug = "{$base}-{$i}";
                    $i++;
                }
                $branch->slug = $slug;
            }
        });
    }

    public function resort()
    {
        return $this->belongsTo(Resort::class);
    }

    public function rooms()
    {
        return $this->hasMany(Room::class);
    }

    public function roomTypes()
    {
        return $this->hasMany(RoomType::class);
    }

    public function restaurantTables()
    {
        return $this->hasMany(RestaurantTable::class);
    }

    public function foodCategories()
    {
        return $this->hasMany(FoodCategory::class);
    }

    public function restaurants()
    {
        return $this->hasMany(Restaurant::class);
    }

    public function bookings()
    {
        return $this->hasMany(Booking::class);
    }

    public function users()
    {
        return $this->belongsToMany(User::class, 'user_branch')
            ->withPivot(['role', 'is_primary', 'assigned_at']);
    }

    /**
     * Retrieve the model for a bound value (supports both ID and slug).
     */
    public function resolveRouteBinding($value, $field = null)
    {
        if ($field) {
            return parent::resolveRouteBinding($value, $field);
        }

        if (is_numeric($value)) {
            return $this->where('id', (int) $value)->firstOrFail();
        }

        return $this->where('slug', $value)->firstOrFail();
    }
}

