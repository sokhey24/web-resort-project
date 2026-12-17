<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\Review;
use App\Models\Room;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ReviewService
{
    public const STATUSES = ['pending', 'approved', 'rejected'];

    public const REVIEWABLE_BOOKING_STATUSES = ['completed', 'checked_out'];

    public function paginate(array $filters, ?User $user = null): LengthAwarePaginator
    {
        $filters = $this->normalizeListFilters($filters, $user);
        $perPage = min(50, max(1, (int) ($filters['per_page'] ?? 10)));

        return $this->filteredQuery($filters, $user)
            ->with([
                'user',
                'room.roomType',
                'room.branch',
                'resort',
                'booking.rooms.roomType',
                'booking.rooms.branch',
            ])
            ->latest()
            ->paginate($perPage);
    }

    public function loadRelations(Review $review): Review
    {
        return $review->load([
            'user',
            'room.roomType',
            'room.branch',
            'resort',
            'booking.rooms.roomType',
            'booking.rooms.branch',
        ]);
    }

    protected function filteredQuery(array $filters, ?User $user = null)
    {
        $query = Review::query();
        $this->applyUserScope($query, $user);

        if (($filters['scope'] ?? '') === 'mine') {
            if (! $user) {
                $query->whereRaw('1 = 0');

                return $query;
            }
            $query->where('user_id', $user->id);
        }

        $search = trim((string) ($filters['search'] ?? ''));

        if ($search !== '') {
            $like = '%'.$search.'%';
            $query->where(function ($q) use ($like) {
                $q->where('title', 'like', $like)
                    ->orWhere('comment', 'like', $like)
                    ->orWhereHas('user', fn ($u) => $u->where('name', 'like', $like)->orWhere('email', 'like', $like))
                    ->orWhereHas('room', fn ($r) => $r->where('room_number', 'like', $like))
                    ->orWhereHas('booking', fn ($b) => $b->where('booking_code', 'like', $like))
                    ->orWhereHas('booking.rooms', fn ($r) => $r->where('room_number', 'like', $like));
            });
        }

        if (! empty($filters['status'])) {
            $query->where('status', $filters['status']);
        }

        if (isset($filters['rating']) && $filters['rating'] !== '' && $filters['rating'] !== null) {
            $query->where('rating', $filters['rating']);
        }

        if (! empty($filters['resort_id'])) {
            $query->where('resort_id', $filters['resort_id']);
        }

        if (! empty($filters['branch_id'])) {
            $branchId = $filters['branch_id'];
            $query->where(function ($q) use ($branchId) {
                $q->whereHas('room', fn ($r) => $r->where('branch_id', $branchId))
                    ->orWhereHas('booking.rooms', fn ($r) => $r->where('branch_id', $branchId));
            });
        }

        if (! empty($filters['room_id'])) {
            $roomId = (int) $filters['room_id'];
            $query->where(function ($q) use ($roomId) {
                $q->where('room_id', $roomId)
                    ->orWhereHas('booking.rooms', fn ($r) => $r->where('rooms.id', $roomId));
            });
        }

        if (! empty($filters['room_type_id'])) {
            $roomTypeId = (int) $filters['room_type_id'];
            $query->whereHas('room', fn ($r) => $r->where('room_type_id', $roomTypeId));
        }

        if (! empty($filters['date_from'])) {
            $query->whereDate('created_at', '>=', $filters['date_from']);
        }

        if (! empty($filters['date_to'])) {
            $query->whereDate('created_at', '<=', $filters['date_to']);
        }

        return $query;
    }

    /**
     * Public and website-customer list access is approved-only.
     */
    public function normalizeListFilters(array $filters, ?User $user = null): array
    {
        if (($filters['scope'] ?? '') === 'mine' && $user?->isGuestAccount()) {
            return $filters;
        }

        if ($this->isPublicReviewConsumer($user)) {
            $filters['status'] = 'approved';
        }

        return $filters;
    }

    public function isPublicReviewConsumer(?User $user): bool
    {
        if (! $user) {
            return true;
        }

        if ($user->roles()->where('name', 'admin')->exists()) {
            return false;
        }

        $assigned = $user->resorts()->pluck('resorts.id');
        if ($assigned->isNotEmpty()) {
            return false;
        }

        return true;
    }

    public function createCustomerReview(User $user, array $data): Review
    {
        return DB::transaction(function () use ($user, $data) {
            User::query()->whereKey($user->id)->lockForUpdate()->first();

            $room = Room::query()->findOrFail($data['room_id']);
            $bookingId = array_key_exists('booking_id', $data) && $data['booking_id'] !== null
                ? (int) $data['booking_id']
                : null;
            $booking = $this->resolveEligibleBookingForRoom($user, $room, $bookingId);

            $title = array_key_exists('title', $data) && $data['title'] !== null
                ? trim(strip_tags((string) $data['title']))
                : null;
            if ($title === '') {
                $title = null;
            }

            $comment = trim(strip_tags((string) ($data['comment'] ?? '')));
            if ($comment === '') {
                throw ValidationException::withMessages([
                    'comment' => ['The comment field is required.'],
                ]);
            }

            try {
                return Review::create([
                    'user_id' => $user->id,
                    'booking_id' => $booking->id,
                    'room_id' => $room->id,
                    'resort_id' => $room->resort_id,
                    'rating' => (int) $data['rating'],
                    'title' => $title,
                    'comment' => $comment,
                    'status' => app(ReviewModerationConfig::class)->initialRoomReviewStatus(),
                ]);
            } catch (UniqueConstraintViolationException) {
                throw ValidationException::withMessages([
                    'room_id' => ['You have already reviewed this room for this stay.'],
                ]);
            }
        });
    }

    public function resolveEligibleBookingForRoom(User $user, Room $room, ?int $bookingId = null): Booking
    {
        if ($bookingId !== null) {
            $booking = Booking::query()
                ->whereKey($bookingId)
                ->where('user_id', $user->id)
                ->whereIn('status', self::REVIEWABLE_BOOKING_STATUSES)
                ->whereHas('rooms', fn ($q) => $q->where('rooms.id', $room->id))
                ->first();

            if (! $booking) {
                throw ValidationException::withMessages([
                    'booking_id' => ['This stay is not eligible for a room review.'],
                ]);
            }

            if ($this->customerStayRoomReviewExists($user, $booking, $room)) {
                throw ValidationException::withMessages([
                    'room_id' => ['You have already reviewed this room for this stay.'],
                ]);
            }

            return $booking;
        }

        $reviewedBookingIds = Review::query()
            ->where('user_id', $user->id)
            ->where('room_id', $room->id)
            ->whereNotNull('booking_id')
            ->pluck('booking_id')
            ->map(fn ($id) => (int) $id)
            ->all();

        $bookingQuery = Booking::query()
            ->where('user_id', $user->id)
            ->whereIn('status', self::REVIEWABLE_BOOKING_STATUSES)
            ->whereHas('rooms', fn ($q) => $q->where('rooms.id', $room->id));

        if ($reviewedBookingIds !== []) {
            $bookingQuery->whereNotIn('id', $reviewedBookingIds);
        }

        $booking = $bookingQuery->latest('check_out')->first();

        if ($booking && $this->customerStayRoomReviewExists($user, $booking, $room)) {
            throw ValidationException::withMessages([
                'room_id' => ['You have already reviewed this room for this stay.'],
            ]);
        }

        if (! $booking) {
            $hasEligibleStay = Booking::query()
                ->where('user_id', $user->id)
                ->whereIn('status', self::REVIEWABLE_BOOKING_STATUSES)
                ->whereHas('rooms', fn ($q) => $q->where('rooms.id', $room->id))
                ->exists();

            throw ValidationException::withMessages([
                'room_id' => [
                    $hasEligibleStay
                        ? 'You have already reviewed this room for this stay.'
                        : 'You can only review a room from a completed stay that belongs to you.',
                ],
            ]);
        }

        return $booking;
    }

    protected function customerStayRoomReviewExists(User $user, Booking $booking, Room $room): bool
    {
        return Review::query()
            ->where('user_id', $user->id)
            ->where('booking_id', $booking->id)
            ->where('room_id', $room->id)
            ->exists();
    }

    /**
     * @return array{
     *     can_review: bool,
     *     rooms: list<array{
     *         room_id: int,
     *         room_number: string|null,
     *         room_type_name: string|null,
     *         branch_id: int|null,
     *         room_type_id: int|null,
     *         already_reviewed: bool
     *     }>
     * }
     */
    public function bookingReviewEligibility(Booking $booking, User $user): array
    {
        if ((int) $booking->user_id !== (int) $user->id) {
            return ['can_review' => false, 'rooms' => []];
        }

        if (! in_array($booking->status, self::REVIEWABLE_BOOKING_STATUSES, true)) {
            return ['can_review' => false, 'rooms' => []];
        }

        if ($booking->relationLoaded('rooms')) {
            $booking->loadMissing([
                'rooms.roomType',
                'rooms.branch' => fn ($q) => $q->withoutGlobalScopes(),
            ]);
            $rooms = $booking->rooms;
        } else {
            $rooms = $booking->rooms()->with([
                'roomType',
                'branch' => fn ($q) => $q->withoutGlobalScopes(),
            ])->get();
        }
        $reviewedRoomIds = Review::query()
            ->where('user_id', $user->id)
            ->where('booking_id', $booking->id)
            ->pluck('room_id')
            ->map(fn ($id) => (int) $id)
            ->all();

        $eligibleRooms = [];
        foreach ($rooms as $room) {
            $roomId = (int) $room->id;
            $already = in_array($roomId, $reviewedRoomIds, true);
            $eligibleRooms[] = [
                'room_id' => $roomId,
                'room_number' => $room->room_number,
                'room_type_name' => $room->roomType?->name,
                'branch_id' => $room->branch_id ? (int) $room->branch_id : null,
                'room_type_id' => $room->room_type_id ? (int) $room->room_type_id : null,
                'already_reviewed' => $already,
            ];
        }

        $canReview = collect($eligibleRooms)->contains(fn ($row) => ! $row['already_reviewed']);

        return [
            'can_review' => $canReview,
            'rooms' => $eligibleRooms,
        ];
    }

    public function assertCustomerOwnsReview(Review $review, User $user): void
    {
        if ((int) $review->user_id !== (int) $user->id) {
            abort(403, 'You cannot access this review.');
        }
    }

    /**
     * @return array{average_rating: float, total_reviews: int, distribution: array<int, int>}
     */
    public function approvedPublicSummary(?User $user, array $filters = []): array
    {
        $summaryFilters = $filters;
        unset($summaryFilters['page'], $summaryFilters['per_page'], $summaryFilters['scope']);
        $summaryFilters['status'] = 'approved';

        $query = $this->filteredQuery(
            $this->normalizeListFilters($summaryFilters, $user),
            $user
        );

        $distribution = [];
        foreach ([5, 4, 3, 2, 1] as $stars) {
            $distribution[$stars] = (int) (clone $query)->where('rating', $stars)->count();
        }

        return [
            'average_rating' => round((float) ($query->avg('rating') ?? 0), 2),
            'total_reviews' => (int) $query->count(),
            'distribution' => $distribution,
        ];
    }

    public function updateCustomerReview(Review $review, User $user, array $data): Review
    {
        $this->assertCustomerOwnsReview($review, $user);

        if ($review->status !== 'pending') {
            throw ValidationException::withMessages([
                'status' => ['Only pending reviews can be edited.'],
            ]);
        }

        $payload = [];
        if (array_key_exists('rating', $data)) {
            $payload['rating'] = (int) $data['rating'];
        }
        if (array_key_exists('title', $data)) {
            $title = $data['title'] !== null ? trim(strip_tags((string) $data['title'])) : null;
            $payload['title'] = $title === '' ? null : $title;
        }
        if (array_key_exists('comment', $data)) {
            $comment = trim(strip_tags((string) $data['comment']));
            if ($comment === '') {
                throw ValidationException::withMessages([
                    'comment' => ['The comment field is required.'],
                ]);
            }
            $payload['comment'] = $comment;
        }

        $review->update($payload);

        return $review->fresh();
    }

    public function deleteCustomerReview(Review $review, User $user): void
    {
        $this->assertCustomerOwnsReview($review, $user);

        // Unlike dish reviews, approved room reviews stay guest-locked so published feedback cannot be removed silently.
        if ($review->status === 'approved') {
            throw ValidationException::withMessages([
                'status' => ['Published reviews cannot be deleted. Contact the resort if you need changes.'],
            ]);
        }

        $review->delete();
    }

    public function assertAccessible(Review $review, ?User $user): void
    {
        if (! $user) {
            abort(403, 'You cannot access this review.');
        }

        if ($user->isGuestAccount()) {
            if ((int) $review->user_id !== (int) $user->id) {
                abort(403, 'You cannot access this review.');
            }

            return;
        }

        if ($user->roles()->where('name', 'admin')->exists()) {
            return;
        }

        $assigned = $user->resorts()->pluck('resorts.id');
        if ($assigned->isEmpty()) {
            if ($user->canViewAllResortData()) {
                return;
            }

            abort(403, 'You cannot access reviews for this resort.');
        }

        if (! $assigned->contains((int) $review->resort_id)) {
            abort(403, 'You cannot access reviews for this resort.');
        }
    }

    protected function applyUserScope($query, ?User $user): void
    {
        if (! $user || $user->roles()->where('name', 'admin')->exists()) {
            return;
        }

        $assigned = $user->resorts()->pluck('resorts.id');
        if ($assigned->isNotEmpty()) {
            $query->whereIn('resort_id', $assigned);
        }
    }
}
