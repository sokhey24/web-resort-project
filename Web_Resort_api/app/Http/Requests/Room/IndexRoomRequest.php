<?php

namespace App\Http\Requests\Room;

use App\Services\RoomService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class IndexRoomRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'page'         => 'sometimes|integer|min:1',
            'per_page'     => 'sometimes|integer|min:1|max:200',
            'search'       => 'nullable|string|max:255',
            'status'       => ['nullable', Rule::in(RoomService::STATUSES)],
            'room_type_id' => 'nullable|integer|exists:room_types,id',
            'floor'        => 'nullable|string|max:50',
            'resort_id'    => 'nullable|integer|exists:resorts,id',
            'branch_id'    => 'nullable|integer|exists:branches,id',
            'check_in'     => 'nullable|date',
            'check_out'    => 'nullable|date|after:check_in',
            'exclude_booking_id' => 'nullable|integer|exists:bookings,id',
            // Guest catalogue: return booked units too (with stay_available) instead of hiding them.
            'include_booked' => 'sometimes|boolean',
            'stay_available_only' => 'sometimes|boolean',
            'min_price' => 'sometimes|numeric|min:0',
            'max_price' => 'sometimes|numeric|min:0',
            'capacity' => 'sometimes|integer|min:1',
            'bed_type' => 'nullable|string|max:100',
            'sort_by' => 'nullable|string|in:price,type,rating,recommended',
            'sort_order' => 'nullable|string|in:asc,desc',
        ];
    }
}
