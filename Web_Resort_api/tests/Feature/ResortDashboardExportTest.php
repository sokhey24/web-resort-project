<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Permission;
use App\Models\Resort;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ResortDashboardExportTest extends TestCase
{
    private Resort $resort;

    private Branch $branchA;

    private Branch $branchB;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();

        $this->resort = Resort::create([
            'name' => 'Export Resort',
            'slug' => 'export-'.uniqid(),
            'address' => 'a',
            'city' => 'c',
        ]);
        $this->branchA = Branch::create([
            'resort_id' => $this->resort->id,
            'name' => 'Branch Alpha',
            'address' => 'a',
            'status' => 'active',
        ]);
        $this->branchB = Branch::create([
            'resort_id' => $this->resort->id,
            'name' => 'Branch Beta',
            'address' => 'b',
            'status' => 'active',
        ]);

        $typeA = RoomType::create([
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branchA->id,
            'name' => 'Std',
            'base_price' => 100,
            'max_occupancy' => 2,
        ]);
        Room::create([
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branchA->id,
            'room_type_id' => $typeA->id,
            'room_number' => '101',
            'price_per_night' => 100,
            'status' => 'available',
        ]);
        Room::create([
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branchA->id,
            'room_type_id' => $typeA->id,
            'room_number' => '102',
            'price_per_night' => 100,
            'status' => 'occupied',
        ]);
    }

    private function dashboardUser(Branch $branch, array $permissionNames): User
    {
        $user = User::create([
            'name' => 'Dashboard Staff',
            'email' => 'dash-'.uniqid().'@example.com',
            'password' => bcrypt('secret'),
        ]);
        $role = Role::create(['name' => 'dash_'.uniqid(), 'display_name' => 'Dashboard']);
        foreach ($permissionNames as $name) {
            $perm = Permission::firstOrCreate(['name' => $name], ['description' => $name]);
            $role->permissions()->attach($perm->id);
        }
        $user->roles()->attach($role->id);
        $user->resorts()->attach($this->resort->id, ['role' => 'staff', 'is_primary' => true, 'assigned_at' => now()]);
        $user->branches()->attach($branch->id, ['role' => 'staff', 'is_primary' => true, 'assigned_at' => now()]);

        return $user->fresh();
    }

    public function test_authorized_user_receives_export_with_dashboard_kpis(): void
    {
        $user = $this->dashboardUser($this->branchA, ['resort.dashboard.view']);
        Sanctum::actingAs($user);

        $response = $this->get('/api/resort/dashboard/export?format=csv&branch_id='.$this->branchA->id);

        $response->assertOk();
        $response->assertHeader('content-disposition');
        $this->assertStringContainsString('attachment', strtolower($response->headers->get('content-disposition')));
        $this->assertStringContainsString('resort-dashboard-branch-alpha', strtolower($response->headers->get('content-disposition')));

        $body = $response->streamedContent();
        $this->assertStringStartsWith("\xEF\xBB\xBF", $body);
        $this->assertStringContainsString('Rooms Available', $body);
        $this->assertStringContainsString('Branch Alpha', $body);

        $csvBody = preg_replace('/^\xEF\xBB\xBF/', '', $body);
        $roomsAvailable = '1';
        foreach (explode("\n", $csvBody) as $line) {
            $line = trim($line);
            if ($line === '') {
                continue;
            }
            $columns = str_getcsv($line);
            if (($columns[0] ?? '') === 'Rooms Available') {
                $roomsAvailable = (string) ($columns[1] ?? $roomsAvailable);
                break;
            }
        }
        $this->assertSame('1', $roomsAvailable, 'Export KPI rows must reflect scoped room counts (one available room on branch A).');
    }

    public function test_user_without_permission_cannot_export_dashboard(): void
    {
        $user = $this->dashboardUser($this->branchA, ['resort.rooms.view']);
        Sanctum::actingAs($user);

        $this->get('/api/resort/dashboard/export?format=csv&branch_id='.$this->branchA->id)
            ->assertForbidden();
    }

    public function test_branch_locked_staff_cannot_export_another_branch(): void
    {
        $user = $this->dashboardUser($this->branchA, ['resort.dashboard.view']);
        Sanctum::actingAs($user);

        $this->get('/api/resort/dashboard/export?format=csv&branch_id='.$this->branchB->id)
            ->assertForbidden();
    }
}
