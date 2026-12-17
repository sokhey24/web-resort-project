<?php

namespace Tests\Feature;

use App\Models\ActivityLog;
use App\Models\Branch;
use App\Scopes\BranchScope;
use App\Models\FoodCategory;
use App\Models\MenuItem;
use App\Models\Permission;
use App\Models\Resort;
use App\Models\RestaurantTable;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class MultiTenancyRbacHardeningTest extends TestCase
{
    private Resort $resort;

    private Branch $branchA;

    private Branch $branchB;

    private RoomType $typeA;

    private RoomType $typeB;

    private Room $roomA;

    private Room $roomB;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();

        $this->resort = Resort::create(['name' => 'RBAC', 'slug' => 'rbac-'.uniqid(), 'address' => 'a', 'city' => 'c']);
        $this->branchA = Branch::create(['resort_id' => $this->resort->id, 'name' => 'A', 'address' => 'a', 'status' => 'active']);
        $this->branchB = Branch::create(['resort_id' => $this->resort->id, 'name' => 'B', 'address' => 'b', 'status' => 'active']);
        $this->typeA = RoomType::create(['resort_id' => $this->resort->id, 'branch_id' => $this->branchA->id, 'name' => 'Std A', 'base_price' => 100, 'max_occupancy' => 2]);
        $this->typeB = RoomType::create(['resort_id' => $this->resort->id, 'branch_id' => $this->branchB->id, 'name' => 'Std B', 'base_price' => 100, 'max_occupancy' => 2]);
        $this->roomA = Room::create([
            'resort_id' => $this->resort->id, 'branch_id' => $this->branchA->id, 'room_type_id' => $this->typeA->id,
            'room_number' => 'A1', 'price_per_night' => 100, 'status' => 'available',
        ]);
        $this->roomB = Room::create([
            'resort_id' => $this->resort->id, 'branch_id' => $this->branchB->id, 'room_type_id' => $this->typeB->id,
            'room_number' => 'B1', 'price_per_night' => 100, 'status' => 'available',
        ]);
    }

    private function admin(): User
    {
        $user = User::create(['name' => 'Admin', 'email' => 'admin-'.uniqid().'@example.com', 'password' => bcrypt('secret')]);
        $role = Role::firstOrCreate(['name' => 'admin'], ['display_name' => 'Admin']);
        $user->roles()->attach($role->id);

        return $user->fresh();
    }

    private function staff(Branch $branch, array $permissionNames): User
    {
        $user = User::create(['name' => 'Staff', 'email' => 'staff-'.uniqid().'@example.com', 'password' => bcrypt('secret')]);
        $role = Role::create(['name' => 'staff_'.uniqid(), 'display_name' => 'Staff']);
        foreach ($permissionNames as $name) {
            $perm = Permission::firstOrCreate(['name' => $name], ['description' => $name]);
            $role->permissions()->attach($perm->id);
        }
        $user->roles()->attach($role->id);
        $user->resorts()->attach($this->resort->id, ['role' => 'staff', 'is_primary' => true, 'assigned_at' => now()]);
        $user->branches()->attach($branch->id, ['role' => 'staff', 'is_primary' => true, 'assigned_at' => now()]);

        return $user->fresh();
    }

    public function test_staff_cannot_assign_a_room_type_from_another_branch(): void
    {
        $staff = $this->staff($this->branchA, ['resort.rooms.create', 'resort.rooms.view']);
        Sanctum::actingAs($staff);

        $this->postJson('/api/admin/rooms', [
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branchA->id,
            'room_type_id' => $this->typeB->id,
            'room_number' => 'X9',
            'status' => 'available',
        ])->assertStatus(422)
            ->assertJsonPath('errors.room_type_id.0', 'The selected room type id does not belong to the authorized branch.');
    }

    public function test_staff_cannot_order_from_a_table_on_another_branch(): void
    {
        $category = FoodCategory::create([
            'resort_id' => $this->resort->id, 'branch_id' => $this->branchB->id, 'name' => 'Mains', 'status' => 'active',
        ]);
        $item = MenuItem::create([
            'food_category_id' => $category->id, 'name' => 'Soup', 'price' => 5, 'is_available' => true, 'status' => 'active',
        ]);
        $tableB = RestaurantTable::create([
            'resort_id' => $this->resort->id, 'branch_id' => $this->branchB->id,
            'table_number' => 'T-B', 'capacity' => 4, 'status' => 'available',
        ]);

        $staff = $this->staff($this->branchA, ['restaurant.orders.create']);
        Sanctum::actingAs($staff);

        $this->postJson('/api/admin/food-orders', [
            'table_id' => $tableB->id,
            'items' => [['menu_item_id' => $item->id, 'quantity' => 1]],
        ])->assertStatus(422)
            ->assertJsonPath('errors.table_id.0', 'The selected table id does not belong to the authorized branch.');
    }

    public function test_permission_change_invalidates_the_issued_access_token(): void
    {
        $admin = $this->admin();
        $staff = $this->staff($this->branchA, ['resort.rooms.view']);
        $adminToken = $admin->issueAccessToken('admin')->plainTextToken;
        $token = $staff->issueAccessToken('test')->plainTextToken;

        $this->withToken($token)->getJson('/api/admin/rooms')->assertOk();

        $this->app['auth']->forgetGuards();

        $perm = Permission::where('name', 'resort.rooms.view')->first();
        $this->withToken($adminToken)->putJson("/api/admin/users/{$staff->id}/permissions", [
            'permissions' => [['permission_id' => $perm->id, 'effect' => 'deny']],
        ])->assertOk();

        $this->assertSame(2, (int) $staff->fresh()->token_version);
        $this->assertNull(Cache::get($staff->permissionCacheKey()));

        $this->app['auth']->forgetGuards();

        $this->withToken($token)->getJson('/api/admin/rooms')
            ->assertUnauthorized()
            ->assertJsonPath('message', 'Security credentials have changed. Please log in again.')
            ->assertJsonPath('code', 'token_version');
    }

    public function test_branch_reassignment_also_bumps_token_version(): void
    {
        $admin = $this->admin();
        $staff = $this->staff($this->branchA, ['admin.users.update']);
        Sanctum::actingAs($admin);

        $this->putJson("/api/admin/users/{$staff->id}/branches", [
            'branches' => [['branch_id' => $this->branchB->id, 'is_primary' => true]],
        ])->assertOk();

        $this->assertSame(2, (int) $staff->fresh()->token_version);
    }

    public function test_permission_snapshot_is_cached_across_repeated_room_index_calls(): void
    {
        $staff = $this->staff($this->branchA, ['resort.rooms.view']);
        Sanctum::actingAs($staff);

        $this->getJson('/api/admin/rooms')->assertOk();
        $this->assertNotNull(Cache::get($staff->permissionCacheKey()));

        $this->getJson('/api/admin/rooms')->assertOk();
        $this->assertSame(
            $staff->cachedPermissionSnapshot(),
            Cache::get($staff->permissionCacheKey())
        );
    }

    public function test_bulk_status_mixing_two_branches_is_aborted(): void
    {
        $admin = $this->admin();
        Sanctum::actingAs($admin);

        $this->putJson('/api/admin/rooms/bulk-status', [
            'ids' => [$this->roomA->id, $this->roomB->id],
            'status' => 'maintenance',
        ])->assertForbidden()
            ->assertJsonPath('message', 'Unauthorized: Cross-branch bulk operation detected.');

        $this->assertSame('available', $this->roomA->fresh()->status);
        $this->assertSame('available', $this->roomB->fresh()->status);
    }

    public function test_bulk_status_same_branch_succeeds(): void
    {
        $admin = $this->admin();
        Sanctum::actingAs($admin);

        $this->putJson('/api/admin/rooms/bulk-status', [
            'ids' => [$this->roomA->id],
            'status' => 'maintenance',
        ])->assertOk()->assertJsonPath('data.updated', 1);

        $this->assertSame('maintenance', $this->roomA->fresh()->status);
    }

    public function test_global_scope_hides_other_branches_from_operational_staff(): void
    {
        $staff = $this->staff($this->branchA, ['resort.rooms.view']);
        Sanctum::actingAs($staff);

        $ids = collect($this->getJson('/api/admin/rooms?per_page=50')->assertOk()->json('data'))->pluck('id');
        $this->assertTrue($ids->contains($this->roomA->id));
        $this->assertFalse($ids->contains($this->roomB->id));
        $this->assertFalse(Room::query()->whereKey($this->roomB->id)->exists());
        $this->assertTrue(Room::withoutGlobalScope(BranchScope::class)->whereKey($this->roomB->id)->exists());
    }

    public function test_super_admin_can_be_created_without_a_branch(): void
    {
        $super = User::create(['name' => 'Super', 'email' => 'super-global-'.uniqid().'@example.com', 'password' => bcrypt('secret')]);
        $super->roles()->attach(Role::firstOrCreate(['name' => 'super_admin'], ['display_name' => 'Super Admin'])->id);
        Sanctum::actingAs($super);
        $email = 'global-super-'.uniqid().'@example.com';

        $this->postJson('/api/admin/users', [
            'name' => 'Global Super',
            'email' => $email,
            'password' => 'password123',
            'role' => 'super_admin',
        ])->assertCreated();

        $this->assertTrue(User::where('email', $email)->exists());
        $this->assertFalse(User::where('email', $email)->first()->branches()->exists());
    }

    public function test_creating_staff_requires_a_branch_assignment(): void
    {
        $admin = $this->admin();
        Role::firstOrCreate(['name' => 'resort_staff'], ['display_name' => 'Resort Staff']);
        Sanctum::actingAs($admin);

        $this->postJson('/api/admin/users', [
            'name' => 'No Branch',
            'email' => 'nobranch-'.uniqid().'@example.com',
            'password' => 'password123',
            'role' => 'resort_staff',
        ])->assertStatus(422)
            ->assertJsonValidationErrors('branch_id');
    }

    public function test_creating_staff_persists_primary_branch_on_the_pivot(): void
    {
        $admin = $this->admin();
        Role::firstOrCreate(['name' => 'resort_staff'], ['display_name' => 'Resort Staff']);
        Sanctum::actingAs($admin);
        $email = 'assigned-'.uniqid().'@example.com';

        $id = $this->postJson('/api/admin/users', [
            'name' => 'Branch Staff',
            'email' => $email,
            'password' => 'password123',
            'role' => 'resort_staff',
            'branch_id' => $this->branchA->id,
        ])->assertCreated()
            ->json('data.id');

        $user = User::find($id);
        $this->assertNotNull($user);
        $this->assertTrue($user->branches()->where('branches.id', $this->branchA->id)->wherePivot('is_primary', true)->exists());
        $this->assertSame('resort_staff', $user->branches()->first()?->pivot?->role);
        $this->assertTrue($user->resorts()->where('resorts.id', $this->resort->id)->exists());
    }

    public function test_updating_staff_branch_syncs_pivot_and_bumps_token_version(): void
    {
        $admin = $this->admin();
        $staff = $this->staff($this->branchA, ['admin.users.update']);
        Sanctum::actingAs($admin);

        $this->putJson("/api/admin/users/{$staff->id}", [
            'branch_id' => $this->branchB->id,
        ])->assertOk();

        $staff = $staff->fresh();
        $this->assertSame(2, (int) $staff->token_version);
        $this->assertTrue($staff->branches()->where('branches.id', $this->branchB->id)->wherePivot('is_primary', true)->exists());
        $this->assertFalse($staff->branches()->where('branches.id', $this->branchA->id)->exists());
    }

    public function test_branch_manager_cannot_list_or_update_other_branch_employees(): void
    {
        $managerA = $this->staff($this->branchA, ['admin.users.view', 'admin.users.update']);
        $staffA = $this->staff($this->branchA, ['resort.rooms.view']);
        $staffB = $this->staff($this->branchB, ['resort.rooms.view']);
        Sanctum::actingAs($managerA);

        $ids = collect($this->getJson('/api/admin/users')->assertOk()->json('data'))->pluck('id');
        $this->assertTrue($ids->contains($staffA->id));
        $this->assertTrue($ids->contains($managerA->id));
        $this->assertFalse($ids->contains($staffB->id));

        $this->getJson("/api/admin/users/{$staffB->id}")->assertForbidden();
        $this->putJson("/api/admin/users/{$staffB->id}", ['name' => 'Hijacked'])->assertForbidden();
        $this->assertSame('Staff', $staffB->fresh()->name);
    }

    public function test_branch_manager_cannot_assign_staff_to_another_branch(): void
    {
        $managerA = $this->staff($this->branchA, ['admin.users.create']);
        Role::firstOrCreate(['name' => 'resort_staff'], ['display_name' => 'Resort Staff']);
        Sanctum::actingAs($managerA);

        $email = 'cross-'.uniqid().'@example.com';
        $this->postJson('/api/admin/users', [
            'name' => 'Cross Branch',
            'email' => $email,
            'password' => 'password123',
            'role' => 'resort_staff',
            'branch_id' => $this->branchB->id,
        ])->assertForbidden();

        $this->assertDatabaseMissing('users', ['email' => $email]);
    }

    public function test_admin_user_directory_includes_both_branches(): void
    {
        $admin = $this->admin();
        $staffA = $this->staff($this->branchA, ['resort.rooms.view']);
        $staffB = $this->staff($this->branchB, ['resort.rooms.view']);
        Sanctum::actingAs($admin);

        $ids = collect($this->getJson('/api/admin/users')->assertOk()->json('data'))->pluck('id');
        $this->assertTrue($ids->contains($staffA->id));
        $this->assertTrue($ids->contains($staffB->id));
    }

    public function test_branch_assigned_platform_admin_only_sees_own_branch_users(): void
    {
        $branchAdmin = $this->admin();
        $branchAdmin->branches()->attach($this->branchA->id, [
            'role' => 'admin',
            'is_primary' => true,
            'assigned_at' => now(),
        ]);
        $staffA = $this->staff($this->branchA, ['resort.rooms.view']);
        $staffB = $this->staff($this->branchB, ['resort.rooms.view']);
        Sanctum::actingAs($branchAdmin->fresh());

        $ids = collect($this->getJson('/api/admin/users')->assertOk()->json('data'))->pluck('id');
        $this->assertTrue($ids->contains($staffA->id));
        $this->assertTrue($ids->contains($branchAdmin->id));
        $this->assertFalse($ids->contains($staffB->id));

        $this->getJson("/api/admin/users?branch_id={$this->branchB->id}")->assertForbidden();
    }

    public function test_branch_admin_role_requires_branch_assignment(): void
    {
        $super = User::create(['name' => 'Super', 'email' => 'super-branch-'.uniqid().'@example.com', 'password' => bcrypt('secret')]);
        $super->roles()->attach(Role::firstOrCreate(['name' => 'super_admin'], ['display_name' => 'Super Admin'])->id);
        Role::firstOrCreate(['name' => 'admin'], ['display_name' => 'Branch Admin']);
        Sanctum::actingAs($super);

        $email = 'branch-admin-'.uniqid().'@example.com';
        $this->postJson('/api/admin/users', [
            'name' => 'Branch Admin',
            'email' => $email,
            'password' => 'password123',
            'role' => 'admin',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['branch_id']);

        $this->postJson('/api/admin/users', [
            'name' => 'Branch Admin',
            'email' => $email,
            'password' => 'password123',
            'role' => 'admin',
            'branch_id' => $this->branchA->id,
        ])->assertCreated();

        $user = User::where('email', $email)->first();
        $this->assertTrue($user->branches()->where('branches.id', $this->branchA->id)->exists());
    }

    public function test_non_super_admin_cannot_assign_admin_role(): void
    {
        $manager = $this->staff($this->branchA, ['admin.users.create']);
        Role::firstOrCreate(['name' => 'admin'], ['display_name' => 'Branch Admin']);
        Sanctum::actingAs($manager);

        $this->postJson('/api/admin/users', [
            'name' => 'Nope',
            'email' => 'nope-'.uniqid().'@example.com',
            'password' => 'password123',
            'role' => 'admin',
            'branch_id' => $this->branchA->id,
        ])->assertForbidden();
    }

    public function test_super_admin_sees_all_branches_and_can_filter_users(): void
    {
        $super = User::create(['name' => 'Super', 'email' => 'super-'.uniqid().'@example.com', 'password' => bcrypt('secret')]);
        $super->roles()->attach(Role::firstOrCreate(['name' => 'super_admin'], ['display_name' => 'Super Admin'])->id);
        $staffA = $this->staff($this->branchA, ['resort.rooms.view']);
        $staffB = $this->staff($this->branchB, ['resort.rooms.view']);
        Sanctum::actingAs($super);

        $ids = collect($this->getJson('/api/admin/users')->assertOk()->json('data'))->pluck('id');
        $this->assertTrue($ids->contains($staffA->id));
        $this->assertTrue($ids->contains($staffB->id));

        $filtered = collect($this->getJson("/api/admin/users?branch_id={$this->branchB->id}")->assertOk()->json('data'))->pluck('id');
        $this->assertFalse($filtered->contains($staffA->id));
        $this->assertTrue($filtered->contains($staffB->id));
    }

    public function test_admin_password_reset_kills_sessions_and_accepts_the_new_password(): void
    {
        $admin = $this->admin();
        $staff = $this->staff($this->branchA, ['resort.rooms.view']);
        $adminToken = $admin->issueAccessToken('admin')->plainTextToken;
        $staffToken = $staff->issueAccessToken('staff')->plainTextToken;

        $this->withToken($staffToken)->getJson('/api/admin/rooms')->assertOk();

        $this->app['auth']->forgetGuards();

        $this->withToken($adminToken)->postJson("/api/admin/users/{$staff->id}/reset-password", [
            'password' => 'NewPassword123!',
            'password_confirmation' => 'NewPassword123!',
        ])->assertOk()
            ->assertJsonPath('message', 'Password has been reset successfully. All previous active sessions have been terminated.');

        $staff = $staff->fresh();
        $this->assertSame(2, (int) $staff->token_version);
        $this->assertSame(0, $staff->tokens()->count());
        $this->assertTrue(Hash::check('NewPassword123!', $staff->password));
        $this->assertFalse(Hash::check('secret', $staff->password));
        $this->assertTrue(
            ActivityLog::query()
                ->where('action', 'password.reset')
                ->where('model_id', $staff->id)
                ->where('user_id', $admin->id)
                ->exists()
        );

        $this->app['auth']->forgetGuards();
        $this->withToken($staffToken)->getJson('/api/admin/rooms')->assertUnauthorized();

        $this->app['auth']->forgetGuards();
        $this->postJson('/api/auth/login', [
            'email' => $staff->email,
            'password' => 'secret',
        ])->assertUnauthorized();

        $this->postJson('/api/auth/login', [
            'email' => $staff->email,
            'password' => 'NewPassword123!',
        ])->assertOk()->assertJsonStructure(['access_token']);
    }

    public function test_cannot_reset_own_password_via_admin_endpoint(): void
    {
        $admin = $this->admin();
        Sanctum::actingAs($admin);

        $this->postJson("/api/admin/users/{$admin->id}/reset-password", [
            'password' => 'NewPassword123!',
            'password_confirmation' => 'NewPassword123!',
        ])->assertStatus(422)
            ->assertJsonPath('message', 'Use profile settings to change your own password.');
    }

    public function test_branch_manager_cannot_reset_password_for_another_branch(): void
    {
        $managerA = $this->staff($this->branchA, ['admin.users.update']);
        $staffB = $this->staff($this->branchB, ['resort.rooms.view']);
        Sanctum::actingAs($managerA);

        $this->postJson("/api/admin/users/{$staffB->id}/reset-password", [
            'password' => 'NewPassword123!',
            'password_confirmation' => 'NewPassword123!',
        ])->assertForbidden()
            ->assertJsonPath('message', 'Unauthorized to reset credentials for staff in another branch.');

        $this->assertTrue(Hash::check('secret', $staffB->fresh()->password));
    }
}
