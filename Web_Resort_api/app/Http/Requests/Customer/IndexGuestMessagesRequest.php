<?php

namespace App\Http\Requests\Customer;

use App\Services\GuestMessageService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class IndexGuestMessagesRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    public function rules(): array
    {
        return [
            'category' => ['sometimes', Rule::in(GuestMessageService::CATEGORIES)],
            'kind' => ['sometimes', Rule::in(GuestMessageService::KINDS)],
            'page' => 'sometimes|integer|min:1',
            'per_page' => 'sometimes|integer|min:1|max:50',
        ];
    }

    protected function prepareForValidation(): void
    {
        if (! $this->has('category')) {
            $this->merge(['category' => 'all']);
        }
    }
}