<?php

namespace App\Http\Controllers\Api\Review;

use App\Http\Controllers\Controller;
use App\Http\Requests\Review\IndexMenuItemReviewRequest;
use App\Http\Requests\Review\StoreMenuItemReviewRequest;
use App\Http\Requests\Review\UpdateCustomerMenuItemReviewRequest;
use App\Http\Resources\MenuItemReviewResource;
use App\Models\MenuItem;
use App\Models\MenuItemReview;
use App\Services\MenuItemReviewService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class MenuItemReviewController extends Controller
{
    public function __construct(protected MenuItemReviewService $reviews) {}

    public function publicIndex(IndexMenuItemReviewRequest $request, MenuItem $menu_item): AnonymousResourceCollection
    {
        $paginator = $this->reviews->publicPaginate($menu_item, $request->validated());

        return MenuItemReviewResource::collection($paginator)->additional([
            'summary' => $this->reviews->summaryForMenuItem($menu_item),
        ]);
    }

    public function allMine(IndexMenuItemReviewRequest $request): AnonymousResourceCollection
    {
        $paginator = $this->reviews->paginateAllForUser($request->user(), $request->validated());

        return MenuItemReviewResource::collection(
            $paginator->through(fn (MenuItemReview $review) => $this->reviews->loadRelations($review))
        );
    }

    public function mine(Request $request, MenuItem $menu_item): AnonymousResourceCollection|JsonResponse
    {
        $reviews = $this->reviews->reviewsForUserAndMenuItem($request->user(), $menu_item);

        if ($reviews->isEmpty()) {
            return response()->json(['data' => []]);
        }

        return MenuItemReviewResource::collection(
            $reviews->map(fn (MenuItemReview $review) => $this->reviews->loadRelations($review))
        );
    }

    public function eligibility(Request $request, MenuItem $menu_item): JsonResponse
    {
        $result = $this->reviews->eligibilityForUser($menu_item, $request->user());
        $existing = $result['existing_review'];
        /** @var \Illuminate\Support\Collection<int, MenuItemReview> $existingReviews */
        $existingReviews = $result['existing_reviews'];

        return response()->json([
            'can_review' => $result['can_review'],
            'already_reviewed' => $result['already_reviewed'],
            'has_verified_order' => $result['has_verified_order'],
            'next_food_order_id' => $result['next_food_order_id'],
            'existing_review' => $existing
                ? new MenuItemReviewResource($this->reviews->loadRelations($existing))
                : null,
            'existing_reviews' => MenuItemReviewResource::collection(
                $existingReviews->map(fn (MenuItemReview $review) => $this->reviews->loadRelations($review))
            ),
        ]);
    }

    public function store(StoreMenuItemReviewRequest $request, MenuItem $menu_item): JsonResponse
    {
        $review = $this->reviews->createCustomerReview(
            $request->user(),
            $menu_item,
            $request->validated()
        );

        return (new MenuItemReviewResource($this->reviews->loadRelations($review)))
            ->response()
            ->setStatusCode(201);
    }

    public function updateCustomer(
        UpdateCustomerMenuItemReviewRequest $request,
        MenuItemReview $menu_item_review
    ): JsonResponse {
        $review = $this->reviews->updateCustomerReview(
            $menu_item_review,
            $request->user(),
            $request->validated()
        );

        return (new MenuItemReviewResource($this->reviews->loadRelations($review)))
            ->response()
            ->setStatusCode(200);
    }

    public function destroyCustomer(Request $request, MenuItemReview $menu_item_review): JsonResponse
    {
        $this->reviews->deleteCustomerReview($menu_item_review, $request->user());

        return response()->json(null, 204);
    }

    public function index(IndexMenuItemReviewRequest $request): AnonymousResourceCollection
    {
        return MenuItemReviewResource::collection(
            $this->reviews->adminPaginate($request->validated(), $request->user())
        );
    }

    public function show(MenuItemReview $menu_item_review): MenuItemReviewResource
    {
        $user = request()->user();
        $this->authorize('view', $menu_item_review);
        $this->reviews->assertAccessible($menu_item_review, $user);

        return new MenuItemReviewResource($this->reviews->loadRelations($menu_item_review));
    }

    public function update(Request $request, MenuItemReview $menu_item_review): MenuItemReviewResource
    {
        $user = $request->user();
        $this->authorize('update', $menu_item_review);
        $this->reviews->assertAccessible($menu_item_review, $user);

        $data = $request->validate([
            'status' => 'sometimes|in:pending,approved,rejected',
            'title' => 'sometimes|nullable|string|max:180',
            'comment' => 'sometimes|nullable|string|max:2000',
            'rating' => 'sometimes|integer|min:1|max:5',
        ]);

        $review = $this->reviews->moderate($menu_item_review, $user, $data);

        return new MenuItemReviewResource($this->reviews->loadRelations($review));
    }

    public function destroy(Request $request, MenuItemReview $menu_item_review): JsonResponse
    {
        $user = $request->user();
        $this->authorize('delete', $menu_item_review);
        $this->reviews->assertAccessible($menu_item_review, $user);

        $wasApproved = $menu_item_review->status === 'approved';
        $menuItemId = (int) $menu_item_review->menu_item_id;
        $menu_item_review->delete();

        if ($wasApproved) {
            $this->reviews->syncMenuItemRating($menuItemId);
        }

        return response()->json(null, 204);
    }
}