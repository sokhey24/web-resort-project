<?php

namespace App\Http\Controllers\Api\Room;

use App\Http\Controllers\Controller;
use App\Models\RoomImage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use App\Support\MediaDisk;
use Throwable;

class RoomImageController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'room_id' => 'nullable|exists:rooms,id',
        ]);

        $query = RoomImage::query()->orderByDesc('is_primary')->latest();
        if ($request->filled('room_id')) {
            $query->where('room_id', $request->integer('room_id'));
        }

        return response()->json(['data' => $query->get()]);
    }

    public function show(RoomImage $roomImage): JsonResponse
    {
        return response()->json(['data' => $roomImage]);
    }

    public function store(Request $request): JsonResponse
    {
        if ($request->exists('is_primary')) {
            $request->merge(['is_primary' => $request->boolean('is_primary')]);
        }

        $data = $request->validate([
            'image' => 'required|image|max:2048',
            'room_id' => 'required|exists:rooms,id',
            'is_primary' => 'sometimes|boolean',
        ]);

        // Upload first. Nothing in the database changes unless R2 accepted the object,
        // so a timeout never demotes the current primary image or leaves a dead row.
        try {
            $path = $request->file('image')->store('rooms', MediaDisk::DISK);
        } catch (Throwable $e) {
            report($e);
            $path = false;
        }

        if (! $path) {
            return response()->json([
                'message' => 'Image storage is temporarily unavailable. The image was not saved; please retry.',
            ], 503);
        }

        $makePrimary = $request->boolean('is_primary')
            || ! RoomImage::where('room_id', $data['room_id'])->exists();

        $image = DB::transaction(function () use ($data, $path, $makePrimary) {
            if ($makePrimary) {
                RoomImage::where('room_id', $data['room_id'])->update(['is_primary' => false]);
            }

            return RoomImage::create([
                'room_id' => $data['room_id'],
                'image_path' => $path,
                'is_primary' => $makePrimary,
            ]);
        });

        // `url` is the absolute public R2 URL (CLOUDFLARE_R2_PUBLIC_URL + object key),
        // so Solara can render it straight from the CDN without another lookup.
        return response()->json(['data' => $image->fresh()], 201);
    }

    public function update(Request $request, RoomImage $roomImage): JsonResponse
    {
        $data = $request->validate([
            'is_primary' => 'required|boolean',
        ]);

        if ($data['is_primary']) {
            RoomImage::where('room_id', $roomImage->room_id)
                ->where('id', '!=', $roomImage->id)
                ->update(['is_primary' => false]);
            $roomImage->update(['is_primary' => true]);
        } else {
            $roomImage->update(['is_primary' => false]);
            $this->ensurePrimary($roomImage->room_id);
        }

        return response()->json(['data' => $roomImage->fresh()]);
    }

    public function destroy(RoomImage $roomImage): JsonResponse
    {
        $roomId = $roomImage->room_id;
        if ($roomImage->image_path) {
            MediaDisk::delete($roomImage->image_path);
        }
        $roomImage->delete();
        $this->ensurePrimary($roomId);

        return response()->json(null, 204);
    }

    private function ensurePrimary(int $roomId): void
    {
        if (RoomImage::where('room_id', $roomId)->where('is_primary', true)->exists()) {
            return;
        }

        $next = RoomImage::where('room_id', $roomId)->latest()->first();
        $next?->update(['is_primary' => true]);
    }
}
