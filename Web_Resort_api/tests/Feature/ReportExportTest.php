<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Branch;
use App\Models\Permission;
use App\Models\Resort;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\Cache;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ReportExportTest extends TestCase
{
    private Resort $resort;

    private Branch $branchA;

    private Branch $branchB;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();

        $this->resort = Resort::create([
            'name' => 'Report Resort',
            'slug' => 'report-'.uniqid(),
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

        $this->seedBookingsForBranch($this->branchA, 'BK-A-REPORT');
        $this->seedBookingsForBranch($this->branchB, 'BK-B-REPORT');
    }

    private function reportsUser(Branch $branch, array $permissionNames): User
    {
        $user = User::create([
            'name' => 'Reports Staff',
            'email' => 'reports-'.uniqid().'@example.com',
            'password' => bcrypt('secret'),
        ]);
        $role = Role::create(['name' => 'reports_'.uniqid(), 'display_name' => 'Reports']);
        foreach ($permissionNames as $name) {
            $perm = Permission::firstOrCreate(['name' => $name], ['description' => $name]);
            $role->permissions()->attach($perm->id);
        }
        $user->roles()->attach($role->id);
        $user->resorts()->attach($this->resort->id, ['role' => 'staff', 'is_primary' => true, 'assigned_at' => now()]);
        $user->branches()->attach($branch->id, ['role' => 'staff', 'is_primary' => true, 'assigned_at' => now()]);

        return $user->fresh();
    }

    private function seedBookingsForBranch(Branch $branch, string $codePrefix): void
    {
        $type = RoomType::create([
            'resort_id' => $this->resort->id,
            'branch_id' => $branch->id,
            'name' => 'Std '.$branch->id,
            'base_price' => 100,
            'max_occupancy' => 2,
        ]);
        $room = Room::create([
            'resort_id' => $this->resort->id,
            'branch_id' => $branch->id,
            'room_type_id' => $type->id,
            'room_number' => 'R-'.$branch->id.'-'.uniqid(),
            'price_per_night' => 100,
            'status' => 'available',
        ]);

        $guest = User::create([
            'name' => 'Guest '.$branch->name,
            'email' => 'guest-'.$branch->id.'-'.uniqid().'@example.com',
            'password' => bcrypt('secret'),
        ]);

        $today = Carbon::now()->toDateString();
        $booking = Booking::create([
            'user_id' => $guest->id,
            'resort_id' => $this->resort->id,
            'branch_id' => $branch->id,
            'booking_code' => $codePrefix.'-'.uniqid(),
            'check_in' => $today,
            'check_out' => Carbon::parse($today)->addDay()->toDateString(),
            'nights' => 1,
            'adults' => 2,
            'status' => 'confirmed',
            'subtotal' => 100,
            'total_amount' => 100,
            'balance_due' => 100,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $booking->rooms()->attach($room->id, [
            'price_per_night' => 100,
            'nights' => 1,
            'subtotal' => 100,
            'net_subtotal' => 100,
        ]);
    }

    public function test_authorized_user_receives_csv_and_xlsx_exports(): void
    {
        $user = $this->reportsUser($this->branchA, ['admin.reports.view']);
        Sanctum::actingAs($user);

        $query = http_build_query([
            'branch_id' => $this->branchA->id,
            'date_from' => Carbon::now()->startOfMonth()->toDateString(),
            'date_to' => Carbon::now()->toDateString(),
        ]);

        $csv = $this->get('/api/admin/reports/export?'.$query.'&format=csv');
        $csv->assertOk();
        $csv->assertHeader('content-disposition');
        $body = $csv->streamedContent();
        $this->assertStringStartsWith("\xEF\xBB\xBF", $body);
        $this->assertStringContainsString('Summary', $body);
        $this->assertStringContainsString('Branch Alpha', $body);
        $this->assertStringContainsString('BK-A-REPORT', $body);
        $this->assertStringNotContainsString('BK-B-REPORT', $body);

        $xlsx = $this->get('/api/admin/reports/export?'.$query.'&format=xlsx');
        $xlsx->assertOk();
        $this->assertStringContainsString('attachment', strtolower($xlsx->headers->get('content-disposition')));
        $this->assertStringContainsString('.xlsx', strtolower($xlsx->headers->get('content-disposition')));
    }

    public function test_user_without_permission_cannot_export_reports(): void
    {
        $user = $this->reportsUser($this->branchA, ['resort.rooms.view']);
        Sanctum::actingAs($user);

        $this->get('/api/admin/reports/export?format=csv&branch_id='.$this->branchA->id)
            ->assertForbidden();
    }

    public function test_branch_locked_staff_cannot_export_another_branch(): void
    {
        $user = User::create([
            'name' => 'Resort Manager',
            'email' => 'rm-'.uniqid().'@example.com',
            'password' => bcrypt('secret'),
        ]);
        $role = Role::firstOrCreate(['name' => 'resort_manager'], ['display_name' => 'Resort Manager']);
        $user->roles()->attach($role->id);
        $user->resorts()->attach($this->resort->id, ['role' => 'manager', 'is_primary' => true, 'assigned_at' => now()]);
        $user->branches()->attach($this->branchA->id, ['role' => 'manager', 'is_primary' => true, 'assigned_at' => now()]);
        Sanctum::actingAs($user->fresh());

        $this->get('/api/admin/reports/export?format=csv&branch_id='.$this->branchB->id)
            ->assertForbidden();
    }
}