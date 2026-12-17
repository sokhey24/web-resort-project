<?php

namespace App\Services;

use App\Models\Branch;
use App\Models\Room;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use App\Support\MediaDisk;
use Illuminate\Support\Facades\DB;

class BranchService
{
    public function __construct(protected PricingService $pricing) {}

    public function paginateForCustomer(array $filters): LengthAwarePaginator
    {
        $filters['status'] = 'active';

        $advanced = ! empty($filters['max_price'])
            || ! empty($filters['min_price'])
            || ! empty($filters['min_rating'])
            || ! empty($filters['sanctuary_type'])
            || (isset($filters['sort_by']) && $filters['sort_by'] !== 'recommended');

        if ($advanced) {
            return $this->paginateCatalogWithGuestFilters($filters);
        }

        return $this->paginateCatalog($filters, null);
    }

    public function paginateForAdmin(array $filters, User $user): LengthAwarePaginator
    {
        $branchScope = null;
        if (! app(BranchAccessService::class)->bypassesBranchScope($user)) {
            $assigned = app(BranchAccessService::class)->assignedBranchIds($user);
            $branchScope = $assigned !== [] ? $assigned : [0];
        }

        return $this->paginateCatalog($filters, $branchScope);
    }

    protected function paginateCatalog(array $filters, ?array $branchIdScope): LengthAwarePaginator
    {
        $search = trim((string) ($filters['search'] ?? $filters['destination'] ?? ''));
        $perPage = min(50, max(1, (int) ($filters['per_page'] ?? 12)));

        $query = Branch::query()
            ->with(['resort.facilities'])
            ->withCount('rooms')
            ->withCount([
                'foodCategories as active_food_categories_count' => fn ($q) => $q->where('status', 'active'),
                'restaurants as active_restaurants_count' => fn ($q) => $q->where('status', 'active'),
            ]);

        if ($branchIdScope !== null) {
            $query->whereIn('id', $branchIdScope);
        }

        if (! empty($filters['status'])) {
            $query->where('status', $filters['status']);
        }

        if (! empty($filters['resort_id'])) {
            $query->where('resort_id', (int) $filters['resort_id']);
        }

        if ($search !== '') {
            $like = '%'.$search.'%';
            $query->where(function (Builder $q) use ($like) {
                $q->where('name', 'like', $like)
                    ->orWhere('city', 'like', $like)
                    ->orWhere('address', 'like', $like);
            });
        }

        if (! empty($filters['city'])) {
            $city = trim((string) $filters['city']);
            $query->where(function (Builder $q) use ($city) {
                $q->where('city', 'like', '%'.$city.'%')
                    ->orWhere('name', 'like', '%'.$city.'%');
            });
        }

        if (! empty($filters['branch_id'])) {
            $query->where('id', (int) $filters['branch_id']);
        }

        $query->orderBy('display_order')->orderBy('name');

        $paginator = $query->paginate($perPage);
        $paginator->setCollection($this->attachCatalogMetrics($paginator->getCollection()));

        return $paginator;
    }

    protected function paginateCatalogWithGuestFilters(array $filters): LengthAwarePaginator
    {
        $perPage = min(50, max(1, (int) ($filters['per_page'] ?? 12)));
        $page = max(1, (int) ($filters['page'] ?? 1));

        unset($filters['per_page'], $filters['page']);
        $basePaginator = $this->paginateCatalog(array_merge($filters, [
            'per_page' => 500,
            'page' => 1,
        ]), null);

        // paginateCatalog() already runs attachCatalogMetrics() — collection items are arrays.
        $rows = $basePaginator->getCollection();

        $rows = $this->filterGuestCatalogBranches($rows, $filters);
        $rows = $this->sortGuestCatalogBranches($rows, $filters);

        $total = $rows->count();
        $slice = $rows->forPage($page, $perPage)->values();

        return new \Illuminate\Pagination\LengthAwarePaginator(
            $slice,
            $total,
            $perPage,
            $page,
            ['path' => request()->url(), 'query' => request()->query()]
        );
    }

    protected function filterGuestCatalogBranches(Collection $branches, array $filters): Collection
    {
        return $branches->filter(function ($row) use ($filters) {
            $priceFrom = (float) (is_array($row) ? ($row['price_from'] ?? 0) : ($row->price_from ?? 0));
            $rating = (float) (is_array($row) ? ($row['rating'] ?? 0) : ($row->rating ?? 0));

            if (! empty($filters['max_price']) && $priceFrom > (float) $filters['max_price']) {
                return false;
            }
            if (! empty($filters['min_price']) && $priceFrom < (float) $filters['min_price']) {
                return false;
            }
            if (! empty($filters['min_rating']) && $rating < (float) $filters['min_rating']) {
                return false;
            }
            if (! empty($filters['sanctuary_type'])) {
                $resolved = $this->resolveSanctuaryTypeFromRow(is_array($row) ? $row : $row->toArray());
                $typeId = $this->normalizeSanctuaryTypeId((string) $filters['sanctuary_type']);
                if ($typeId !== '' && $resolved !== $typeId) {
                    return false;
                }
            }

            return true;
        })->values();
    }

    protected function sortGuestCatalogBranches(Collection $branches, array $filters): Collection
    {
        $sortBy = $filters['sort_by'] ?? 'recommended';
        $order = strtolower((string) ($filters['sort_order'] ?? 'desc')) === 'asc' ? 'asc' : 'desc';

        $sorted = $branches->sort(function ($a, $b) use ($sortBy, $order) {
            $am = is_array($a) ? $a : $a->toArray();
            $bm = is_array($b) ? $b : $b->toArray();
            $cmp = 0;

            if ($sortBy === 'price') {
                $cmp = ((float) ($am['price_from'] ?? 0)) <=> ((float) ($bm['price_from'] ?? 0));
            } elseif ($sortBy === 'rating') {
                $cmp = ((float) ($am['rating'] ?? 0)) <=> ((float) ($bm['rating'] ?? 0));
            } else {
                $cmp = ((int) ($bm['review_count'] ?? 0)) <=> ((int) ($am['review_count'] ?? 0));
            }

            return $order === 'asc' ? $cmp : -$cmp;
        });

        return $sorted->values();
    }

    protected function normalizeSanctuaryTypeId(string $raw): string
    {
        $key = strtolower(trim($raw));
        $aliases = [
            'island' => 'island-beach',
            'eco' => 'eco-wellness',
            'wellness' => 'eco-wellness',
            'riverside' => 'riverside-heritage',
            'heritage' => 'riverside-heritage',
        ];

        return $aliases[$key] ?? $key;
    }

    protected function resolveSanctuaryTypeFromRow(array $row): string
    {
        $group = strtolower(trim((string) ($row['region_group'] ?? '')));
        if ($group === 'coastal') {
            return 'island-beach';
        }
        if ($group === 'highland') {
            return 'eco-wellness';
        }
        if ($group === 'cultural' || $group === 'riverside') {
            return 'riverside-heritage';
        }

        $text = strtolower(implode(' ', array_filter([
            $row['city'] ?? '',
            $row['address'] ?? '',
            $row['name'] ?? '',
            $row['description'] ?? '',
            $row['tagline'] ?? '',
        ])));

        if (preg_match('/rong|sihanouk|island|beach|coast|shore|\bkep\b/', $text)) {
            return 'island-beach';
        }
        if (preg_match('/bokor|mountain|wellness|eco|forest|jungle|mindful|sky|sanctuary/', $text)) {
            return 'eco-wellness';
        }
        if (preg_match('/kampot|siem|angkor|heritage|riverside|mekong|phnom penh|temple/', $text)) {
            return 'riverside-heritage';
        }

        return '';
    }

    protected function attachCatalogMetrics(Collection $branches): Collection
    {
        if ($branches->isEmpty()) {
            return $branches;
        }

        // Rows are already catalogue arrays after paginateCatalog() — skip re-enrichment.
        if (is_array($branches->first())) {
            return $branches;
        }

        $ids = $branches->pluck('id')->all();

        $roomRows = Room::query()
            ->with('roomType')
            ->whereIn('branch_id', $ids)
            ->get()
            ->groupBy('branch_id');

        $reviewStats = DB::table('reviews')
            ->join('rooms', 'reviews.room_id', '=', 'rooms.id')
            ->selectRaw('rooms.branch_id, AVG(reviews.rating) as avg_rating, COUNT(*) as review_count')
            ->whereIn('rooms.branch_id', $ids)
            ->where('reviews.status', 'approved')
            ->groupBy('rooms.branch_id')
            ->get()
            ->keyBy('branch_id');

        return $branches->map(function (Branch $branch) use ($roomRows, $reviewStats) {
            $rooms = $roomRows->get($branch->id, collect());
            $available = $rooms->where('status', 'available');
            $from = $this->lowestNightlyRate($available->isNotEmpty() ? $available : $rooms);
            $stats = $reviewStats->get($branch->id);

            return $this->formatBranchRow($branch, [
                'rooms_count' => (int) ($branch->rooms_count ?? $rooms->count()),
                'available_rooms_count' => $available->count(),
                'rating' => $stats ? round((float) $stats->avg_rating, 2) : 0.0,
                'review_count' => $stats ? (int) $stats->review_count : 0,
                'price_from' => $from['price_from'],
                'price_from_original' => $from['price_from_original'],
                'price_from_discount_percent' => $from['price_from_discount_percent'],
            ]);
        });
    }

    protected function lowestNightlyRate(Collection $rooms): array
    {
        $best = null;
        $bestPay = null;

        foreach ($rooms as $room) {
            $original = (float) $room->price_per_night;
            $percent = $this->pricing->resolveDiscountPercent($room);
            $pay = (float) $room->discounted_price_per_night;

            if ($best === null || $pay < $bestPay) {
                $best = ['price_from_original' => $original, 'price_from_discount_percent' => $percent];
                $bestPay = $pay;
            }
        }

        if ($best === null) {
            return [
                'price_from' => 0.0,
                'price_from_original' => 0.0,
                'price_from_discount_percent' => 0.0,
            ];
        }

        return [
            'price_from' => round($bestPay, 2),
            'price_from_original' => round($best['price_from_original'], 2),
            'price_from_discount_percent' => $best['price_from_discount_percent'],
        ];
    }

    public function formatBranchRow(Branch $branch, array $metrics = []): array
    {
        $row = $branch->toArray();
        $row['cover_image_url'] = $branch->cover_image
            ? MediaDisk::url($branch->cover_image)
            : null;
        $row['background_image_url'] = $branch->background_image
            ? MediaDisk::url($branch->background_image)
            : null;
        $row['hero_video_url'] = $branch->hero_video_url
            ?: ($branch->hero_video_path
                ? MediaDisk::url($branch->hero_video_path)
                : null);
        $row['hero_media_type'] = $branch->hero_media_type ?? 'image';
        $galleryPaths = is_array($branch->gallery_images) ? $branch->gallery_images : [];
        $row['gallery_image_urls'] = collect($galleryPaths)
            ->map(fn ($path) => $path ? MediaDisk::url($path) : null)
            ->filter()
            ->values()
            ->all();
        $row['brand'] = $branch->resort ? [
            'id' => $branch->resort->id,
            'name' => $branch->resort->name,
            'brand_name' => $branch->resort->brand_name ?? $branch->resort->name,
            'central_phone' => $branch->resort->central_phone ?? $branch->resort->phone,
            'central_email' => $branch->resort->central_email ?? $branch->resort->email,
            'logo_url' => $branch->resort->logo ? MediaDisk::url($branch->resort->logo) : null,
            'terms_and_conditions' => $branch->resort->terms_and_conditions,
        ] : null;
        $row['facilities'] = $branch->resort?->facilities?->toArray() ?? [];
        $row['amenities'] = $this->resolveBranchAmenities($branch);

        return array_merge($row, $metrics, $this->diningFields($branch));
    }

    /**
     * @return array{has_dining: bool, dining_count: int}
     */
    protected function diningFields(Branch $branch): array
    {
        if (isset($branch->active_food_categories_count)) {
            return [
                'has_dining' => (int) $branch->active_food_categories_count > 0
                    || (int) ($branch->active_restaurants_count ?? 0) > 0,
                'dining_count' => (int) $branch->active_food_categories_count,
            ];
        }

        return [
            'has_dining' => $branch->foodCategories()->where('status', 'active')->exists()
                || $branch->restaurants()->where('status', 'active')->exists(),
            'dining_count' => $branch->foodCategories()->where('status', 'active')->count(),
        ];
    }

    /**
     * Branch-specific amenity labels (admin-defined), with resort facilities as fallback.
     *
     * @return array<int, string>
     */
    protected function resolveBranchAmenities(Branch $branch): array
    {
        if (is_array($branch->amenities)) {
            return collect($branch->amenities)
                ->map(fn ($v) => trim((string) $v))
                ->filter()
                ->unique()
                ->values()
                ->all();
        }

        $facilities = $branch->resort?->facilities ?? collect();

        return $facilities
            ->pluck('name')
            ->filter()
            ->unique()
            ->values()
            ->all();
    }

    public function formatBranchDetail(Branch $branch): array
    {
        $branch->loadMissing(['resort.facilities', 'rooms.roomType', 'rooms.images', 'roomTypes']);
        $branch->loadCount([
            'foodCategories as active_food_categories_count' => fn ($q) => $q->where('status', 'active'),
            'restaurants as active_restaurants_count' => fn ($q) => $q->where('status', 'active'),
        ]);

        $rooms = $branch->rooms;
        $availableRooms = $rooms->where('status', 'available');
        $from = $this->lowestNightlyRate($availableRooms->isNotEmpty() ? $availableRooms : $rooms);

        $reviewStats = DB::table('reviews')
            ->join('rooms', 'reviews.room_id', '=', 'rooms.id')
            ->selectRaw('AVG(reviews.rating) as avg_rating, COUNT(*) as review_count')
            ->where('rooms.branch_id', $branch->id)
            ->where('reviews.status', 'approved')
            ->first();

        // Get unique room types available at this branch
        $branchRoomTypes = $branch->roomTypes;
        if ($branchRoomTypes->isEmpty()) {
            $branchRoomTypes = $rooms->pluck('roomType')->filter()->unique('id')->values();
        }

        $formattedRoomTypes = $branchRoomTypes->map(function ($rt) use ($rooms) {
            $matchingRooms = $rooms->where('room_type_id', $rt->id);
            $available = $matchingRooms->where('status', 'available');
            $rtArr = $rt->toArray();
            $rtArr['rooms_count'] = $matchingRooms->count();
            $rtArr['available_rooms_count'] = $available->count();
            $rtArr['discounted_base_price'] = $rt->discounted_base_price ?? $rt->base_price;

            return $rtArr;
        })->values();

        $uniqueAmenities = $this->resolveBranchAmenities($branch);
        $facilities = $branch->resort?->facilities ?? collect();

        return $this->formatBranchRow($branch, [
            'rooms_count' => $rooms->count(),
            'available_rooms_count' => $availableRooms->count(),
            'rating' => $reviewStats ? round((float) $reviewStats->avg_rating, 2) : 0.0,
            'review_count' => $reviewStats ? (int) $reviewStats->review_count : 0,
            'price_from' => $from['price_from'],
            'price_from_original' => $from['price_from_original'],
            'price_from_discount_percent' => $from['price_from_discount_percent'],
            'room_types' => $formattedRoomTypes,
            'amenities' => $uniqueAmenities,
            'facilities' => $facilities->toArray(),
        ]);
    }
}

