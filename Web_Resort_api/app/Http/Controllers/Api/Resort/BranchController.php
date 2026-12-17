<?php

namespace App\Http\Controllers\Api\Resort;

use App\Http\Controllers\Controller;
use App\Models\Booking;
use App\Models\Branch;
use App\Models\RestaurantTable;
use App\Services\BranchAccessService;
use App\Services\BranchService;
use App\Services\RoomService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use App\Support\MediaDisk;

class BranchController extends Controller
{
    public function __construct(
        protected BranchService $branches,
        protected RoomService $rooms,
    ) {}

    public function index(Request $request): JsonResponse
    {
        if (str_contains($request->path(), 'customer/')) {
            $paginator = $this->branches->paginateForCustomer($request->all());

            return response()->json($paginator);
        }

        $paginator = $this->branches->paginateForAdmin($request->all(), $request->user());

        return response()->json($paginator);
    }

    public function show(Request $request, Branch $branch): JsonResponse
    {
        if (str_contains($request->path(), 'customer/')) {
            if ($branch->status !== 'active' && (! $branch->is_active)) {
                abort(404, 'Branch not found or inactive.');
            }

            return response()->json(['data' => $this->branches->formatBranchDetail($branch)]);
        }

        app(BranchAccessService::class)->assertBranchAccessible($request->user(), (int) $branch->id);

        $branch->load(['resort.facilities']);
        $metrics = $this->branches->formatBranchRow($branch, []);

        return response()->json(['data' => $metrics]);
    }

    public function rooms(Request $request, Branch $branch): JsonResponse
    {
        if ($branch->status !== 'active' && str_contains($request->path(), 'customer/')) {
            abort(404);
        }

        if (! str_contains($request->path(), 'customer/')) {
            app(BranchAccessService::class)->assertBranchAccessible($request->user(), (int) $branch->id);
        }

        $filters = array_merge($request->all(), [
            'branch_id' => $branch->id,
            'resort_id' => $branch->resort_id,
            'active_resorts_only' => str_contains($request->path(), 'customer/'),
        ]);

        $paginator = $this->rooms->paginate($filters, $request->user());

        if (
            ! empty($filters['check_in'])
            && ! empty($filters['check_out'])
            && ! empty($filters['include_booked'])
        ) {
            $checkIn = \Carbon\Carbon::parse($filters['check_in'])->startOfDay();
            $checkOut = \Carbon\Carbon::parse($filters['check_out'])->startOfDay();
            $this->rooms->attachStayAvailability(
                $paginator->getCollection(),
                $checkIn,
                $checkOut,
                isset($filters['exclude_booking_id']) ? (int) $filters['exclude_booking_id'] : null
            );
        }

        return response()->json($paginator);
    }

    public function tables(Branch $branch): JsonResponse
    {
        if ($branch->status !== 'active' && (! $branch->is_active)) {
            abort(404, 'Branch not found or inactive.');
        }

        $tables = RestaurantTable::query()
            ->where('branch_id', $branch->id)
            ->whereIn('status', ['available', 'reserved'])
            ->orderBy('table_number')
            ->get(['id', 'table_number', 'capacity', 'location', 'status']);

        return response()->json(['data' => $tables]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'resort_id'    => 'required|exists:resorts,id',
            'name'         => 'required|string|max:255',
            'name_km'      => 'nullable|string|max:255',
            'slug'         => 'nullable|string|max:255',
            'city'         => 'nullable|string|max:255',
            'region_group' => 'nullable|string|in:coastal,cultural,riverside,highland',
            'google_maps_url' => 'nullable|string|max:2048',
            'arrival_guide' => 'nullable|string|max:10000',
            'arrival_guide_km' => 'nullable|string|max:10000',
            'display_order' => 'nullable|integer|min:0|max:9999',
            'address'      => 'required|string|max:500',
            'description'    => 'nullable|string|max:5000',
            'description_km' => 'nullable|string|max:5000',
            'tagline'        => 'nullable|string|max:255',
            'tagline_km'     => 'nullable|string|max:255',
            'phone'        => 'nullable|string|max:20',
            'email'        => 'nullable|email|max:255',
            'cover_image'  => 'nullable|image|mimes:jpeg,png,jpg,gif,webp|max:4096',
            'background_image' => 'nullable|image|mimes:jpeg,png,jpg,gif,webp|max:6144',
            'hero_video'   => 'nullable|file|mimes:mp4,webm,quicktime|max:204800',
            'hero_video_url' => 'nullable|string|max:2048',
            'hero_media_type' => 'nullable|in:image,video',
            'latitude'     => 'nullable|numeric|between:-90,90',
            'longitude'    => 'nullable|numeric|between:-180,180',
            'stars'        => 'nullable|integer|min:1|max:5',
            'manager_name' => 'nullable|string|max:255',
            'checkin_time' => 'nullable|string|max:10',
            'checkout_time'=> 'nullable|string|max:10',
            'status'       => 'required|in:active,inactive,maintenance',
            'amenities'    => 'nullable|array',
            'amenities.*'  => 'string|max:120',
            'dining_showcase_enabled' => 'sometimes|boolean',
            'dining_showcase_config' => 'nullable|array',
            'dining_showcase_config.tabs' => 'nullable|array',
            'dining_showcase_config.tabs.*' => 'in:food,drink',
            'dining_showcase_config.default_tab' => 'nullable|in:food,drink',
            'gallery_images'   => 'nullable|array',
            'gallery_images.*' => 'image|mimes:jpeg,png,jpg,gif,webp|max:4096',
        ]);

        if ($request->hasFile('cover_image')) {
            $data['cover_image'] = $request->file('cover_image')->store('branches/covers', MediaDisk::DISK);
        }
        if ($request->hasFile('background_image')) {
            $data['background_image'] = $request->file('background_image')->store('branches/backgrounds', MediaDisk::DISK);
        }
        if ($request->hasFile('hero_video')) {
            $data['hero_video_path'] = $request->file('hero_video')->store('branches/videos', MediaDisk::DISK);
            $data['hero_video_url'] = null;
        }
        $galleryPaths = [];
        if ($request->hasFile('gallery_images')) {
            foreach ($request->file('gallery_images') as $file) {
                $galleryPaths[] = $file->store('branches/gallery', MediaDisk::DISK);
            }
        }
        if ($galleryPaths !== []) {
            $data['gallery_images'] = $galleryPaths;
        }

        $branch = Branch::create($data);

        return response()->json(['data' => $this->branches->formatBranchRow($branch->load('resort'))], 201);
    }

    public function update(Request $request, Branch $branch): JsonResponse
    {
        app(BranchAccessService::class)->assertBranchAccessible($request->user(), (int) $branch->id);

        $data = $request->validate([
            'resort_id'    => 'sometimes|exists:resorts,id',
            'name'         => 'sometimes|string|max:255',
            'name_km'      => 'nullable|string|max:255',
            'slug'         => 'nullable|string|max:255',
            'city'         => 'nullable|string|max:255',
            'region_group' => 'nullable|string|in:coastal,cultural,riverside,highland',
            'google_maps_url' => 'nullable|string|max:2048',
            'arrival_guide' => 'nullable|string|max:10000',
            'arrival_guide_km' => 'nullable|string|max:10000',
            'display_order' => 'nullable|integer|min:0|max:9999',
            'address'      => 'sometimes|string|max:500',
            'description'    => 'nullable|string|max:5000',
            'description_km' => 'nullable|string|max:5000',
            'tagline'        => 'nullable|string|max:255',
            'tagline_km'     => 'nullable|string|max:255',
            'phone'        => 'nullable|string|max:20',
            'email'        => 'nullable|email|max:255',
            'cover_image'  => 'nullable|image|mimes:jpeg,png,jpg,gif,webp|max:4096',
            'background_image' => 'nullable|image|mimes:jpeg,png,jpg,gif,webp|max:6144',
            'hero_video'   => 'nullable|file|mimes:mp4,webm,quicktime|max:204800',
            'hero_video_url' => 'nullable|string|max:2048',
            'hero_media_type' => 'nullable|in:image,video',
            'latitude'     => 'nullable|numeric|between:-90,90',
            'longitude'    => 'nullable|numeric|between:-180,180',
            'stars'        => 'nullable|integer|min:1|max:5',
            'manager_name' => 'nullable|string|max:255',
            'checkin_time' => 'nullable|string|max:10',
            'checkout_time'=> 'nullable|string|max:10',
            'status'       => 'sometimes|in:active,inactive,maintenance',
            'amenities'    => 'nullable|array',
            'amenities.*'  => 'string|max:120',
            'dining_showcase_enabled' => 'sometimes|boolean',
            'dining_showcase_config' => 'nullable|array',
            'dining_showcase_config.tabs' => 'nullable|array',
            'dining_showcase_config.tabs.*' => 'in:food,drink',
            'dining_showcase_config.default_tab' => 'nullable|in:food,drink',
            'gallery_keep' => 'nullable|string',
            'gallery_images'   => 'nullable|array',
            'gallery_images.*' => 'image|mimes:jpeg,png,jpg,gif,webp|max:4096',
            'remove_cover_image' => 'sometimes|boolean',
            'remove_hero_video' => 'sometimes|boolean',
        ]);

        if ($request->hasFile('cover_image')) {
            if ($branch->cover_image) {
                MediaDisk::delete($branch->cover_image);
            }
            $data['cover_image'] = $request->file('cover_image')->store('branches/covers', MediaDisk::DISK);
        } elseif ($request->boolean('remove_cover_image')) {
            if ($branch->cover_image) {
                MediaDisk::delete($branch->cover_image);
            }
            $data['cover_image'] = null;
        }

        if ($request->hasFile('background_image')) {
            if ($branch->background_image) {
                MediaDisk::delete($branch->background_image);
            }
            $data['background_image'] = $request->file('background_image')->store('branches/backgrounds', MediaDisk::DISK);
        }

        if ($request->hasFile('hero_video')) {
            if ($branch->hero_video_path) {
                MediaDisk::delete($branch->hero_video_path);
            }
            $data['hero_video_path'] = $request->file('hero_video')->store('branches/videos', MediaDisk::DISK);
            $data['hero_video_url'] = null;
        } elseif ($request->boolean('remove_hero_video')) {
            if ($branch->hero_video_path) {
                MediaDisk::delete($branch->hero_video_path);
            }
            $data['hero_video_path'] = null;
            $data['hero_video_url'] = null;
        } elseif ($request->has('hero_video_url')) {
            if ($branch->hero_video_path) {
                MediaDisk::delete($branch->hero_video_path);
                $data['hero_video_path'] = null;
            }
        }

        $galleryPaths = is_array($branch->gallery_images) ? $branch->gallery_images : [];
        if ($request->filled('gallery_keep')) {
            $keep = json_decode($request->input('gallery_keep'), true);
            if (is_array($keep)) {
                foreach (array_diff($galleryPaths, $keep) as $stale) {
                    if ($stale) {
                        MediaDisk::delete($stale);
                    }
                }
                $galleryPaths = array_values($keep);
            }
        }
        if ($request->hasFile('gallery_images')) {
            foreach ($request->file('gallery_images') as $file) {
                $galleryPaths[] = $file->store('branches/gallery', MediaDisk::DISK);
            }
        }
        if ($request->has('gallery_keep') || $request->hasFile('gallery_images')) {
            $data['gallery_images'] = $galleryPaths;
        }

        $branch->update($data);

        return response()->json(['data' => $this->branches->formatBranchRow($branch->fresh()->load('resort'))]);
    }

    public function destroy(Request $request, Branch $branch): JsonResponse
    {
        app(BranchAccessService::class)->assertBranchAccessible($request->user(), (int) $branch->id);

        if ((int) $branch->id === 1) {
            return response()->json([
                'message' => 'Cannot delete the default primary branch.',
            ], 422);
        }

        if ($branch->rooms()->exists()) {
            return response()->json([
                'message' => 'Cannot delete branch "'.$branch->name.'" because it still has registered rooms. Please reassign or remove the rooms before deleting this branch.',
            ], 422);
        }

        if ($branch->bookings()->whereIn('status', Booking::BLOCKING_STATUSES)->exists()) {
            return response()->json([
                'message' => 'Cannot delete branch "'.$branch->name.'" because it still has active bookings. Please resolve or reassign those bookings before deleting this branch.',
            ], 422);
        }

        $galleryPaths = is_array($branch->gallery_images) ? $branch->gallery_images : [];
        $pathsToDelete = array_filter(array_merge(
            [
                $branch->cover_image,
                $branch->background_image,
                $branch->hero_video_path,
            ],
            $galleryPaths
        ));

        if (! empty($pathsToDelete)) {
            MediaDisk::delete($pathsToDelete);
        }

        $branch->delete();

        return response()->json([
            'success' => true,
            'message' => 'Branch and all associated media assets deleted successfully.',
        ]);
    }

    public function resolveGeoUrl(Request $request): JsonResponse
    {
        $request->validate(['url' => ['required', 'url']]);
        $url = $request->input('url');

        $ch = curl_init();
        curl_setopt_array($ch, [
            CURLOPT_URL => $url,
            CURLOPT_HEADER => true,
            CURLOPT_NOBODY => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_MAXREDIRS => 5,
            CURLOPT_TIMEOUT => 5,
            CURLOPT_USERAGENT => 'SolaraResortGeoResolver/1.0',
        ]);
        curl_exec($ch);
        $finalUrl = curl_getinfo($ch, CURLINFO_EFFECTIVE_URL) ?: $url;
        curl_close($ch);

        $coords = $this->extractCoordinatesFromMapsUrl($finalUrl);
        if ($coords === null && $finalUrl !== $url) {
            $coords = $this->extractCoordinatesFromMapsUrl($url);
        }

        return response()->json([
            'success' => true,
            'final_url' => $finalUrl,
            'coordinates' => $coords,
        ]);
    }

    /**
     * @return array{latitude: float, longitude: float}|null
     */
    private function extractCoordinatesFromMapsUrl(string $url): ?array
    {
        if (preg_match('/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/', $url, $m)) {
            return ['latitude' => (float) $m[1], 'longitude' => (float) $m[2]];
        }
        if (preg_match('/[?&](?:q|query|destination)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/', $url, $m)) {
            return ['latitude' => (float) $m[1], 'longitude' => (float) $m[2]];
        }
        if (preg_match('/[?&]ll=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/', $url, $m)) {
            return ['latitude' => (float) $m[1], 'longitude' => (float) $m[2]];
        }
        if (preg_match('/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/', $url, $m)) {
            return ['latitude' => (float) $m[1], 'longitude' => (float) $m[2]];
        }

        return null;
    }
}
