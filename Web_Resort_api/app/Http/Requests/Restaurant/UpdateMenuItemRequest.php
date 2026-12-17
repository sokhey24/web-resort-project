<?php

namespace App\Http\Requests\Restaurant;

use Illuminate\Foundation\Http\FormRequest;

class UpdateMenuItemRequest extends FormRequest
{
    public function authorize(): bool
    {
        return (bool) $this->user();
    }

    public function rules(): array
    {
        $rules = [
            'food_category_id' => 'sometimes|exists:food_categories,id',
            'name' => 'sometimes|string|max:255',
            'description' => 'nullable|string',
            'price' => 'sometimes|numeric|min:0',
            'name_km' => 'nullable|string|max:255',
            'is_available' => 'sometimes|boolean',
            'is_featured' => 'sometimes|boolean',
            'is_vegetarian' => 'sometimes|boolean',
            'is_spicy' => 'sometimes|boolean',
            'is_chefs_pick' => 'sometimes|boolean',
            'rating' => 'nullable|numeric|min:0|max:5',
            'status' => 'sometimes|in:active,inactive',
        ];

        if ($this->hasFile('image')) {
            $rules['image'] = 'image|max:2048';
        } else {
            $rules['image'] = 'nullable|string|max:2048';
        }

        return $rules;
    }
}
