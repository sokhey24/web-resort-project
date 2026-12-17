<?php

namespace App\Http\Controllers\Api\Customer;

use App\Http\Controllers\Controller;
use App\Models\FoodCategory;
use App\Models\MenuItem;
use App\Support\CustomerRestaurantScope;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

/**
 * Public, read-only restaurant data for the guest site.
 */
class CustomerRestaurantController extends Controller
{
    private const DEFAULT_LIMIT = 8;

    private const MAX_LIMIT = 24;

    private const CACHE_SECONDS = 300;

    /**
     * GET /api/customer/menu/popular
     *
     * Live, orderable dishes ranked featured -> rating -> units sold. Cached per
     * query string; any menu item or category write bumps the cache version, so a
     * price change or "sold out" toggle shows up on the homepage immediately.
     */
    public function popular(Request $request): JsonResponse
    {
        $request->validate([
            'category' => 'nullable|string|max:50',
            'limit' => 'nullable|integer|min:1|max:'.self::MAX_LIMIT,
            'strict_branch' => 'sometimes|boolean',
        ]);

        [$branchId, $isStrict] = CustomerRestaurantScope::resolveBranchScope($request);
        $categoryInput = $request->input('category');
        $category = is_string($categoryInput) && $categoryInput !== ''
            ? strtolower(trim($categoryInput))
            : null;
        $limit = (int) ($request->input('limit') ?? self::DEFAULT_LIMIT);

        $version = (int) Cache::get(MenuItem::POPULAR_CACHE_VERSION_KEY, 1);
        $strictKey = $branchId === null ? 'na' : ($isStrict ? '1' : '0');
        $key = sprintf(
            'menu:popular:v%d:%s:%s:%s:%d',
            $version,
            $branchId ?? 'all',
            $category ?? 'all',
            $strictKey,
            $limit
        );

        $dishes = Cache::remember($key, self::CACHE_SECONDS, fn () => $this->buildPopular($branchId, $category, $limit, $isStrict));

        return response()->json($dishes)
            ->header('Cache-Control', 'public, max-age=60');
    }

    /** @return array<int, array<string, mixed>> */
    protected function buildPopular(?int $branchId, ?string $category, int $limit, bool $isStrict = true): array
    {
        $query = MenuItem::query()
            ->orderable()
            ->whereHas('category', function ($q) use ($branchId, $isStrict) {
                $q->where('status', 'active');
                if ($branchId !== null) {
                    CustomerRestaurantScope::applyCategoryBranchScope($q, $branchId, $isStrict);
                }
            })
            ->with(['category.branch'])
            ->withSum('orderItems as order_count', 'quantity')
            ->rankedByPopularity();

        // Overfetch when filtering: category keys, food/drink buckets, or name substring matches.
        $rows = $category ? $query->limit(200)->get() : $query->limit($limit)->get();

        if ($category) {
            $rows = $rows
                ->filter(fn (MenuItem $item) => $this->matchesCategory($item->category, $category))
                ->take($limit)
                ->values();
        }

        return $rows->map(fn (MenuItem $item) => $this->normalize($item))->all();
    }

    protected function matchesCategory(?FoodCategory $category, string $wanted): bool
    {
        if (! $category) {
            return false;
        }

        if ($wanted === 'drink' || $wanted === 'drinks') {
            return $this->isDrinkCategory($category);
        }

        if ($wanted === 'food') {
            return $this->isFoodCategory($category);
        }

        return $category->category_key === $wanted
            || str_contains(strtolower((string) $category->name), $wanted);
    }

    protected function isDrinkCategory(FoodCategory $category): bool
    {
        if ($category->category_key === 'drinks') {
            return true;
        }

        $name = strtolower((string) $category->name);

        foreach (FoodCategory::KEY_KEYWORDS['drinks'] as $word) {
            if (str_contains($name, $word)) {
                return true;
            }
        }

        return str_contains($name, 'drink');
    }

    protected function isFoodCategory(FoodCategory $category): bool
    {
        if ($this->isDrinkCategory($category)) {
            return false;
        }

        $name = strtolower((string) $category->name);

        if (str_contains($name, 'food') || str_contains($name, 'dish') || str_contains($name, 'main')) {
            return true;
        }

        return in_array($category->category_key, ['khmer', 'asian', 'western', 'seafood', 'desserts'], true)
            || $category->category_key !== 'drinks';
    }

    /** @return array<string, mixed> */
    protected function normalize(MenuItem $item): array
    {
        return [
            'id' => $item->id,
            'title' => $item->name,
            'title_km' => $item->name_km,
            'category' => $item->category?->category_key,
            'category_id' => $item->food_category_id,
            'category_name' => $item->category?->name,
            'branch_id' => $item->category?->branch_id,
            'branch_name' => $item->category?->branch?->name,
            'price' => (float) $item->price,
            'rating' => $item->rating !== null ? (float) $item->rating : null,
            'image' => $item->image_url,
            'description' => $item->description,
            'is_available' => (bool) $item->is_available,
            'is_featured' => (bool) $item->is_featured,
        ];
    }
}
