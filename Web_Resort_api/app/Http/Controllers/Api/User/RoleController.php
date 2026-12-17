<?php

namespace App\Http\Controllers\Api\User;

use App\Http\Controllers\Controller;
use App\Models\Permission;
use App\Models\Role;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class RoleController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json([
            'data' => Role::query()
                ->with('permissions')
                ->withCount('users')
                ->orderBy('id')
                ->get(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name'         => 'required|string|unique:roles,name',
            'display_name' => 'nullable|string|max:255',
            'description'  => 'nullable|string|max:500',
        ]);
        $this->assertCanManagePlatformRoleSlug($request, $validated['name']);
        $role = Role::create($validated);
        return response()->json(['data' => $role], 201);
    }

    public function show(Role $role): JsonResponse
    {
        return response()->json(['data' => $role->load('permissions')]);
    }

    public function update(Request $request, Role $role): JsonResponse
    {
        $validated = $request->validate([
            'name'         => 'required|string|unique:roles,name,' . $role->id,
            'display_name' => 'nullable|string|max:255',
            'description'  => 'nullable|string|max:500',
        ]);
        $this->assertCanManagePlatformRoleSlug($request, $validated['name']);
        if (in_array($role->name, ['admin', 'super_admin'], true)) {
            $this->assertCanManagePlatformRoleSlug($request, $role->name);
        }
        $role->update($validated);
        return response()->json(['data' => $role]);
    }

    public function destroy(Request $request, Role $role): JsonResponse
    {
        if (in_array($role->name, ['admin', 'super_admin', 'customer'], true)) {
            $this->assertCanManagePlatformRoleSlug($request, $role->name);
        }
        $role->delete();
        return response()->json(null, 204);
    }

    private function assertCanManagePlatformRoleSlug(Request $request, string $roleName): void
    {
        if (! in_array($roleName, ['admin', 'super_admin'], true)) {
            return;
        }

        $actor = $request->user();
        if (! $actor?->isSuperAdmin()) {
            throw ValidationException::withMessages([
                'name' => ['Only a super administrator can create or change platform roles (admin / super_admin).'],
            ]);
        }
    }

    public function assignPermissions(Request $request, Role $role): JsonResponse
    {
        $request->validate(['permissions' => 'required|array', 'permissions.*' => 'exists:permissions,id']);
        $role->permissions()->syncWithoutDetaching($request->permissions);
        return response()->json(['data' => $role->load('permissions')]);
    }

    public function revokePermissions(Request $request, Role $role): JsonResponse
    {
        $request->validate(['permissions' => 'required|array', 'permissions.*' => 'exists:permissions,id']);
        $role->permissions()->detach($request->permissions);
        return response()->json(['data' => $role->load('permissions')]);
    }
}
