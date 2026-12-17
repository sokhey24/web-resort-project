<?php

namespace App\Http\Controllers\Api\Notification;

use App\Http\Controllers\Controller;
use App\Http\Requests\Notification\UpdateNotificationPreferencesRequest;
use App\Http\Resources\UserNotificationResource;
use App\Services\NotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class UserNotificationController extends Controller
{
    public function __construct(protected NotificationService $notifications) {}

    /**
     * Inbox is branch-scoped: branch staff see only their branches' notifications, while super
     * admins / multi-branch users see everything and may pass ?branch_id= to narrow the list.
     * Non-global users cannot widen their scope via branch_id (it is intersected with their branches).
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $filters = $request->query();

        $paginator = $this->notifications->paginateForUser($user, $filters);

        return response()->json([
            'data' => UserNotificationResource::collection($paginator->items()),
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
            'unread_count' => $this->notifications->unreadCountForUser($user, $filters),
        ]);
    }

    public function markRead(Request $request, string $notification): JsonResponse
    {
        $user = $request->user();
        $row = $this->notifications->markAsRead($user, $notification);

        return response()->json([
            'success' => true,
            'data' => new UserNotificationResource($row),
            'unread_count' => $this->notifications->unreadCountForUser($user),
        ]);
    }

    public function markAllRead(Request $request): JsonResponse
    {
        $user = $request->user();
        $this->notifications->markAllAsRead($user, $request->query());

        return response()->json([
            'success' => true,
            'unread_count' => $this->notifications->unreadCountForUser($user),
        ]);
    }

    /** DELETE /notifications — dismiss everything currently in the user's inbox. */
    public function clearAll(Request $request): JsonResponse
    {
        $user = $request->user();
        $filters = $request->query();
        $cleared = $this->notifications->clearAll($user, $filters);

        return response()->json([
            'success' => true,
            'cleared' => $cleared,
            'unread_count' => $this->notifications->unreadCountForUser($user, $filters),
        ]);
    }

    public function showPreferences(Request $request): JsonResponse
    {
        return response()->json([
            'success' => true,
            'data' => $this->notifications->getNotificationPreferences($request->user()),
        ]);
    }

    public function updatePreferences(UpdateNotificationPreferencesRequest $request): JsonResponse
    {
        $merged = $this->notifications->updateNotificationPreferences(
            $request->user(),
            $request->validated()
        );

        return response()->json([
            'success' => true,
            'message' => 'Notification preferences updated successfully',
            'data' => $merged,
        ]);
    }
}
