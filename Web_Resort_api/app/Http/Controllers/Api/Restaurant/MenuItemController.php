<?php

namespace App\Http\Controllers\Api\Restaurant;

use App\Http\Controllers\Controller;
use App\Http\Requests\Restaurant\StoreMenuItemRequest;
use App\Http\Requests\Restaurant\UpdateMenuItemRequest;
use App\Http\Resources\MenuItemResource;
use App\Models\MenuItem;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use App\Support\CustomerRestaurantScope;
use App\Support\MediaDisk;

class MenuItemController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = MenuItem::query()->with('category');

        if ($this->isCustomerCatalog($request)) {
            [$branchId, $isStrict] = CustomerRestaurantScope::resolveBranchScope($request);

            CustomerRestaurantScope::constrainOrderableMenuItem($query, $branchId, $isStrict);
            $query->with(['category.branch:id,name']);
        }

        if ($request->filled('food_category_id')) {
            $query->where('food_category_id', (int) $request->input('food_category_id'));
        }

        if ($this->isCustomerCatalog($request) && $request->filled('per_page')) {
            $paginator = $query->orderBy('name')->paginate(min(50, max(1, (int) $request->input('per_page', 20))));

            return response()->json(MenuItemResource::collection($paginator)->response()->getData(true));
        }

        $items = $query->orderBy('name')->get();

        return response()->json(MenuItemResource::collection($items)->resolve());
    }

    public function show(Request $request, MenuItem $menuItem): JsonResponse
    {
        $menuItem->load('category');

        if ($this->isCustomerCatalog($request)) {
            $menuItem->loadCount([
                'reviews as approved_reviews_count' => fn ($q) => $q->where('status', 'approved'),
            ]);
            if ($menuItem->status === 'inactive' || ! $menuItem->is_available) {
                abort(404);
            }

            $category = $menuItem->category;
            if (! $category || $category->status !== 'active') {
                abort(404);
            }

            [$branchId, $isStrict] = CustomerRestaurantScope::resolveBranchScope($request);
            if ($branchId !== null) {
                $allowed = CustomerRestaurantScope::categoryBelongsToBranch(
                    $category->branch_id !== null ? (int) $category->branch_id : null,
                    $branchId,
                    $isStrict
                );
                if (! $allowed) {
                    abort(404);
                }
            }
        }

        return response()->json((new MenuItemResource($menuItem))->resolve());
    }

    public function store(StoreMenuItemRequest $request): JsonResponse
    {
        $item = MenuItem::create($this->payloadFromRequest($request, false));

        return response()->json((new MenuItemResource($item->load('category')))->resolve(), 201);
    }

    public function update(UpdateMenuItemRequest $request, MenuItem $menuItem): JsonResponse
    {
        $payload = $this->payloadFromRequest($request, true);

        if (array_key_exists('image', $payload) && $menuItem->image && $payload['image'] !== $menuItem->image) {
            $this->deleteStoredImage($menuItem->image);
        }

        $menuItem->update($payload);

        return response()->json((new MenuItemResource($menuItem->fresh()->load('category')))->resolve());
    }

    public function destroy(MenuItem $menuItem): JsonResponse
    {
        $this->deleteStoredImage($menuItem->image);
        $menuItem->delete();

        return response()->json(null, 204);
    }

    protected function payloadFromRequest(Request $request, bool $isUpdate): array
    {
        $validated = $request->validated();

        if ($request->hasFile('image')) {
            $validated['image'] = $request->file('image')->store('menu', MediaDisk::DISK);
        } elseif ($isUpdate && ! $request->exists('image')) {
            unset($validated['image']);
        }

        if (array_key_exists('is_available', $validated)) {
            $validated['is_available'] = filter_var(
                $validated['is_available'],
                FILTER_VALIDATE_BOOLEAN,
                FILTER_NULL_ON_FAILURE
            ) ?? (bool) $validated['is_available'];
        }

        return $validated;
    }

    protected function isCustomerCatalog(Request $request): bool
    {
        return $request->is('api/customer/*') || $request->is('customer/*');
    }

    protected function deleteStoredImage(?string $path): void
    {
        if (! $path || preg_match('#^https?://#i', $path)) {
            return;
        }

        MediaDisk::delete($path);
    }
}
