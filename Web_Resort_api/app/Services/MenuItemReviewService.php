<?php

namespace App\Services;

use App\Models\FoodOrder;
use App\Models\MenuItem;
use App\Models\MenuItemReview;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class MenuItemReviewService
{
    public const STATUSES = MenuItemReview::STATUSES;

    public function publicPaginate(MenuItem $menuItem, array $filters): LengthAwarePaginator
    {
        $perPage = min(50, max(1, (int) ($filters['per_page'] ?? 10)));

        return MenuItemReview::query()
            ->where('menu_item_id', $menuItem->id)
            ->where('status', 'approved')
            ->with(['user:id,name,profile_image'])
            ->latest()
            ->paginate($perPage);
    }

    /**
     * @return array{average_rating: float, total_reviews: int, distribution: array<int, int>}
     */
    public function summaryForMenuItem(MenuItem $menuItem): array
    {
        $base = MenuItemReview::query()
            ->where('menu_item_id', $menuItem->id)
            ->where('status', 'approved');

        $distribution = [];
        foreach ([5, 4, 3, 2, 1] as $stars) {
            $distribution[$stars] = (int) (clone $base)->where('rating', $stars)->count();
        }

        $total = (int) (clone $base)->count();

        return [
            'average_rating' => round((float) ((clone $base)->avg('rating') ?? 0), 2),
            'total_reviews' => $total,
            'distribution' => $distribution,
        ];
    }

    /**
     * @return array{
     *     can_review: bool,
     *     already_reviewed: bool,
     *     has_verified_order: bool,
     *     next_food_order_id: ?int,
     *     existing_reviews: Collection<int, MenuItemReview>,
     *     existing_review: ?MenuItemReview
     * }
     */
    public function eligibilityForUser(MenuItem $menuItem, ?User $user): array
    {
        if (! $user) {
            return [
                'can_review' => false,
                'already_reviewed' => false,
                'has_verified_order' => false,
                'next_food_order_id' => null,
                'existing_reviews' => collect(),
                'existing_review' => null,
            ];
        }

        /** @var Collection<int, MenuItemReview> $existingReviews */
        $existingReviews = MenuItemReview::query()
            ->where('user_id', $user->id)
            ->where('menu_item_id', $menuItem->id)
            ->with(['user:id,name,profile_image'])
            ->latest()
            ->get();

        $nextOrder = $this->findNextUnreviewedPaidOrder($user, $menuItem);
        $hasPaidOrder = $nextOrder !== null || $this->userHasPaidOrderForMenuItem($user, $menuItem);

        $alreadyReviewedNextOrder = $nextOrder !== null && $existingReviews->contains(
            fn (MenuItemReview $r) => (int) $r->food_order_id === (int) $nextOrder->id
        );

        if ($this->requireVerifiedOrderForFirstReview()) {
            $canReview = $nextOrder !== null && ! $alreadyReviewedNextOrder;
        } elseif ($existingReviews->isEmpty()) {
            $canReview = true;
        } else {
            $canReview = $nextOrder !== null && ! $alreadyReviewedNextOrder;
        }

        return [
            'can_review' => $canReview,
            'already_reviewed' => $existingReviews->isNotEmpty(),
            'has_verified_order' => $hasPaidOrder,
            'next_food_order_id' => $nextOrder?->id,
            'existing_reviews' => $existingReviews,
            'existing_review' => $existingReviews->first(),
        ];
    }

    public function createCustomerReview(User $user, MenuItem $menuItem, array $data): MenuItemReview
    {
        return DB::transaction(function () use ($user, $menuItem, $data) {
            User::query()->whereKey($user->id)->lockForUpdate()->first();

            $eligibility = $this->eligibilityForUser($menuItem, $user);
            if (! $eligibility['can_review']) {
                throw ValidationException::withMessages([
                    'menu_item_id' => ['You cannot submit another review for this dish right now.'],
                ]);
            }

            /** @var Collection<int, MenuItemReview> $existingReviews */
            $existingReviews = $eligibility['existing_reviews'];
            $foodOrder = $this->findNextUnreviewedPaidOrder($user, $menuItem);

            if ($existingReviews->isNotEmpty() && $foodOrder === null) {
                throw ValidationException::withMessages([
                    'menu_item_id' => ['Purchase this dish on a new paid order to leave another review.'],
                ]);
            }

            if ($this->requireVerifiedOrderForFirstReview() && $foodOrder === null) {
                throw ValidationException::withMessages([
                    'menu_item_id' => ['A paid order including this dish is required to submit a review.'],
                ]);
            }

            $hasPendingUnverified = $existingReviews->contains(
                fn (MenuItemReview $r) => $r->status === 'pending' && $r->food_order_id === null
            );
            if ($foodOrder === null && $hasPendingUnverified) {
                throw ValidationException::withMessages([
                    'menu_item_id' => ['You already have a pending review for this dish.'],
                ]);
            }

            if ($foodOrder !== null) {
                $duplicateForOrder = MenuItemReview::query()
                    ->where('user_id', $user->id)
                    ->where('menu_item_id', $menuItem->id)
                    ->where('food_order_id', $foodOrder->id)
                    ->exists();
                if ($duplicateForOrder) {
                    throw ValidationException::withMessages([
                        'menu_item_id' => ['You have already reviewed this dish for that order.'],
                    ]);
                }
            }

            $title = array_key_exists('title', $data) && $data['title'] !== null
                ? trim(strip_tags((string) $data['title']))
                : null;
            if ($title === '') {
                $title = null;
            }

            $comment = trim(strip_tags((string) ($data['comment'] ?? '')));

            $menuItem->loadMissing('category');

            $status = app(ReviewModerationConfig::class)->initialDishReviewStatus();

            $review = MenuItemReview::create([
                'menu_item_id' => $menuItem->id,
                'user_id' => $user->id,
                'food_order_id' => $foodOrder?->id,
                'branch_id' => $menuItem->category?->branch_id,
                'rating' => (int) $data['rating'],
                'title' => $title,
                'comment' => $comment,
                'status' => $status,
                'moderated_at' => null,
                'moderated_by' => null,
                'verified_diner' => $foodOrder !== null,
            ]);

            if ($status === 'approved') {
                $this->syncMenuItemRating($menuItem->id);
            }

            return $review;
        });
    }

    public function reviewsForUserAndMenuItem(User $user, MenuItem $menuItem): Collection
    {
        return MenuItemReview::query()
            ->where('user_id', $user->id)
            ->where('menu_item_id', $menuItem->id)
            ->with(['user:id,name,profile_image'])
            ->latest()
            ->get();
    }

    public function paginateAllForUser(User $user, array $filters): LengthAwarePaginator
    {
        $perPage = min(50, max(1, (int) ($filters['per_page'] ?? 10)));

        return MenuItemReview::query()
            ->where('user_id', $user->id)
            ->with([
                'menuItem:id,name,name_km,image,food_category_id',
                'menuItem.category.branch',
                'branch:id,name',
                'foodOrder:id,order_code',
            ])
            ->latest()
            ->paginate($perPage);
    }

    public function findNextUnreviewedPaidOrder(User $user, MenuItem $menuItem): ?FoodOrder
    {
        $reviewedOrderIds = MenuItemReview::query()
            ->where('user_id', $user->id)
            ->where('menu_item_id', $menuItem->id)
            ->whereNotNull('food_order_id')
            ->pluck('food_order_id')
            ->map(fn ($id) => (int) $id)
            ->all();

        $query = $this->paidOrdersWithMenuItemQuery($user, $menuItem);

        if ($reviewedOrderIds !== []) {
            $query->whereNotIn('id', $reviewedOrderIds);
        }

        return $query->latest()->first();
    }

    public function updateCustomerReview(MenuItemReview $review, User $user, array $data): MenuItemReview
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
            $payload['comment'] = trim(strip_tags((string) $data['comment']));
        }

        $review->update($payload);

        return $review->fresh();
    }

    public function deleteCustomerReview(MenuItemReview $review, User $user): void
    {
        $this->assertCustomerOwnsReview($review, $user);

        $wasApproved = $review->status === 'approved';
        $menuItemId = (int) $review->menu_item_id;

        $review->delete();

        if ($wasApproved) {
            $this->syncMenuItemRating($menuItemId);
        }
    }

    public function adminPaginate(array $filters, ?User $user = null): LengthAwarePaginator
    {
        $perPage = min(50, max(1, (int) ($filters['per_page'] ?? 10)));

        return $this->adminFilteredQuery($filters, $user)
            ->with([
                'user:id,name,email,profile_image',
                'menuItem:id,name,name_km,image,food_category_id',
                'branch:id,name',
                'foodOrder:id,order_code',
            ])
            ->latest()
            ->paginate($perPage);
    }

    public function moderate(MenuItemReview $review, User $staff, array $data): MenuItemReview
    {
        $updates = [
            'moderated_by' => $staff->id,
            'moderated_at' => now(),
        ];

        if (isset($data['status'])) {
            $updates['status'] = $data['status'];
        }
        if (array_key_exists('title', $data)) {
            $updates['title'] = $data['title'];
        }
        if (array_key_exists('comment', $data)) {
            $updates['comment'] = $data['comment'];
        }
        if (isset($data['rating'])) {
            $updates['rating'] = (int) $data['rating'];
        }

        $review->update($updates);
        $this->syncMenuItemRating((int) $review->menu_item_id);

        return $review->fresh();
    }

    public function syncMenuItemRating(int $menuItemId): void
    {
        $menuItem = MenuItem::query()->find($menuItemId);
        if (! $menuItem) {
            return;
        }

        $approved = MenuItemReview::query()
            ->where('menu_item_id', $menuItemId)
            ->where('status', 'approved');

        $count = (int) (clone $approved)->count();
        $avg = $count > 0 ? round((float) (clone $approved)->avg('rating'), 2) : null;

        $menuItem->update(['rating' => $avg]);
        MenuItem::flushPopularCache();
    }

    public function loadRelations(MenuItemReview $review): MenuItemReview
    {
        return $review->load([
            'user:id,name,email,profile_image',
            'menuItem:id,name,name_km,image,food_category_id',
            'menuItem.category.branch',
            'branch:id,name',
            'foodOrder:id,order_code',
            'moderator:id,name',
        ]);
    }

    public function assertCustomerOwnsReview(MenuItemReview $review, User $user): void
    {
        if ((int) $review->user_id !== (int) $user->id) {
            abort(403, 'You cannot access this review.');
        }
    }

    public function assertAccessible(MenuItemReview $review, ?User $user): void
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

        if ($user->canViewAllResortData()) {
            return;
        }

        $branchId = $review->branch_id;
        if ($branchId === null) {
            abort(403, 'You cannot access reviews for this branch.');
        }

        $assignedBranches = $user->branches()->pluck('branches.id');
        if ($assignedBranches->isNotEmpty()) {
            if (! $assignedBranches->contains((int) $branchId)) {
                abort(403, 'You cannot access reviews for this branch.');
            }

            return;
        }

        $assignedResorts = $user->resorts()->pluck('resorts.id');
        if ($assignedResorts->isNotEmpty()) {
            $review->loadMissing('branch');
            $resortId = (int) ($review->branch?->resort_id ?? 0);
            if (! $assignedResorts->contains($resortId)) {
                abort(403, 'You cannot access reviews for this resort.');
            }

            return;
        }

        abort(403, 'You cannot access this review.');
    }

    protected function requireVerifiedOrderForFirstReview(): bool
    {
        return (bool) config('restaurant.require_verified_order_for_first_review', false);
    }

    protected function paidOrdersWithMenuItemQuery(User $user, MenuItem $menuItem)
    {
        return FoodOrder::query()
            ->where('user_id', $user->id)
            ->whereNotIn('status', ['cancelled', 'refunded', 'void'])
            ->where(function ($q) {
                $q->whereIn('status', ['paid', 'completed', 'served'])
                    ->orWhereNotNull('paid_at');
            })
            ->whereHas('orderItems', fn ($q) => $q->where('menu_item_id', $menuItem->id));
    }

    protected function userHasPaidOrderForMenuItem(User $user, MenuItem $menuItem): bool
    {
        return $this->paidOrdersWithMenuItemQuery($user, $menuItem)->exists();
    }

    protected function findVerifiedFoodOrderForUser(User $user, MenuItem $menuItem): ?FoodOrder
    {
        return $this->paidOrdersWithMenuItemQuery($user, $menuItem)->latest()->first();
    }

    protected function adminFilteredQuery(array $filters, ?User $user = null)
    {
        $query = MenuItemReview::query();
        $this->applyUserScope($query, $user);

        $search = trim((string) ($filters['search'] ?? ''));
        if ($search !== '') {
            $like = '%'.$search.'%';
            $query->where(function ($q) use ($like) {
                $q->where('title', 'like', $like)
                    ->orWhere('comment', 'like', $like)
                    ->orWhereHas('user', fn ($u) => $u->where('name', 'like', $like)->orWhere('email', 'like', $like))
                    ->orWhereHas('menuItem', fn ($m) => $m->where('name', 'like', $like)->orWhere('name_km', 'like', $like))
                    ->orWhereHas('foodOrder', fn ($o) => $o->where('order_code', 'like', $like));
            });
        }

        if (! empty($filters['status'])) {
            $query->where('status', $filters['status']);
        }

        if (isset($filters['rating']) && $filters['rating'] !== '' && $filters['rating'] !== null) {
            $query->where('rating', (int) $filters['rating']);
        }

        if (! empty($filters['branch_id'])) {
            $query->where('branch_id', (int) $filters['branch_id']);
        }

        if (! empty($filters['menu_item_id'])) {
            $query->where('menu_item_id', (int) $filters['menu_item_id']);
        }

        if (array_key_exists('verified_diner', $filters) && $filters['verified_diner'] !== '' && $filters['verified_diner'] !== null) {
            $query->where('verified_diner', filter_var($filters['verified_diner'], FILTER_VALIDATE_BOOLEAN));
        }

        if (! empty($filters['date_from'])) {
            $query->whereDate('created_at', '>=', $filters['date_from']);
        }

        if (! empty($filters['date_to'])) {
            $query->whereDate('created_at', '<=', $filters['date_to']);
        }

        return $query;
    }

    protected function applyUserScope($query, ?User $user): void
    {
        if (! $user || $user->roles()->where('name', 'admin')->exists()) {
            return;
        }

        if ($user->canViewAllResortData()) {
            return;
        }

        $assignedBranches = $user->branches()->pluck('branches.id');
        if ($assignedBranches->isNotEmpty()) {
            $query->whereIn('branch_id', $assignedBranches);

            return;
        }

        $assignedResorts = $user->resorts()->pluck('resorts.id');
        if ($assignedResorts->isNotEmpty()) {
            $query->whereHas('branch', fn ($b) => $b->whereIn('resort_id', $assignedResorts));
        }
    }
}