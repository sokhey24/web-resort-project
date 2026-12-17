<?php

namespace App\Http\Requests\Notification;

use Illuminate\Foundation\Http\FormRequest;

class UpdateNotificationPreferencesRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'email' => 'sometimes|boolean',
            'in_app' => 'sometimes|boolean',
            'sound' => 'sometimes|boolean',
            'categories' => 'sometimes|array',
            'categories.bookings' => 'sometimes|boolean',
            'categories.dining' => 'sometimes|boolean',
            'categories.activities' => 'sometimes|boolean',
            'categories.inquiries' => 'sometimes|boolean',
            'categories.system' => 'sometimes|boolean',
        ];
    }
}
