<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Branch;
use App\Models\Resort;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use App\Services\BookingService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BookingDomainHardeningTest extends TestCase
{
    protected Resort $resort;

    protected Branch $branch;

    protected User $guest;

    protected function setUp(): void
    {
        parent::setUp();

        $this->resort = Resort::create(['name' => 'Solara', 'slug' => 'solara-m', 'address' => 'A', 'city' => 'B']);
        $this->branch = Branch::create(['resort_id' => $this->resort->id, 'name' => 'Main', 'address' => 'A', 'status' => 'active']);

        $this->guest = User::create(['name' => 'Guest', 'email' => 'm-guest@example.com', 'password' => bcrypt('secret')]);
        $this->guest->roles()->attach(Role::firstOrCreate(['name' => 'customer'], ['display_name' => 'Customer'])->id);
    }

    protected function makeRooms(int $count, int $maxOccupancy): array
    {
        $type = RoomType::create([
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branch->id,
            'name' => 'Type '.$maxOccupancy,
            'base_price' => 100,
            'max_occupancy' => $maxOccupancy,
        ]);

        $ids = [];
        for ($i = 1; $i <= $count; $i++) {
            $ids[] = Room::create([
                'resort_id' => $this->resort->id,
                'branch_id' => $this->branch->id,
                'room_type_id' => $type->id,
                'room_number' => "M{$maxOccupancy}-{$i}",
                'price_per_night' => 100,
                'status' => 'available',
            ])->id;
        }

        return $ids;
    }

    protected function payload(array $roomIds, array $overrides = []): array
    {
        return array_merge([
            'resort_id' => $this->resort->id,
            'room_ids' => $roomIds,
            'check_in' => now()->addMonth()->format('Y-m-d'),
            'check_out' => now()->addMonth()->addDays(2)->format('Y-m-d'),
            'adults' => 2,
        ], $overrides);
    }

    // ── M1 ───────────────────────────────────────────────────────────────────

    public function test_resort_timezone_defaults_to_phnom_penh(): void
    {
        $this->assertSame('Asia/Phnom_Penh', config('resort.timezone'));
    }

    public function test_check_in_today_uses_the_resort_calendar_day(): void
    {
        [$roomId] = $this->makeRooms(1, 2);

        // 18:00 UTC on 1 Dec is already 01:00 on 2 Dec in Phnom Penh.
        Carbon::setTestNow(Carbon::parse('2026-12-01 18:00:00', 'UTC'));
        Sanctum::actingAs($this->guest);

        try {
            $this->postJson('/api/customer/bookings', $this->payload([$roomId], [
                'check_in' => '2026-12-01',
                'check_out' => '2026-12-03',
            ]))->assertStatus(422)->assertJsonValidationErrors('check_in');

            $this->postJson('/api/customer/bookings', $this->payload([$roomId], [
                'check_in' => '2026-12-02',
                'check_out' => '2026-12-04',
            ]))->assertCreated();
        } finally {
            Carbon::setTestNow();
        }
    }

    // ── M2 ───────────────────────────────────────────────────────────────────

    public function test_adults_is_required_and_guest_counts_are_bounded(): void
    {
        [$roomId] = $this->makeRooms(1, 2);
        Sanctum::actingAs($this->guest);

        $noAdults = $this->payload([$roomId]);
        unset($noAdults['adults']);
        $this->postJson('/api/customer/bookings', $noAdults)->assertStatus(422)->assertJsonValidationErrors('adults');

        $this->postJson('/api/customer/bookings', $this->payload([$roomId], ['adults' => 21]))
            ->assertStatus(422)->assertJsonValidationErrors('adults');
        $this->postJson('/api/customer/bookings', $this->payload([$roomId], ['children' => 21]))
            ->assertStatus(422)->assertJsonValidationErrors('children');
        $this->postJson('/api/customer/bookings', $this->payload([$roomId], ['adults' => 0]))
            ->assertStatus(422)->assertJsonValidationErrors('adults');
    }

    public function test_booking_over_room_capacity_is_rejected_server_side(): void
    {
        [$roomId] = $this->makeRooms(1, 2);
        Sanctum::actingAs($this->guest);

        $this->postJson('/api/customer/bookings', $this->payload([$roomId], ['adults' => 2, 'children' => 1]))
            ->assertStatus(422)
            ->assertJsonValidationErrors('adults')
            ->assertJsonPath('errors.adults.0', 'Selected rooms sleep up to 2 guests.');

        $this->assertSame(0, Booking::count());

        $this->postJson('/api/customer/bookings', $this->payload([$roomId], ['adults' => 2]))->assertCreated();
    }

    public function test_capacity_counts_every_selected_room_even_of_the_same_type(): void
    {
        $roomIds = $this->makeRooms(2, 2);
        Sanctum::actingAs($this->guest);

        $this->postJson('/api/customer/bookings', $this->payload($roomIds, ['adults' => 3, 'children' => 1]))
            ->assertCreated();
    }

    // ── M5 ───────────────────────────────────────────────────────────────────

    public function test_overlap_scope_keeps_day_level_semantics(): void
    {
        [$roomId] = $this->makeRooms(1, 2);
        Sanctum::actingAs($this->guest);
        $this->postJson('/api/customer/bookings', $this->payload([$roomId], [
            'check_in' => '2028-01-10',
            'check_out' => '2028-01-12',
        ]))->assertCreated();

        $overlaps = fn (string $in, string $out) => Booking::overlappingStay($in, $out)->count();

        $this->assertSame(1, $overlaps('2028-01-11', '2028-01-13'));
        $this->assertSame(1, $overlaps('2028-01-09', '2028-01-11'));
        $this->assertSame(1, $overlaps('2028-01-10', '2028-01-12'));
        $this->assertSame(0, $overlaps('2028-01-12', '2028-01-14'), 'back-to-back stay must not overlap');
        $this->assertSame(0, $overlaps('2028-01-08', '2028-01-10'), 'stay ending on check-in day must not overlap');

        // A later-in-the-day checkout on the arrival day of the next guest is still back-to-back.
        Booking::query()->update(['check_out' => '2028-01-12 12:00:00']);
        $this->assertSame(0, $overlaps('2028-01-12', '2028-01-14'));

        // Availability uses the same rule.
        $service = app(BookingService::class);
        $this->assertSame([$roomId], $service->busyRoomIds(Carbon::parse('2028-01-11'), Carbon::parse('2028-01-13')));
        $this->assertSame([], $service->busyRoomIds(Carbon::parse('2028-01-12'), Carbon::parse('2028-01-14')));
    }

    public function test_performance_indexes_exist(): void
    {
        $this->assertTrue(Schema::hasIndex('bookings', ['status', 'check_in', 'check_out']));
        $this->assertTrue(Schema::hasIndex('booking_rooms', ['room_id', 'booking_id']));
        $this->assertTrue(Schema::hasIndex('rooms', ['branch_id', 'status']));
    }

    public function test_booking_rejects_resort_id_that_does_not_match_selected_rooms(): void
    {
        [$roomId] = $this->makeRooms(1, 2);
        $otherResort = Resort::create([
            'name' => 'Other',
            'slug' => 'other-'.uniqid(),
            'address' => 'A',
            'city' => 'B',
        ]);
        Sanctum::actingAs($this->guest);

        $this->postJson('/api/customer/bookings', $this->payload([$roomId], [
            'resort_id' => $otherResort->id,
        ]))
            ->assertStatus(422)
            ->assertJsonValidationErrors('resort_id');

        $this->assertSame(0, Booking::count());
    }

    public function test_booking_rejects_branch_id_that_does_not_match_selected_rooms(): void
    {
        [$roomId] = $this->makeRooms(1, 2);
        $otherBranch = Branch::create([
            'resort_id' => $this->resort->id,
            'name' => 'Wing B',
            'address' => 'A',
            'status' => 'active',
        ]);
        Sanctum::actingAs($this->guest);

        $this->postJson('/api/customer/bookings', $this->payload([$roomId], [
            'branch_id' => $otherBranch->id,
        ]))
            ->assertStatus(422)
            ->assertJsonValidationErrors('room_ids');

        $this->assertSame(0, Booking::count());
    }

    public function test_booking_validation_response_echoes_correlation_id(): void
    {
        [$roomId] = $this->makeRooms(1, 2);
        Sanctum::actingAs($this->guest);

        $body = $this->payload([$roomId]);
        unset($body['adults']);

        $this->postJson('/api/customer/bookings', $body, [
            'X-Correlation-ID' => 'test-corr-booking-422',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('adults')
            ->assertHeader('X-Correlation-ID', 'test-corr-booking-422');
    }
}
