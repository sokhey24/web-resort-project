<?php

namespace App\Http\Resources;

use App\Services\PricingService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class MenuItemResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $customerCatalog = $request->is('api/customer/*') || $request->is('customer/*');

        $data = [
            'id' => $this->id,
            'food_category_id' => $this->food_category_id,
            'name' => $this->name,
            'description' => $this->description,
            'price' => $this->price !== null ? (float) $this->price : null,
            'name_km' => $this->name_km,
            'image' => $this->image,
            // Absolute public R2 URL; clients should prefer it over the bare object key.
            'image_url' => $this->image_url,
            'rating' => $this->rating !== null ? (float) $this->rating : null,
            'is_featured' => (bool) $this->is_featured,
            'is_available' => (bool) $this->is_available,
            'created_at' => optional($this->created_at)?->toIso8601String(),
            'updated_at' => optional($this->updated_at)?->toIso8601String(),
            'category' => $this->whenLoaded('category', fn () => FoodCategoryResource::make($this->category)->resolve()),
        ];

        if ($customerCatalog) {
            if (isset($this->approved_reviews_count)) {
                $data['review_count'] = (int) $this->approved_reviews_count;
            }

            $priceUsd = $this->price !== null ? (float) $this->price : 0.0;
            $priceCents = (int) round($priceUsd * 100);
            $pricing = app(PricingService::class);

            $isChefsPick = (bool) ($this->is_chefs_pick ?? false);
            $isFeatured = (bool) $this->is_featured;

            $data['price_khr'] = $pricing->centsToKhr($priceCents);
            $data['is_vegetarian'] = (bool) ($this->is_vegetarian ?? false);
            $data['is_spicy'] = (bool) ($this->is_spicy ?? false);
            $data['is_chef_special'] = $isChefsPick;
            $data['is_chefs_pick'] = $isChefsPick;
            $data['is_signature'] = $isFeatured || $isChefsPick;
        } else {
            $data['status'] = $this->status;
            $data['is_vegetarian'] = (bool) ($this->is_vegetarian ?? false);
            $data['is_spicy'] = (bool) ($this->is_spicy ?? false);
            $data['is_chefs_pick'] = (bool) ($this->is_chefs_pick ?? false);
        }

        return $data;
    }
}
