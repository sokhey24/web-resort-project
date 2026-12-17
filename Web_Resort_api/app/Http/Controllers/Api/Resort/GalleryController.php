<?php

namespace App\Http\Controllers\Api\Resort;

use App\Http\Controllers\Controller;
use App\Models\GalleryPhoto;
use App\Services\ResortAccessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use App\Support\MediaDisk;

class GalleryController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $q = GalleryPhoto::query()->orderByDesc('id');

        // Public customer catalog must list published photos for guests,
        // including signed-in customers. Staff/admin gallery stays resort-scoped.
        if (! $request->is('api/customer/*') && ! $request->is('customer/*')) {
            app(\App\Services\ResortAccessService::class)->applyResortColumnScope($q, $request->user());
        }

        return response()->json($q->get());
    }

    public function store(Request $request): JsonResponse
    {
        $request->validate(['photo' => 'required|image|max:2048', 'resort_id' => 'required|exists:resorts,id']);

        app(ResortAccessService::class)->assertResortAccessible(
            $request->user(),
            (int) $request->input('resort_id')
        );

        $path = $request->file('photo')->store('gallery', MediaDisk::DISK);
        $photo = GalleryPhoto::create(['resort_id' => $request->resort_id, 'path' => $path]);
        return response()->json($photo, 201);
    }

    public function destroy(Request $request, GalleryPhoto $gallery): JsonResponse
    {
        app(ResortAccessService::class)->assertResortAccessible(
            $request->user(),
            (int) $gallery->resort_id
        );

        if ($gallery->path) {
            MediaDisk::delete($gallery->path);
        }
        $gallery->delete();
        return response()->json(null, 204);
    }
}
