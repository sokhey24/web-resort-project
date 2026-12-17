<?php

namespace App\Http\Controllers\Api\Room;

use App\Http\Controllers\Controller;
use App\Models\Room;
use App\Scopes\BranchScope;
use App\Services\BranchAccessService;
use App\Services\RoomService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class RoomStatusController extends Controller
{
    public function __construct(
        protected BranchAccessService $branchAccess,
        protected RoomService $rooms,
    ) {}

    /**
     * PUT /api/admin/rooms/bulk-status
     * All IDs must belong to one authorized branch; otherwise the write is aborted.
     */
    public function bulkStatus(Request $request): JsonResponse
    {
        $data = $request->validate([
            'ids' => 'required|array|min:1',
            'ids.*' => 'integer',
            'status' => 'required|in:available,occupied,maintenance,reserved',
        ]);

        $this->branchAccess->assertBulkIdsBelongToAuthorizedBranches(
            Room::class,
            $data['ids'],
            $request->user()
        );

        $this->rooms->assertStatusChange(null, $data['status']);

        $updated = DB::transaction(function () use ($data) {
            return Room::query()
                ->withoutGlobalScope(BranchScope::class)
                ->whereIn('id', $data['ids'])
                ->update(['status' => $data['status']]);
        });

        return response()->json([
            'data' => [
                'updated' => $updated,
                'status' => $data['status'],
            ],
        ]);
    }

    /**
     * POST /api/admin/rooms/bulk-delete
     */
    public function bulkDestroy(Request $request): JsonResponse
    {
        $data = $request->validate([
            'ids' => 'required|array|min:1',
            'ids.*' => 'integer',
        ]);

        $this->branchAccess->assertBulkIdsBelongToAuthorizedBranches(
            Room::class,
            $data['ids'],
            $request->user()
        );

        $rooms = Room::query()
            ->withoutGlobalScope(BranchScope::class)
            ->whereIn('id', $data['ids'])
            ->get();

        foreach ($rooms as $room) {
            if ($this->rooms->hasBlockingBooking($room)) {
                return response()->json([
                    'message' => "Room {$room->room_number} cannot be deleted while it has a confirmed or checked-in booking.",
                ], 409);
            }
        }

        DB::transaction(function () use ($rooms) {
            foreach ($rooms as $room) {
                $room->delete();
            }
        });

        return response()->json(null, 204);
    }
}
