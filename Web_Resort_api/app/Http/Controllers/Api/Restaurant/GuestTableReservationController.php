<?php

namespace App\Http\Controllers\Api\Restaurant;

use App\Events\TableReservationRequested;
use App\Http\Controllers\Controller;
use App\Http\Requests\Restaurant\StoreGuestTableReservationRequest;
use App\Models\Branch;
use App\Models\RestaurantTable;
use App\Models\TableReservation;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\ValidationException;

class GuestTableReservationController extends Controller
{
    public function store(StoreGuestTableReservationRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $branch = Branch::query()
            ->where('id', $validated['branch_id'])
            ->where('status', 'active')
            ->first();

        if (! $branch) {
            throw ValidationException::withMessages([
                'branch_id' => ['The selected dining location is not available.'],
            ]);
        }

        $tableId = $validated['restaurant_table_id'] ?? null;
        if ($tableId) {
            $table = RestaurantTable::query()
                ->where('id', $tableId)
                ->where('branch_id', $branch->id)
                ->first();

            if (! $table) {
                throw ValidationException::withMessages([
                    'restaurant_table_id' => ['The selected table does not belong to this location.'],
                ]);
            }

            if ((int) $table->capacity < (int) $validated['guest_count']) {
                throw ValidationException::withMessages([
                    'guest_count' => ["This table seats up to {$table->capacity} guests."],
                ]);
            }
        } else {
            $maxCapacity = (int) RestaurantTable::query()
                ->where('branch_id', $branch->id)
                ->whereIn('status', ['available', 'reserved'])
                ->max('capacity');

            if ($maxCapacity > 0 && (int) $validated['guest_count'] > $maxCapacity) {
                throw ValidationException::withMessages([
                    'guest_count' => ["Our largest table at this location seats {$maxCapacity} guests. Please contact the resort for larger parties."],
                ]);
            }
        }

        $reservedAt = Carbon::parse(
            $validated['reservation_date'].' '.$validated['reservation_time']
        );

        $payload = [
            'user_id' => $request->user()?->id,
            'restaurant_table_id' => $tableId,
            'reserved_at' => $reservedAt,
            'guests' => $validated['guest_count'],
            'guest_name' => $validated['guest_name'],
            'guest_email' => $validated['guest_email'],
            'guest_phone' => $validated['guest_phone'],
            'note' => $validated['note'] ?? null,
            'status' => 'pending',
        ];

        if (Schema::hasColumn('table_reservations', 'branch_id')) {
            $payload['branch_id'] = $branch->id;
        }

        $reservation = TableReservation::create($payload);

        event(new TableReservationRequested($reservation->id));

        return response()->json([
            'success' => true,
            'message' => 'Table reservation request submitted successfully.',
            'data' => [
                'id' => $reservation->id,
                'branch_id' => $reservation->branch_id,
                'reserved_at' => $reservation->reserved_at?->toIso8601String(),
                'guest_count' => (int) $reservation->guests,
                'guest_name' => $reservation->guest_name,
                'guest_email' => $reservation->guest_email,
                'guest_phone' => $reservation->guest_phone,
                'note' => $reservation->note,
                'status' => $reservation->status,
            ],
        ], 201);
    }
}
