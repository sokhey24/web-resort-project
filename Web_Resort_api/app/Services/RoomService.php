<?php

namespace App\Services;

use App\Models\Branch;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

class RoomService
{
    public const STATUSES = ['available', 'occupied', 'maintenance', 'reserved'];
    public const ACTIVE_BOOKING_STATUSES = ['confirmed', 'checked_in'];

    public function paginate(array $filters, ?User $user = null): LengthAwarePaginator
    {
        $query = $this->filteredQuery($filters, $user)
            ->with(['roomType', 'branch', 'images', 'resort.facilities']);

        $this->applyCatalogueSort($query, $filters);

        $perPage = min(200, max(1, (int) ($filters['per_page'] ?? 10)));
        return $query->paginate($perPage);
    }

    public function stats(array $filters, ?User $user = null): array
    {
        $withoutStatus = $filters;
        unset($withoutStatus['status']);
        $counts = $this->filteredQuery($withoutStatus, $user)
            ->selectRaw('rooms.status, COUNT(*) as total')
            ->groupBy('rooms.status')
            ->pluck('total', 'status');

        $result = [];
        foreach (self::STATUSES as $status) {
            $result[$status] = (int) ($counts[$status] ?? 0);
        }
        $result['total'] = array_sum($result);
        return $result;
    }

    public function assertWritable(array $data, ?Room $room = null): void
    {
        $resortId = $data['resort_id'] ?? $room?->resort_id;
        $branchId = array_key_exists('branch_id', $data) ? $data['branch_id'] : $room?->branch_id;

        if ($branchId && $resortId) {
            $belongs = Branch::query()
                ->where('id', $branchId)
                ->where('resort_id', $resortId)
                ->exists();
            if (! $belongs) {
                throw ValidationException::withMessages([
                    'branch_id' => ['The selected branch does not belong to this resort.'],
                ]);
            }
        }

        // Re-check only when the assignment is being written, so unrelated edits
        // (status, notes) on a legacy row are never blocked.
        if ($room === null || array_key_exists('room_type_id', $data) || array_key_exists('branch_id', $data)) {
            $this->assertRoomTypeMatchesBranch(
                $data['room_type_id'] ?? $room?->room_type_id,
                $branchId,
                $resortId
            );
        }

        if (isset($data['status'])) {
            $this->assertStatusChange($room, $data['status']);
        }
    }

    /**
     * A room may only use a room type owned by its own branch (or a resort-wide type
     * with no branch). Types owned by another branch are rejected with a 422.
     */
    public function assertRoomTypeMatchesBranch($roomTypeId, $branchId, $resortId = null): void
    {
        if (! $roomTypeId || ! $branchId) {
            return;
        }

        $type = RoomType::query()->find($roomTypeId, ['id', 'resort_id', 'branch_id']);
        if (! $type) {
            return;
        }

        $branchMismatch = $type->branch_id !== null && (int) $type->branch_id !== (int) $branchId;
        $resortMismatch = $resortId && (int) $type->resort_id !== (int) $resortId;

        if ($branchMismatch || $resortMismatch) {
            throw ValidationException::withMessages([
                'room_type_id' => ['The selected room type does not belong to the authorized branch.'],
            ]);
        }
    }

    public function assertStatusChange(?Room $room, string $status): void
    {
        if (! in_array($status, self::STATUSES, true)) {
            throw ValidationException::withMessages(['status' => ['Invalid room status.']]);
        }
        if ($room && $status === 'available' && $this->hasBlockingBooking($room)) {
            throw ValidationException::withMessages([
                'status' => ['This room cannot be set to available while it has a confirmed or checked-in booking.'],
            ]);
        }
    }

    public function hasBlockingBooking(Room $room): bool
    {
        return $room->bookings()
            ->whereIn('bookings.status', self::ACTIVE_BOOKING_STATUSES)
            ->exists();
    }

    protected function filteredQuery(array $filters, ?User $user = null)
    {
        $query = Room::query();
        $search = trim((string) ($filters['search'] ?? ''));
        if ($search !== '') {
            $like = '%'.$search.'%';
            $query->where(function ($q) use ($like) {
                $q->where('rooms.room_number', 'like', $like)
                    ->orWhere('rooms.notes', 'like', $like)
                    ->orWhere('rooms.view', 'like', $like)
                    ->orWhereHas('roomType', fn ($t) => $t->where('name', 'like', $like))
                    ->orWhereHas('branch', fn ($b) => $b->where('name', 'like', $like))
                    ->orWhereHas('resort', fn ($r) => $r->where('name', 'like', $like));
            });
        }
        if (! empty($filters['status'])) {
            $query->where('rooms.status', $filters['status']);
        }
        if (! empty($filters['room_type_id'])) {
            $query->where('rooms.room_type_id', $filters['room_type_id']);
        }
        if (! empty($filters['floor'])) {
            $query->where('rooms.floor', $filters['floor']);
        }
        if ($user && str_contains((string) request()->path(), 'admin/')) {
            app(ResortAccessService::class)->applyResortColumnScope(
                $query,
                $user,
                'resort_id',
                $filters['resort_id'] ?? null
            );
            app(BranchAccessService::class)->applyBranchColumnScope(
                $query,
                $user,
                'branch_id',
                $filters['branch_id'] ?? null
            );
        } elseif (! empty($filters['resort_id'])) {
            $query->where('rooms.resort_id', $filters['resort_id']);
        }
        if (! empty($filters['active_resorts_only'])) {
            $query->whereHas('resort', fn ($r) => $r->where('status', 'active'));
            $query->whereHas('roomType', fn ($t) => $t->where('status', 'active'));
        }
        if (! empty($filters['branch_id'])) {
            $query->where('rooms.branch_id', $filters['branch_id']);
        }
        if (! empty($filters['bed_type'])) {
            $bed = trim((string) $filters['bed_type']);
            if ($bed !== '') {
                $query->whereHas('roomType', fn ($t) => $t->where('bed_type', $bed));
            }
        }

        if (! empty($filters['capacity'])) {
            $minCap = (int) $filters['capacity'];
            if ($minCap > 0) {
                $query->whereHas(
                    'roomType',
                    fn ($t) => $t->where('max_occupancy', '>=', $minCap)
                );
            }
        }

        if (! empty($filters['max_price']) || ! empty($filters['min_price'])) {
            $this->applyNightlyPriceBounds($query, $filters);
        }

        if (! empty($filters['check_in']) && ! empty($filters['check_out'])) {
            $checkIn = \Carbon\Carbon::parse($filters['check_in'])->startOfDay();
            $checkOut = \Carbon\Carbon::parse($filters['check_out'])->startOfDay();
            $busyIds = app(\App\Services\BookingService::class)->busyRoomIds(
                $checkIn,
                $checkOut,
                isset($filters['exclude_booking_id']) ? (int) $filters['exclude_booking_id'] : null
            );
            $query->where('rooms.status', '!=', 'maintenance');
            $hideBusy =
                empty($filters['include_booked'])
                || ! empty($filters['stay_available_only']);
            if ($hideBusy && $busyIds !== []) {
                $query->whereNotIn('rooms.id', $busyIds);
            }
            if (! empty($filters['stay_available_only'])) {
                $query->whereNotIn('rooms.status', ['maintenance', 'reserved']);
            }
        }
        return $query;
    }

    protected function applyNightlyPriceBounds($query, array $filters): void
    {
        $nightExpr = '(
            SELECT
                COALESCE(rooms.price_per_night, room_types.base_price, 0)
                * (1 - COALESCE(rooms.discount_percent, room_types.discount_percent, 0) / 100)
            FROM room_types
            WHERE room_types.id = rooms.room_type_id
            LIMIT 1
        )';

        if (! empty($filters['max_price'])) {
            $max = (float) $filters['max_price'];
            $query->whereRaw("{$nightExpr} <= ?", [$max]);
        }
        if (! empty($filters['min_price'])) {
            $min = (float) $filters['min_price'];
            $query->whereRaw("{$nightExpr} >= ?", [$min]);
        }
    }

    protected function applyCatalogueSort($query, array $filters): void
    {
        $sortBy = $filters['sort_by'] ?? null;
        $order = strtolower((string) ($filters['sort_order'] ?? 'asc')) === 'desc' ? 'desc' : 'asc';

        if ($sortBy === 'price') {
            $query
                ->select('rooms.*')
                ->leftJoin('room_types as sort_rt', 'rooms.room_type_id', '=', 'sort_rt.id')
                ->orderByRaw('COALESCE(rooms.price_per_night, sort_rt.base_price, 0) '.$order);

            return;
        }

        if ($sortBy === 'type') {
            $query
                ->select('rooms.*')
                ->leftJoin('room_types as sort_rt', 'rooms.room_type_id', '=', 'sort_rt.id')
                ->orderBy('sort_rt.name', $order);

            return;
        }

        if ($sortBy === 'rating') {
            $query
                ->select('rooms.*')
                ->leftJoin('resorts as sort_resort', 'rooms.resort_id', '=', 'sort_resort.id')
                ->orderByRaw('COALESCE(sort_resort.rating, 0) '.$order);

            return;
        }

        $query->latest('rooms.id');
    }

    /**
     * @param  \Illuminate\Support\Collection<int, Room>|LengthAwarePaginator  $rooms
     */
    /**
     * Shared stay-date availability (catalogue, admin picker, quote, booking create).
     * Operational occupied does not block unless a booking overlaps the requested dates.
     */
    public function isStayAvailable(Room $room, Carbon $checkIn, Carbon $checkOut, ?int $ignoreBookingId = null): bool
    {
        if (in_array($room->status, ['maintenance', 'reserved'], true)) {
            return false;
        }

        $busy = app(BookingService::class)->busyRoomIds($checkIn, $checkOut, $ignoreBookingId);

        return ! in_array((int) $room->id, $busy, true);
    }

    public function attachStayAvailability(Collection $rooms, Carbon $checkIn, Carbon $checkOut, ?int $ignoreBookingId = null): Collection
    {
        return $rooms->each(function (Room $room) use ($checkIn, $checkOut, $ignoreBookingId) {
            $room->setAttribute(
                'stay_available',
                $this->isStayAvailable($room, $checkIn, $checkOut, $ignoreBookingId)
            );
        });
    }
}
