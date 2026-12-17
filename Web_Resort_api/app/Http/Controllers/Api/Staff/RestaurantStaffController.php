<?php

namespace App\Http\Controllers\Api\Staff;

use App\Http\Controllers\Controller;
use App\Models\Role;
use App\Models\User;
use App\Services\BranchAccessService;
use App\Support\MediaDisk;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class RestaurantStaffController extends Controller
{
    private const RESTAURANT_ROLES = ['restaurant_manager', 'restaurant_staff'];

    public function __construct(protected BranchAccessService $branchAccess) {}

    private function withImageUrl(User $user): array
    {
        $data = $user->toArray();
        $data['profile_image_url'] = $user->profile_image
            ? MediaDisk::url($user->profile_image)
            : null;

        return $data;
    }

    private function staffQuery(Request $request)
    {
        $roleIds = Role::whereIn('name', self::RESTAURANT_ROLES)->pluck('id');

        return User::with(['roles', 'branches'])
            ->whereHas('roles', fn ($q) => $q->whereIn('roles.id', $roleIds))
            ->when($request->filled('branch_id'), function ($q) use ($request) {
                $q->whereHas('branches', fn ($b) => $b->where('branches.id', (int) $request->input('branch_id')));
            });
    }

    private function assertIsRestaurantStaff(User $user): void
    {
        if (! $user->hasAnyRole(self::RESTAURANT_ROLES)) {
            abort(404, 'User is not a member of the restaurant staff.');
        }
    }

    private function syncBranchFromRequest(Request $request, User $user, ?string $roleName = null): void
    {
        if (! $request->filled('branch_id')) {
            return;
        }

        $branchId = (int) $request->input('branch_id');
        $this->branchAccess->assertCanAssignBranch($request->user(), $branchId);

        $pivotRole = $roleName ?? $user->roles()->value('name') ?? 'restaurant_staff';
        $user->branches()->sync([
            $branchId => [
                'role' => $pivotRole,
                'is_primary' => true,
                'assigned_at' => now(),
            ],
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'branch_id' => 'nullable|integer|exists:branches,id',
        ]);

        $staff = $this->staffQuery($request)->get()->map(fn ($u) => $this->withImageUrl($u));

        return response()->json(['data' => $staff]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|email|unique:users,email',
            'phone' => 'nullable|string|max:20|unique:users,phone',
            'password' => 'required|string|min:8',
            'status' => 'nullable|in:active,inactive',
            'role' => 'nullable|in:restaurant_manager,restaurant_staff',
            'branch_id' => 'nullable|integer|exists:branches,id',
        ]);

        $roleName = $validated['role'] ?? 'restaurant_staff';
        unset($validated['role'], $validated['branch_id']);
        $validated['password'] = Hash::make($validated['password']);

        $user = User::create($validated);
        $role = Role::where('name', $roleName)->first();
        if ($role) {
            $user->roles()->syncWithoutDetaching($role->id);
        }

        $this->syncBranchFromRequest($request, $user, $roleName);

        return response()->json([
            'data' => $this->withImageUrl($user->load(['roles', 'branches'])),
        ], 201);
    }

    public function show(User $user): JsonResponse
    {
        $this->assertIsRestaurantStaff($user);
        $user->load(['roles', 'branches']);

        return response()->json(['data' => $this->withImageUrl($user)]);
    }

    public function update(Request $request, User $user): JsonResponse
    {
        $this->assertIsRestaurantStaff($user);

        $previousStatus = $user->status;

        $validated = $request->validate([
            'name' => 'sometimes|string|max:255',
            'email' => 'sometimes|email|unique:users,email,'.$user->id,
            'phone' => 'sometimes|nullable|string|max:20|unique:users,phone,'.$user->id,
            'status' => 'sometimes|in:active,inactive',
            'role' => 'sometimes|in:restaurant_manager,restaurant_staff',
            'branch_id' => 'nullable|integer|exists:branches,id',
        ]);

        $roleName = $validated['role'] ?? null;
        unset($validated['role'], $validated['branch_id']);

        if ($roleName) {
            $role = Role::where('name', $roleName)->first();
            if ($role) {
                $user->roles()->sync($role->id);
            }
        }

        $user->update($validated);

        $effectiveRole = $roleName ?? $user->roles()->value('name');
        $this->syncBranchFromRequest($request, $user, $effectiveRole);

        $newStatus = $validated['status'] ?? $user->status;
        if ($newStatus === 'inactive' && $previousStatus !== 'inactive') {
            $user->tokens()->delete();
        }

        return response()->json([
            'data' => $this->withImageUrl($user->fresh()->load(['roles', 'branches'])),
        ]);
    }

    public function destroy(User $user): JsonResponse
    {
        $this->assertIsRestaurantStaff($user);

        if ($user->profile_image) {
            MediaDisk::delete($user->profile_image);
        }
        $user->delete();

        return response()->json(null, 204);
    }
}