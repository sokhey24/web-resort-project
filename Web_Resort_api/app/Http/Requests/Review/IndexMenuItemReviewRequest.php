<?php

namespace App\Http\Requests\Review;

use App\Services\MenuItemReviewService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class IndexMenuItemReviewRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'page' => 'sometimes|integer|min:1',
            'per_page' => 'sometimes|integer|min:1|max:50',
            'search' => 'nullable|string|max:255',
            'rating' => 'nullable|integer|min:1|max:5',
            'status' => ['nullable', Rule::in(MenuItemReviewService::STATUSES)],
            'branch_id' => 'nullable|integer|exists:branches,id',
            'menu_item_id' => 'nullable|integer|exists:menu_items,id',
            'verified_diner' => 'nullable|boolean',
            'date_from' => 'nullable|date',
            'date_to' => 'nullable|date|after_or_equal:date_from',
        ];
    }
}