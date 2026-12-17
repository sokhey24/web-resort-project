<?php

namespace App\Services;

use App\Models\ActivityBooking;
use App\Models\Booking;
use App\Models\ContactInquiry;
use App\Models\MenuItemReview;
use App\Models\Review;
use App\Models\ServiceInquiry;
use App\Models\TableReservation;
use App\Models\User;
use Illuminate\Support\Collection;

class GuestMessageService
{
    public const CATEGORIES = ['all', 'reviews', 'requests'];

    public const KINDS = [
        'stay_review',
        'dish_review',
        'booking_request',
        'booking_cancel',
        'activity_request',
        'service_request',
        'contact_message',
        'table_note',
    ];

    private const REVIEW_KINDS = ['stay_review', 'dish_review'];

    /**
     * @return array{data: array<int, array<string, mixed>>, meta: array<string, int>, counts: array<string, int>}
     */
    public function paginateForUser(User $user, array $filters): array
    {
        $category = in_array($filters['category'] ?? 'all', self::CATEGORIES, true)
            ? ($filters['category'] ?? 'all')
            : 'all';
        $kind = isset($filters['kind']) && in_array($filters['kind'], self::KINDS, true)
            ? $filters['kind']
            : null;
        $page = max(1, (int) ($filters['page'] ?? 1));
        $perPage = min(50, max(1, (int) ($filters['per_page'] ?? 10)));

        /** @var Collection<int, array<string, mixed>> $items */
        $items = $this->collectForUser($user)
            ->sortByDesc(fn (array $row) => $row['created_at'] ?? '')
            ->values();

        $counts = [
            'all' => $items->count(),
            'reviews' => $items->whereIn('kind', self::REVIEW_KINDS)->count(),
            'requests' => $items->whereNotIn('kind', self::REVIEW_KINDS)->count(),
        ];

        if ($category !== 'all') {
            $items = $items->where('category', $category)->values();
        }

        if ($kind !== null) {
            $items = $items->where('kind', $kind)->values();
        }

        $total = $items->count();
        $lastPage = max(1, (int) ceil($total / $perPage));
        $page = min($page, $lastPage);

        $slice = $items->slice(($page - 1) * $perPage, $perPage)->values()->all();

        return [
            'data' => $slice,
            'meta' => [
                'current_page' => $page,
                'last_page' => $lastPage,
                'per_page' => $perPage,
                'total' => $total,
            ],
            'counts' => $counts,
        ];
    }

    /**
     * @return Collection<int, array<string, mixed>>
     */
    protected function collectForUser(User $user): Collection
    {
        return collect()
            ->merge($this->mapStayReviews($user))
            ->merge($this->mapDishReviews($user))
            ->merge($this->mapBookingRequests($user))
            ->merge($this->mapBookingCancellations($user))
            ->merge($this->mapActivityRequests($user))
            ->merge($this->mapServiceRequests($user))
            ->merge($this->mapContactMessages($user))
            ->merge($this->mapTableNotes($user));
    }

    /**
     * @return Collection<int, array<string, mixed>>
     */
    protected function mapStayReviews(User $user): Collection
    {
        return Review::query()
            ->where('user_id', $user->id)
            ->with(['room.roomType', 'resort', 'booking.rooms.roomType', 'booking.resort', 'booking.branch'])
            ->get()
            ->map(function (Review $review) {
                $room = $review->room ?: $review->booking?->rooms?->first();
                $resortName = $review->resort?->name ?? $review->booking?->resort?->name;
                $roomTypeName = $room?->roomType?->name;
                $roomLabel = $roomTypeName
                    ? ($room?->room_number ? "{$roomTypeName} · {$room->room_number}" : $roomTypeName)
                    : ($room?->room_number ?: null);

                $status = (string) $review->status;
                $canEdit = $status === 'pending';
                $canDelete = $status !== 'approved';

                $roomId = $review->room_id ?: $room?->id;

                return $this->baseDto(
                    kind: 'stay_review',
                    model: $review,
                    title: $review->title ?: 'Stay review',
                    body: (string) ($review->comment ?? ''),
                    rating: $review->rating !== null ? (int) round((float) $review->rating) : null,
                    contextLabel: $roomLabel ?: $resortName,
                    contextHref: $roomId ? "/room/{$roomId}" : '/account/bookings',
                    meta: array_filter([
                        'room_label' => $roomLabel,
                        'location_label' => $resortName,
                    ]),
                    canEdit: $canEdit,
                    canDelete: $canDelete,
                );
            });
    }

    /**
     * @return Collection<int, array<string, mixed>>
     */
    protected function mapDishReviews(User $user): Collection
    {
        return MenuItemReview::query()
            ->where('user_id', $user->id)
            ->with(['menuItem:id,name,name_km,food_category_id', 'menuItem.category.branch', 'branch:id,name'])
            ->get()
            ->map(function (MenuItemReview $review) {
                $menuItem = $review->menuItem;
                $menuItemName = $menuItem?->name;
                $branchName = $review->branch?->name ?? $menuItem?->category?->branch?->name;
                $status = (string) $review->status;

                return $this->baseDto(
                    kind: 'dish_review',
                    model: $review,
                    title: $review->title ?: 'Dish review',
                    body: (string) ($review->comment ?? ''),
                    rating: $review->rating !== null ? (int) $review->rating : null,
                    contextLabel: $menuItemName,
                    contextHref: $menuItem ? "/dining/menu/{$menuItem->id}" : null,
                    meta: array_filter([
                        'menu_item_id' => $menuItem?->id,
                        'menu_item_name' => $menuItemName,
                        'location_label' => $branchName,
                    ]),
                    canEdit: $status === 'pending',
                    canDelete: true,
                );
            });
    }

    /**
     * @return Collection<int, array<string, mixed>>
     */
    protected function mapBookingRequests(User $user): Collection
    {
        return Booking::query()
            ->select([
                'id',
                'user_id',
                'booking_code',
                'special_requests',
                'status',
                'created_at',
                'updated_at',
                'resort_id',
                'branch_id',
            ])
            ->where('user_id', $user->id)
            ->whereNotNull('special_requests')
            ->where('special_requests', '!=', '')
            ->with(['resort:id,name', 'branch:id,name'])
            ->get()
            ->map(function (Booking $booking) {
                $location = $booking->branch?->name ?: $booking->resort?->name;

                return $this->baseDto(
                    kind: 'booking_request',
                    model: $booking,
                    title: 'Special request',
                    body: (string) $booking->special_requests,
                    rating: null,
                    contextLabel: $booking->booking_code ?: $location,
                    contextHref: '/account/bookings',
                    meta: array_filter([
                        'location_label' => $location,
                        'booking_code' => $booking->booking_code,
                    ]),
                    canEdit: false,
                    canDelete: false,
                );
            });
    }

    /**
     * @return Collection<int, array<string, mixed>>
     */
    protected function mapBookingCancellations(User $user): Collection
    {
        return Booking::query()
            ->select([
                'id',
                'user_id',
                'booking_code',
                'cancellation_reason',
                'status',
                'created_at',
                'updated_at',
                'cancelled_at',
                'resort_id',
                'branch_id',
            ])
            ->where('user_id', $user->id)
            ->whereNotNull('cancellation_reason')
            ->where('cancellation_reason', '!=', '')
            ->with(['resort:id,name', 'branch:id,name'])
            ->get()
            ->map(function (Booking $booking) {
                $location = $booking->branch?->name ?: $booking->resort?->name;

                return $this->baseDto(
                    kind: 'booking_cancel',
                    model: $booking,
                    title: 'Cancellation reason',
                    body: (string) $booking->cancellation_reason,
                    rating: null,
                    contextLabel: $booking->booking_code ?: $location,
                    contextHref: '/account/bookings',
                    meta: array_filter([
                        'location_label' => $location,
                        'booking_code' => $booking->booking_code,
                    ]),
                    canEdit: false,
                    canDelete: false,
                );
            });
    }

    /**
     * @return Collection<int, array<string, mixed>>
     */
    protected function mapActivityRequests(User $user): Collection
    {
        return ActivityBooking::query()
            ->where('user_id', $user->id)
            ->whereNotNull('special_requests')
            ->where('special_requests', '!=', '')
            ->get()
            ->map(fn (ActivityBooking $row) => $this->baseDto(
                kind: 'activity_request',
                model: $row,
                title: 'Activity request',
                body: (string) $row->special_requests,
                rating: null,
                contextLabel: $row->activity_title,
                contextHref: '/account/bookings',
                meta: array_filter([
                    'activity_title' => $row->activity_title,
                ]),
                canEdit: false,
                canDelete: false,
            ));
    }

    /**
     * @return Collection<int, array<string, mixed>>
     */
    protected function mapServiceRequests(User $user): Collection
    {
        return ServiceInquiry::query()
            ->where('user_id', $user->id)
            ->whereNotNull('special_requests')
            ->where('special_requests', '!=', '')
            ->get()
            ->map(fn (ServiceInquiry $row) => $this->baseDto(
                kind: 'service_request',
                model: $row,
                title: 'Service inquiry',
                body: (string) $row->special_requests,
                rating: null,
                contextLabel: $row->service_title ?: $row->resort_name,
                contextHref: '/account/bookings',
                meta: array_filter([
                    'service_title' => $row->service_title,
                    'location_label' => $row->resort_name,
                ]),
                canEdit: false,
                canDelete: false,
            ));
    }

    /**
     * @return Collection<int, array<string, mixed>>
     */
    protected function mapContactMessages(User $user): Collection
    {
        return ContactInquiry::query()
            ->where('user_id', $user->id)
            ->with('branch:id,name')
            ->get()
            ->map(function (ContactInquiry $inquiry) {
                $subjectLabel = $this->contactSubjectLabel((string) $inquiry->subject);
                $location = $inquiry->resort_name ?: $inquiry->branch?->name;

                return $this->baseDto(
                    kind: 'contact_message',
                    model: $inquiry,
                    title: $subjectLabel,
                    body: (string) ($inquiry->message ?? ''),
                    rating: null,
                    contextLabel: $subjectLabel,
                    contextHref: null,
                    meta: array_filter([
                        'subject' => $inquiry->subject,
                        'location_label' => $location,
                    ]),
                    canEdit: false,
                    canDelete: false,
                );
            });
    }

    /**
     * @return Collection<int, array<string, mixed>>
     */
    protected function mapTableNotes(User $user): Collection
    {
        return TableReservation::query()
            ->where('user_id', $user->id)
            ->whereNotNull('note')
            ->where('note', '!=', '')
            ->with(['branch:id,name'])
            ->get()
            ->map(fn (TableReservation $row) => $this->baseDto(
                kind: 'table_note',
                model: $row,
                title: 'Table reservation note',
                body: (string) $row->note,
                rating: null,
                contextLabel: $row->branch?->name,
                contextHref: '/account/bookings',
                meta: array_filter([
                    'location_label' => $row->branch?->name,
                ]),
                canEdit: false,
                canDelete: false,
            ));
    }

    /**
     * @param  array<string, mixed>  $meta
     * @return array<string, mixed>
     */
    protected function baseDto(
        string $kind,
        object $model,
        string $title,
        string $body,
        ?int $rating,
        ?string $contextLabel,
        ?string $contextHref,
        array $meta,
        bool $canEdit,
        bool $canDelete,
    ): array {
        $category = in_array($kind, self::REVIEW_KINDS, true) ? 'reviews' : 'requests';
        $sourceId = (int) $model->id;

        return [
            'id' => "{$kind}:{$sourceId}",
            'source_id' => $sourceId,
            'kind' => $kind,
            'category' => $category,
            'title' => $title,
            'body' => $body,
            'rating' => $rating,
            'status' => $model->status ?? null,
            'created_at' => optional($model->created_at ?? null)?->toIso8601String(),
            'updated_at' => optional($model->updated_at ?? null)?->toIso8601String(),
            'context_label' => $contextLabel,
            'context_href' => $contextHref,
            'meta' => $meta,
            'permissions' => [
                'can_edit' => $canEdit,
                'can_delete' => $canDelete,
            ],
        ];
    }

    protected function contactSubjectLabel(string $subject): string
    {
        return match ($subject) {
            'wedding' => 'Wedding inquiry',
            'corporate' => 'Corporate inquiry',
            'press' => 'Press inquiry',
            'general' => 'General inquiry',
            default => ucfirst(str_replace('_', ' ', $subject ?: 'Contact')),
        };
    }
}