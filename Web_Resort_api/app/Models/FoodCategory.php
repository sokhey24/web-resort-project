<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class FoodCategory extends Model
{
    /**
     * Guest-site filter keys and the words in a category name that map to them
     * ("Khmer Food" -> khmer). Anything else falls back to the name's slug.
     */
    public const KEY_KEYWORDS = [
        'khmer' => ['khmer', 'cambodian'],
        'asian' => ['asian', 'thai', 'japanese', 'chinese', 'vietnamese'],
        'western' => ['western', 'european', 'italian', 'american', 'french'],
        'seafood' => ['seafood', 'fish'],
        'drinks' => ['drink', 'beverage', 'cocktail', 'coffee', 'tea'],
        'desserts' => ['dessert', 'sweet', 'pastry', 'cake'],
    ];

    protected $fillable = ['resort_id', 'branch_id', 'name', 'description', 'image', 'status'];

    protected static function booted(): void
    {
        $flush = static fn () => MenuItem::flushPopularCache();

        static::saved($flush);
        static::deleted($flush);
    }

    public function resort()    { 
        return $this->belongsTo(Resort::class); 
    }

    public function branch()    { 
        return $this->belongsTo(Branch::class);
     }
    public function menuItems() { 
        return $this->hasMany(MenuItem::class); 
    }

    /** Stable lowercase key the guest site filters on (khmer, western, ...). */
    public function getCategoryKeyAttribute(): string
    {
        $name = Str::lower((string) $this->name);

        foreach (self::KEY_KEYWORDS as $key => $words) {
            foreach ($words as $word) {
                if (str_contains($name, $word)) {
                    return $key;
                }
            }
        }

        return Str::slug($name) ?: 'other';
    }
}
