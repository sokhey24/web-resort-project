<?php

namespace App\Http\Requests\Booking;

use Illuminate\Foundation\Http\FormRequest;

class StoreBookingRequest extends FormRequest
{
    public function authorize(): bool
    {
        return (bool) $this->user();
    }

    public function rules(): array
    {
        return [
            'user_id' => 'nullable|exists:users,id',
            'resort_id' => 'required|exists:resorts,id',
            'coupon_id' => 'nullable|exists:coupons,id',
            'adults' => 'required|integer|min:1|max:20',
            'children' => 'nullable|integer|min:0|max:20',
            // "Today" is the resort's calendar day (Indochina Time), not the server's UTC day.
            'check_in' => 'required|date|after_or_equal:'.now(config('resort.timezone'))->toDateString(),
            'check_out' => 'required|date|after:check_in',
            'coupon_code' => 'nullable|string|max:50',
            'tax_amount' => 'nullable|numeric|min:0',
            'service_charge_amount' => 'nullable|numeric|min:0',
            'special_requests' => 'nullable|string',
            'room_ids' => 'required|array|min:1',
            'room_ids.*' => 'exists:rooms,id',
            'branch_id' => 'nullable|integer|exists:branches,id',
            'source' => 'nullable|in:walk_in,website,phone,email,corporate,ota,staff,desk',
            'payment_channel' => 'nullable|in:online,khqr,pay_at_resort,card',
        ];
    }
}
