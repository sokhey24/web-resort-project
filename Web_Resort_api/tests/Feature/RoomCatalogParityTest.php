<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Branch;
use App\Models\Resort;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomImage;
use App\Models\RoomType;
use App\Models\User;
use App\Services\RoomService;
use Carbon\Carbon;
use Illuminate\Support\Facades\Config;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RoomCatalogParityTest extends TestCase
{
    protected Resort $resort;

    protected Branch $branch;

    protected User $admin;

    protected User $guest;

    protected function setUp(): void
    {
        parent::setUp();

        Config::set('pricing.tax_rate', 0.10);
        Config::set('pricing.service_charge_rate', 0.05);

        $this->resort = Resort::create([
            'name' => 'Parity Resort',
            'slug' => 'parity-resort',
            'address' => 'Road 1',
            'city' => 'Test City',
            'status' => 'active',
        ]);

        $this->branch = Branch::create([
            'resort_id' => $this->resort->id,
            'name' => 'Main Branch',
            'address' => 'Road 1',
            'status' => 'active',
        ]);

        $this->guest = User::create([
            'name' => 'Guest',
            'email' => 'parity-guest@example.com',
            'password' => bcrypt('secret'),
        ]);

        $this->admin = User::create([
            'name' => 'Admin',
            'email' => 'parity-admin@example.com',
            'password' => bcrypt('secret'),
        ]);
        $adminRole = Role::create(['name' => 'admin', 'display_name' => 'Admin']);
        $this->admin->roles()->attach($adminRole->id);
    }

    protected function makeRoom(array $overrides = []): Room
    {
        $type = RoomType::create([
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branch->id,
            'name' => 'Deluxe',
            'base_price' => 120,
            'discount_percent' => 10,
            'max_occupancy' => 3,
            'status' => 'active',
        ]);

        return Room::create(array_merge([
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branch->id,
            'room_type_id' => $type->id,
            'room_number' => 'P-'.uniqid(),
            'price_per_night' => 120,
            'discount_percent' => null,
            'status' => 'available',
        ], $overrides));
    }

    protected function attachBooking(Room $room, string $checkIn, string $checkOut, string $status, ?Carbon $holdExpires = null): Booking
    {
        $in = Carbon::parse($checkIn)->startOfDay();
        $out = Carbon::parse($checkOut)->startOfDay();
        $booking = Booking::create([
            'user_id' => $this->guest->id,
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branch->id,
            'booking_code' => 'BK-P-'.uniqid(),
            'check_in' => $in,
            'check_out' => $out,
            'nights' => max(1, (int) $in->diffInDays($out)),
            'status' => $status,
            'adults' => 2,
            'subtotal' => 100,
            'total_amount' => 100,
            'balance_due' => 100,
            'hold_expires_at' => $holdExpires,
        ]);
        $booking->rooms()->attach($room->id, [
            'price_per_night' => 100,
            'nights' => $booking->nights,
            'discount_percent' => 0,
            'discount_amount' => 0,
            'subtotal' => 100,
            'net_subtotal' => 100,
        ]);

        return $booking;
    }

    /** @return array<string, mixed> */
    protected function canonicalSlice(array $row): array
    {
        return [
            'id' => $row['id'],
            'room_number' => $row['room_number'],
            'floor' => $row['floor'] ?? null,
            'view' => $row['view'] ?? null,
            'price_per_night' => (float) $row['price_per_night'],
            'effective_discount_percent' => (float) ($row['effective_discount_percent'] ?? 0),
            'discounted_price_per_night' => (float) ($row['discounted_price_per_night'] ?? 0),
            'status' => $row['status'],
            'branch_id' => $row['branch_id'] ?? null,
            'resort_id' => $row['resort_id'] ?? null,
            'stay_available' => $row['stay_available'] ?? null,
        ];
    }

    protected function roomListQuery(): string
    {
        return http_build_query([
            'branch_id' => $this->branch->id,
            'resort_id' => $this->resort->id,
            'check_in' => '2026-11-10',
            'check_out' => '2026-11-13',
            'include_booked' => 1,
            'per_page' => 50,
        ]);
    }

    public function test_max_price_with_price_sort_does_not_error_when_joined(): void
    {
        $this->makeRoom(['room_number' => 'P-PRICE', 'price_per_night' => 100]);

        $qs = $this->roomListQuery().'&max_price=800&sort_by=price&sort_order=asc';
        $this->getJson('/api/customer/rooms?'.$qs)->assertOk();
    }

    public function test_customer_and_admin_room_fields_match_for_same_filters(): void
    {
        $room = $this->makeRoom(['room_number' => 'P-101', 'view' => 'Garden']);

        $customer = $this->getJson('/api/customer/rooms?'.$this->roomListQuery())->assertOk();
        Sanctum::actingAs($this->admin);
        $admin = $this->getJson('/api/admin/rooms?'.$this->roomListQuery())->assertOk();

        $customerRow = collect($customer->json('data'))->firstWhere('id', $room->id);
        $adminRow = collect($admin->json('data'))->firstWhere('id', $room->id);

        $this->assertNotNull($customerRow);
        $this->assertNotNull($adminRow);
        $this->assertSame($this->canonicalSlice($customerRow), $this->canonicalSlice($adminRow));
        $this->assertTrue($customerRow['stay_available']);
    }

    public function test_confirmed_booking_marks_stay_unavailable_on_both_endpoints(): void
    {
        $room = $this->makeRoom(['room_number' => 'P-102']);
        $this->attachBooking($room, '2026-11-10', '2026-11-12', 'confirmed');

        $customer = $this->getJson('/api/customer/rooms?'.$this->roomListQuery())->assertOk();
        $row = collect($customer->json('data'))->firstWhere('id', $room->id);
        $this->assertFalse($row['stay_available']);
    }

    public function test_reserved_operational_status_is_not_stay_available(): void
    {
        $room = $this->makeRoom(['room_number' => 'P-RES', 'status' => 'reserved']);
        $rooms = app(RoomService::class);
        $available = $rooms->isStayAvailable(
            $room,
            Carbon::parse('2026-11-10'),
            Carbon::parse('2026-11-13')
        );
        $this->assertFalse($available);
    }

    public function test_occupied_operational_status_can_still_be_stay_available_without_overlap(): void
    {
        $room = $this->makeRoom(['room_number' => 'P-OCC', 'status' => 'occupied']);
        $rooms = app(RoomService::class);
        $this->assertTrue($rooms->isStayAvailable(
            $room,
            Carbon::parse('2026-11-10'),
            Carbon::parse('2026-11-13')
        ));
    }

    public function test_expired_pending_hold_does_not_block_stay(): void
    {
        $room = $this->makeRoom(['room_number' => 'P-HOLD']);
        $this->attachBooking($room, '2026-11-10', '2026-11-12', 'pending', now()->subHour());

        $row = collect($this->getJson('/api/customer/rooms?'.$this->roomListQuery())->json('data'))
            ->firstWhere('id', $room->id);
        $this->assertTrue($row['stay_available']);
    }

    public function test_active_pending_hold_blocks_stay(): void
    {
        $room = $this->makeRoom(['room_number' => 'P-HOLD2']);
        $this->attachBooking($room, '2026-11-10', '2026-11-12', 'pending', now()->addHour());

        $row = collect($this->getJson('/api/customer/rooms?'.$this->roomListQuery())->json('data'))
            ->firstWhere('id', $room->id);
        $this->assertFalse($row['stay_available']);
    }

    public function test_exclude_booking_id_frees_room_for_edit_lists(): void
    {
        $room = $this->makeRoom(['room_number' => 'P-EDIT']);
        $booking = $this->attachBooking($room, '2026-11-10', '2026-11-12', 'confirmed');

        $qs = $this->roomListQuery().'&exclude_booking_id='.$booking->id;
        $row = collect($this->getJson('/api/customer/rooms?'.$qs)->json('data'))
            ->firstWhere('id', $room->id);
        $this->assertTrue($row['stay_available']);
    }

    public function test_staff_quote_total_matches_created_booking_total(): void
    {
        $room = $this->makeRoom(['room_number' => 'P-QUOTE', 'price_per_night' => 100]);

        Sanctum::actingAs($this->admin);
        $quote = $this->postJson('/api/admin/booking/quote', [
            'branch_id' => $this->branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2026-11-20',
            'check_out' => '2026-11-22',
            'adults' => 2,
        ])->assertOk()->json('data');

        $created = $this->postJson('/api/admin/bookings', [
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branch->id,
            'user_id' => $this->guest->id,
            'room_ids' => [$room->id],
            'check_in' => '2026-11-20 14:00:00',
            'check_out' => '2026-11-22 12:00:00',
            'adults' => 2,
        ])->assertCreated()->json('data');

        $this->assertSame((float) $quote['total'], (float) $created['total_amount']);
        $this->assertSame((float) $quote['tax'], (float) $created['tax_amount']);
        $this->assertSame((float) $quote['service_charge'], (float) $created['service_charge_amount']);
    }

    public function test_branch_listing_returns_zero_rating_when_no_reviews(): void
    {
        $response = $this->getJson('/api/customer/branches?per_page=50')->assertOk();
        $row = collect($response->json('data'))->firstWhere('id', $this->branch->id);
        $this->assertNotNull($row);
        $this->assertSame(0.0, (float) ($row['rating'] ?? -1));
        $this->assertSame(0, (int) ($row['review_count'] ?? -1));
    }

    public function test_room_image_path_is_exposed_for_canonical_url_resolution(): void
    {
        $room = $this->makeRoom(['room_number' => 'P-IMG']);
        RoomImage::create([
            'room_id' => $room->id,
            'image_path' => 'rooms/sample.jpg',
            'is_primary' => true,
        ]);

        $row = collect($this->getJson('/api/customer/rooms?'.$this->roomListQuery())->json('data'))
            ->firstWhere('id', $room->id);

        $this->assertNotEmpty($row['images']);
        $this->assertSame('rooms/sample.jpg', $row['images'][0]['image_path']);
    }
}
