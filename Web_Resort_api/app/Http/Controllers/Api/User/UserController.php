<?php

namespace App\Http\Controllers\Api\User;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Branch;
use App\Models\Role;
use App\Models\User;
use App\Services\BranchAccessService;
use App\Support\MediaDisk;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class UserController extends Controller
{
    public function __construct(private BranchAccessService $branchAccess) {}

    private function withImageUrl(User $user): array
    {
        $data = $user->toArray();
        $data['profile_image_url'] = $user->profile_image
            ? MediaDisk::url($user->profile_image)
            : null;
        return $data;
    }

    public function index(Request $request): JsonResponse
    {
        $query = User::with(['roles', 'branches', 'roles.permissions']);

        $this->branchAccess->applyUserDirectoryScope($query, $request->user());

        if ($request->filled('branch_id') && $request->branch_id !== 'all') {
            $branchId = (int) $request->branch_id;
            $this->branchAccess->assertBranchAccessible($request->user(), $branchId);
            $query->whereHas('branches', fn ($b) => $b->where('branches.id', $branchId));
        }

        if ($request->filled('roles')) {
            $roleList = array_values(array_filter(array_map('trim', explode(',', (string) $request->roles))));
            if ($roleList !== []) {
                $query->whereHas('roles', fn ($r) => $r->whereIn('name', $roleList));
            } else {
                $query->whereRaw('1 = 0');
            }
        }

        if ($request->filled('exclude_roles')) {
            $excluded = array_values(array_filter(array_map('trim', explode(',', (string) $request->exclude_roles))));
            if ($excluded !== []) {
                $query->whereDoesntHave('roles', fn ($r) => $r->whereIn('name', $excluded));
            }
        }

        if ($request->filled('exclude_user_id')) {
            $query->where('users.id', '!=', (int) $request->exclude_user_id);
        }

        if ($search = $request->query('search')) {
            $term = trim((string) $search);
            if ($term !== '') {
                $like = '%'.$term.'%';
                $query->where(function ($q) use ($like) {
                    $q->where('name', 'like', $like)
                        ->orWhere('email', 'like', $like)
                        ->orWhere('phone', 'like', $like);
                });
            }
        }

        if ($date = $request->query('date')) {
            $query->whereDate('created_at', $date);
        } elseif ($month = $request->query('month')) {
            $query->whereMonth('created_at', $month)
              ->whereYear('created_at', $request->query('year', now()->year));
        } elseif ($year = $request->query('year')) {
            $query->whereYear('created_at', $year);
        }

        if ($request->has('page') || $request->filled('per_page')) {
            $perPage = (int) $request->input('per_page', 15);
            $perPage = min(max($perPage, 1), 100);

            $paginator = $query
                ->orderByDesc('users.id')
                ->paginate($perPage);

            $paginator->getCollection()->transform(fn (User $u) => $this->withImageUrl($u));

            return response()->json($paginator);
        }

        $users = $query->orderByDesc('users.id')->get()->map(fn ($u) => $this->withImageUrl($u));

        return response()->json(['data' => $users]);
    }

    /**
     * Lightweight staff picker — id, name, email only (audit filters, dropdowns).
     */
    public function lookup(Request $request): JsonResponse
    {
        $query = User::query()
            ->select(['id', 'name', 'email'])
            ->whereDoesntHave('roles', fn ($r) => $r->where('name', 'customer'));

        $this->branchAccess->applyUserDirectoryScope($query, $request->user());

        if ($request->filled('branch_id') && $request->branch_id !== 'all') {
            $branchId = (int) $request->branch_id;
            $this->branchAccess->assertBranchAccessible($request->user(), $branchId);
            $query->whereHas('branches', fn ($b) => $b->where('branches.id', $branchId));
        }

        if ($search = $request->query('search')) {
            $term = trim((string) $search);
            if ($term !== '') {
                $like = '%'.$term.'%';
                $query->where(function ($q) use ($like) {
                    $q->where('name', 'like', $like)->orWhere('email', 'like', $like);
                });
            }
        }

        $limit = min(500, max(1, (int) $request->input('limit', 250)));

        $users = $query->orderBy('name')->limit($limit)->get();

        return response()->json(['data' => $users]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate($this->storeRules($request));

        $roleName = $validated['role'];
        $request->user()?->assertCanAssignRole($roleName);
        if (in_array($roleName, ['customer', 'guest'], true)) {
            throw ValidationException::withMessages([
                'role' => ['Guest accounts are created on the resort website. Assign a staff or manager role here.'],
            ]);
        }

        $existing = User::whereRaw('LOWER(email) = ?', [strtolower(trim($validated['email']))])->first();
        if ($existing) {
            if (! $existing->hasOnlyGuestRoles()) {
                throw ValidationException::withMessages([
                    'email' => ['This email is already used by a staff or admin account.'],
                ]);
            }

            $user = $this->promoteGuestToStaff($request, $existing, $validated);

            return response()->json([
                'data' => $this->withImageUrl($user),
                'promoted_from_guest' => true,
                'message' => 'Existing guest account was granted staff access for the management panel.',
            ], 201);
        }

        $user = DB::transaction(function () use ($request, $validated, $roleName) {
            $branchIds = $this->requestedBranchIds($request);

            foreach ($branchIds as $id) {
                $this->branchAccess->assertCanAssignBranch($request->user(), $id);
            }

            $loginOtpRequired = (bool) ($validated['login_otp_required'] ?? false);

            $user = User::create([
                'name' => $validated['name'],
                'email' => $validated['email'],
                'phone' => $validated['phone'] ?? null,
                'password' => Hash::make($validated['password']),
                'status' => $validated['status'] ?? 'active',
                'login_otp_required' => $loginOtpRequired,
                'email_verified_at' => $loginOtpRequired ? null : now(),
            ]);

            $role = Role::where('name', $roleName)->firstOrFail();
            $user->roles()->syncWithoutDetaching([$role->id]);

            if ($branchIds !== []) {
                $this->persistBranchAssignments($request->user(), $user, $branchIds, $roleName);
            }

            $user->bumpTokenVersion();

            return $user->load(['roles', 'branches', 'roles.permissions']);
        });

        return response()->json(['data' => $this->withImageUrl($user)], 201);
    }

    private function promoteGuestToStaff(Request $request, User $user, array $validated): User
    {
        $roleName = $validated['role'];
        $request->user()?->assertCanAssignRole($roleName);
        $branchIds = $this->requestedBranchIds($request);

        foreach ($branchIds as $id) {
            $this->branchAccess->assertCanAssignBranch($request->user(), $id);
        }

        return DB::transaction(function () use ($request, $user, $validated, $roleName, $branchIds) {
            $loginOtpRequired = (bool) ($validated['login_otp_required'] ?? $user->login_otp_required);

            $user->update([
                'name' => $validated['name'],
                'phone' => $validated['phone'] ?? $user->phone,
                'password' => Hash::make($validated['password']),
                'status' => $validated['status'] ?? $user->status ?? 'active',
                'login_otp_required' => $loginOtpRequired,
                'email_verified_at' => $loginOtpRequired ? ($user->email_verified_at) : ($user->email_verified_at ?? now()),
            ]);

            $role = Role::where('name', $roleName)->firstOrFail();
            $user->roles()->syncWithoutDetaching([$role->id]);

            if ($branchIds !== []) {
                $this->persistBranchAssignments($request->user(), $user, $branchIds, $roleName);
            }

            $user->bumpTokenVersion();

            return $user->fresh(['roles', 'branches', 'roles.permissions']);
        });
    }

    public function show(Request $request, User $user): JsonResponse
    {
        $this->branchAccess->assertUserManageable($request->user(), $user);
        $user->load(['roles', 'branches', 'roles.permissions']);
        return response()->json(['data' => $this->withImageUrl($user)]);
    }

    public function update(Request $request, User $user): JsonResponse
    {
        $this->branchAccess->assertUserManageable($request->user(), $user);

        $roleName = $request->input('role');
        $effectiveRole = $roleName ?? $user->roles()->value('name');
        $validated = $request->validate($this->updateRules($request, $user, $effectiveRole));

        $previousStatus = $user->status;
        $previousRoleName = $user->roles()->value('name');

        $user = DB::transaction(function () use ($request, $user, $validated, $roleName, $effectiveRole, $previousStatus, $previousRoleName) {
            if (isset($validated['password'])) {
                $validated['password'] = Hash::make($validated['password']);
            }

            if ($request->hasFile('profile_image')) {
                $request->validate(['profile_image' => 'image|mimes:jpg,jpeg,png|max:2048']);
                if ($user->profile_image) {
                    MediaDisk::delete($user->profile_image);
                }
                $validated['profile_image'] = $request->file('profile_image')->store('profile_images', MediaDisk::DISK);
            }

            unset($validated['role'], $validated['branch_id'], $validated['branch_ids']);

            if (array_key_exists('gender', $validated)) {
                if ($validated['gender'] === '' || $validated['gender'] === null) {
                    $validated['gender'] = null;
                } elseif ($validated['gender'] === 'prefer_not_to_say') {
                    $validated['gender'] = 'other';
                }
            }

            $passwordChanged = array_key_exists('password', $validated);

            if (array_key_exists('login_otp_required', $validated)) {
                if (! $validated['login_otp_required'] && ! $user->hasVerifiedEmail()) {
                    $validated['email_verified_at'] = now();
                }
            }

            $user->update($validated);

            $roleChanged = false;
            if ($roleName) {
                $request->user()?->assertCanAssignRole($roleName);
                $role = Role::where('name', $roleName)->firstOrFail();
                $user->roles()->sync([$role->id]);
                $roleChanged = true;
            }

            $branchesChanged = $this->persistRequestedBranches($request, $user, $effectiveRole);

            $newStatus = $validated['status'] ?? $user->status;
            $becameInactive = $newStatus === 'inactive' && $previousStatus !== 'inactive';
            $becameBanned = $newStatus === 'banned' && $previousStatus !== 'banned';
            $roleDemoted = $roleChanged
                && $roleName
                && $previousRoleName
                && $roleName !== $previousRoleName
                && $this->isRoleDemotion($previousRoleName, $roleName);

            if ($passwordChanged) {
                $user->revokeAllSessions();
            } elseif ($becameInactive || $becameBanned || $roleDemoted) {
                $user->revokeAllSessions();
            } elseif ($roleChanged || $branchesChanged) {
                $user->bumpTokenVersion();
            }

            return $user->fresh()->load(['roles', 'branches', 'roles.permissions']);
        });

        return response()->json(['data' => $this->withImageUrl($user)]);
    }

    public function syncBranches(Request $request, User $user): JsonResponse
    {
        $this->branchAccess->assertUserManageable($request->user(), $user);

        $validated = $request->validate([
            'branches' => 'required|array|min:1',
            'branches.*.branch_id' => 'required|integer|exists:branches,id',
            'branches.*.role' => 'nullable|string|max:64',
            'branches.*.is_primary' => 'nullable|boolean',
        ]);

        $user = DB::transaction(function () use ($request, $user, $validated) {
            $ids = [];
            $sync = [];
            foreach ($validated['branches'] as $index => $row) {
                $branchId = (int) $row['branch_id'];
                $this->branchAccess->assertCanAssignBranch($request->user(), $branchId);
                $ids[] = $branchId;
                $sync[$branchId] = [
                    'role' => $row['role'] ?? $user->roles()->value('name') ?? 'staff',
                    'is_primary' => array_key_exists('is_primary', $row)
                        ? (bool) $row['is_primary']
                        : $index === 0,
                    'assigned_at' => now(),
                ];
            }

            $user->branches()->sync($sync);
            $this->syncResortsFromBranches($user, $ids, $user->roles()->value('name') ?? 'staff');
            $user->bumpTokenVersion();

            return $user->fresh()->load(['roles', 'branches']);
        });

        return response()->json(['data' => $this->withImageUrl($user)]);
    }

    public function assignRole(Request $request, User $user): JsonResponse
    {
        $this->branchAccess->assertUserManageable($request->user(), $user);
        $request->validate(['role' => 'required|string|exists:roles,name']);
        $request->user()?->assertCanAssignRole($request->role);
        $role = Role::where('name', $request->role)->firstOrFail();
        $user->roles()->sync([$role->id]);
        $user->bumpTokenVersion();
        return response()->json(['data' => $this->withImageUrl($user->fresh()->load('roles'))]);
    }

    public function resetPassword(Request $request, User $user): JsonResponse
    {
        $currentUser = $request->user();

        if (! $currentUser?->hasPermission('admin.users.update')) {
            return response()->json([
                'message' => 'Forbidden. You do not have permission to reset user passwords.',
            ], 403);
        }

        if ($currentUser->id === $user->id) {
            return response()->json(['message' => 'Use profile settings to change your own password.'], 422);
        }

        if (! $currentUser->isAdmin()) {
            $targetBranchIds = $this->branchAccess->assignedBranchIds($user);
            $managerBranchIds = $this->branchAccess->assignedBranchIds($currentUser);

            if ($targetBranchIds === [] || $managerBranchIds === [] || array_intersect($targetBranchIds, $managerBranchIds) === []) {
                return response()->json([
                    'message' => 'Unauthorized to reset credentials for staff in another branch.',
                ], 403);
            }
        }

        $validated = $request->validate([
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        DB::transaction(function () use ($request, $user, $validated, $currentUser) {
            $user->update([
                'password' => Hash::make($validated['password']),
            ]);
            $user->revokeAllSessions();

            Log::info("Admin Password Reset: User ID {$user->id} ({$user->email}) reset by Admin ID {$currentUser->id} ({$currentUser->email}) at ".now());

            ActivityLog::create([
                'user_id' => $currentUser->id,
                'action' => 'password.reset',
                'model_type' => User::class,
                'model_id' => $user->id,
                'description' => "Admin reset password for {$user->email}",
                'ip_address' => $request->ip(),
            ]);
        });

        return response()->json([
            'message' => 'Password has been reset successfully. All previous active sessions have been terminated.',
        ]);
    }

    public function destroy(Request $request, User $user): JsonResponse
    {
        $this->branchAccess->assertUserManageable($request->user(), $user);

        if ($user->id === $request->user()?->id) {
            return response()->json([
                'message' => 'You cannot delete your own active administrator account.',
            ], 422);
        }

        if ($user->payments()->where('status', 'paid')->exists()
            || $user->bookings()->whereIn('status', ['confirmed', 'checked_in'])->exists()) {
            throw ValidationException::withMessages([
                'user' => ['Cannot delete user with active bookings or settled payments. Anonymize user instead.'],
            ]);
        }

        if ($user->profile_image) {
            MediaDisk::delete($user->profile_image);
        }

        $user->tokens()->delete();

        // Soft-delete keeps the row (and financial FKs) while removing login access.
        $user->delete();

        return response()->json(null, 204);
    }

    /**
     * @return array<string, mixed>
     */
    private function storeRules(Request $request): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email', 'max:255', 'unique:users,email'],
            'phone' => ['nullable', 'string', 'max:30', 'unique:users,phone'],
            'password' => ['required', 'string', 'min:8'],
            'role' => ['required', 'string', 'exists:roles,name'],
            'status' => ['nullable', 'string', 'in:active,inactive,banned'],
            'login_otp_required' => ['nullable', 'boolean'],
            'branch_id' => [
                Rule::requiredIf(fn () => $this->roleRequiresBranch($request->input('role')) && ! $request->filled('branch_ids')),
                'nullable',
                'integer',
                'exists:branches,id',
            ],
            'branch_ids' => ['nullable', 'array'],
            'branch_ids.*' => ['integer', 'exists:branches,id'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function updateRules(Request $request, User $existing, ?string $roleName): array
    {
        $branchRequired = $this->branchAssignmentRequired($request, $existing, $roleName);

        return [
            'name' => ['sometimes', 'string', 'max:255'],
            'email' => ['sometimes', 'string', 'email', 'max:255', 'unique:users,email,'.$existing->id],
            'phone' => ['sometimes', 'nullable', 'string', 'max:30', 'unique:users,phone,'.$existing->id],
            'password' => ['sometimes', 'string', 'min:8'],
            'role' => ['sometimes', 'nullable', 'string', 'exists:roles,name'],
            'status' => ['sometimes', 'nullable', 'string', 'in:active,inactive'],
            'login_otp_required' => ['sometimes', 'boolean'],
            'gender' => ['sometimes', 'nullable', 'string', 'in:male,female,other,prefer_not_to_say'],
            'branch_id' => [
                Rule::requiredIf(fn () => $branchRequired && ! $request->filled('branch_ids')),
                'nullable',
                'integer',
                'exists:branches,id',
            ],
            'branch_ids' => ['nullable', 'array'],
            'branch_ids.*' => ['integer', 'exists:branches,id'],
        ];
    }

    private function roleRequiresBranch(?string $roleName): bool
    {
        if (in_array($roleName, ['super_admin', 'customer', 'guest'], true)) {
            return false;
        }

        return true;
    }

    /**
     * Heuristic rank for session revocation when a user's role is lowered.
     *
     * @var array<string, int>
     */
    private const ROLE_RANK = [
        'admin' => 100,
        'super_admin' => 100,
        'resort_manager' => 80,
        'restaurant_manager' => 80,
        'resort_staff' => 50,
        'restaurant_staff' => 50,
        'customer' => 10,
    ];

    private function isRoleDemotion(string $fromRole, string $toRole): bool
    {
        $from = self::ROLE_RANK[$fromRole] ?? 40;
        $to = self::ROLE_RANK[$toRole] ?? 40;

        return $to < $from;
    }

    private function branchAssignmentRequired(Request $request, User $existing, ?string $roleName): bool
    {
        if ($roleName === 'super_admin' || $existing->isCustomer()) {
            return false;
        }

        if ($roleName === 'admin' || $this->roleRequiresBranch($roleName)) {
            return true;
        }

        if ($request->exists('branch_id') || $request->exists('branch_ids')) {
            return true;
        }

        return ! $existing->branches()->exists();
    }

    /**
     * @return int[]
     */
    private function requestedBranchIds(Request $request): array
    {
        if ($request->filled('branch_ids')) {
            return array_values(array_unique(array_map('intval', (array) $request->input('branch_ids', []))));
        }

        if ($request->filled('branch_id')) {
            return [(int) $request->input('branch_id')];
        }

        return [];
    }

    private function persistRequestedBranches(Request $request, User $user, ?string $roleName): bool
    {
        $ids = $this->requestedBranchIds($request);
        if ($ids === []) {
            return false;
        }

        return $this->persistBranchAssignments($request->user(), $user, $ids, $roleName);
    }

    /**
     * @param  int[]  $branchIds
     */
    private function persistBranchAssignments(?User $actor, User $user, array $branchIds, ?string $pivotRole): bool
    {
        $previousIds = $user->branches()->pluck('branches.id')->map(fn ($id) => (int) $id)->sort()->values()->all();
        $previousPrimary = (int) ($user->branches()->wherePivot('is_primary', true)->value('branches.id') ?? 0);

        foreach ($branchIds as $id) {
            $this->branchAccess->assertCanAssignBranch($actor, (int) $id);
        }

        $role = $pivotRole ?? $user->roles()->value('name') ?? 'staff';
        $sync = [];
        foreach (array_values($branchIds) as $index => $id) {
            $sync[(int) $id] = [
                'is_primary' => $index === 0,
                'role' => $role,
                'assigned_at' => now(),
            ];
        }

        $user->branches()->sync($sync);
        $this->syncResortsFromBranches($user, $branchIds, $role);

        $nextIds = collect($branchIds)->map(fn ($id) => (int) $id)->unique()->sort()->values()->all();
        $nextPrimary = (int) ($branchIds[0] ?? 0);

        return $previousIds !== $nextIds || $previousPrimary !== $nextPrimary;
    }

    /**
     * Keep user_resort in sync so assigned staff are not treated as website guests.
     *
     * @param  int[]  $branchIds
     */
    private function syncResortsFromBranches(User $user, array $branchIds, string $role): void
    {
        if ($branchIds === []) {
            return;
        }

        $resortIds = Branch::query()
            ->whereIn('id', $branchIds)
            ->pluck('resort_id')
            ->filter()
            ->unique()
            ->values()
            ->all();

        if ($resortIds === []) {
            return;
        }

        $sync = [];
        foreach ($resortIds as $index => $resortId) {
            $sync[(int) $resortId] = [
                'role' => $role,
                'is_primary' => $index === 0,
                'assigned_at' => now(),
            ];
        }

        $user->resorts()->syncWithoutDetaching($sync);
    }
}
