<?php

namespace Tests\Feature;

use App\Exceptions\RoomUnavailableException;
use App\Models\Booking;
use App\Models\Branch;
use App\Models\Resort;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use App\Services\BookingService;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ProductionHardeningTest extends TestCase
{
    protected Resort $resort;

    protected Branch $branchA;

    protected Branch $branchB;

    protected RoomType $typeA;

    protected RoomType $typeB;

    protected Room $room;

    protected function setUp(): void
    {
        parent::setUp();

        $this->resort = Resort::create(['name' => 'Hardening', 'slug' => 'hardening-'.uniqid(), 'address' => 'a', 'city' => 'c']);
        $this->branchA = Branch::create(['resort_id' => $this->resort->id, 'name' => 'A', 'address' => 'a', 'status' => 'active', 'is_active' => true]);
        $this->branchB = Branch::create(['resort_id' => $this->resort->id, 'name' => 'B', 'address' => 'b', 'status' => 'active', 'is_active' => true]);
        $this->typeA = RoomType::create(['resort_id' => $this->resort->id, 'branch_id' => $this->branchA->id, 'name' => 'Std', 'base_price' => 100, 'max_occupancy' => 2]);
        $this->typeB = RoomType::create(['resort_id' => $this->resort->id, 'branch_id' => $this->branchB->id, 'name' => 'Std', 'base_price' => 100, 'max_occupancy' => 2]);
        $this->room = Room::create([
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branchA->id,
            'room_type_id' => $this->typeA->id,
            'room_number' => 'H1',
            'price_per_night' => 100,
            'status' => 'available',
        ]);
    }

    protected function guest(): User
    {
        $user = User::create(['name' => 'G', 'email' => 'g-'.uniqid().'@example.com', 'password' => bcrypt('password')]);
        $role = Role::firstOrCreate(['name' => 'customer'], ['display_name' => 'Customer']);
        $user->roles()->attach($role->id);

        return $user;
    }

    protected function admin(): User
    {
        $user = User::create(['name' => 'Admin', 'email' => 'admin-'.uniqid().'@example.com', 'password' => bcrypt('secret')]);
        $role = Role::firstOrCreate(['name' => 'admin'], ['display_name' => 'Admin']);
        $user->roles()->attach($role->id);

        return $user;
    }

    protected function bookingPayload(): array
    {
        return [
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branchA->id,
            'room_ids' => [$this->room->id],
            'check_in' => '2030-05-01',
            'check_out' => '2030-05-03',
            'adults' => 2,
            'source' => 'website',
            'payment_channel' => 'online',
        ];
    }

    public function test_second_booking_for_same_room_and_dates_gets_a_friendly_409(): void
    {
        $first = $this->guest();
        $second = $this->guest();

        Sanctum::actingAs($first);
        $this->postJson('/api/customer/bookings', $this->bookingPayload())->assertCreated();

        Sanctum::actingAs($second);
        $this->postJson('/api/customer/bookings', $this->bookingPayload())
            ->assertStatus(409)
            ->assertJsonPath(
                'message',
                'One or more selected rooms have just been reserved by another guest. Please select another room.'
            )
            ->assertJsonPath('availability.unavailable_rooms.0.room_id', $this->room->id);

        $this->assertSame(1, Booking::query()->count());
    }

    public function test_back_to_back_stays_do_not_conflict(): void
    {
        $guest = $this->guest();
        Sanctum::actingAs($guest);
        $this->postJson('/api/customer/bookings', $this->bookingPayload())->assertCreated();

        $this->postJson('/api/customer/bookings', array_merge($this->bookingPayload(), [
            'check_in' => '2030-05-03',
            'check_out' => '2030-05-05',
        ]))->assertCreated();
    }

    public function test_checkout_hold_defaults_to_fifteen_minutes(): void
    {
        $this->assertSame(900, app(BookingService::class)->checkoutHoldSeconds());

        Sanctum::actingAs($this->guest());
        $id = $this->postJson('/api/customer/bookings', $this->bookingPayload())->assertCreated()->json('data.id');

        $booking = Booking::findOrFail($id);
        $this->assertTrue($booking->hold_expires_at->between(now()->addSeconds(895), now()->addSeconds(905)));
    }

    public function test_expired_hold_frees_the_room_for_the_next_guest(): void
    {
        Sanctum::actingAs($this->guest());
        $id = $this->postJson('/api/customer/bookings', $this->bookingPayload())->assertCreated()->json('data.id');
        Booking::findOrFail($id)->update(['hold_expires_at' => now()->subMinute()]);

        Sanctum::actingAs($this->guest());
        $this->postJson('/api/customer/bookings', $this->bookingPayload())->assertCreated();
    }

    public function test_confirming_a_stale_pending_booking_is_blocked_when_the_room_was_sold(): void
    {
        $service = app(BookingService::class);
        $staff = $this->admin();

        // Staff pending reservations carry no hold, so they do not block inventory.
        $stale = $service->createBooking([
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branchA->id,
            'room_ids' => [$this->room->id],
            'check_in' => '2030-06-01',
            'check_out' => '2030-06-03',
            'user_id' => $this->guest()->id,
            'source' => 'staff',
        ], $staff);

        $guest = $this->guest();
        $guest->forceFill(['email_verified_at' => now()])->save();
        $sold = $service->createBooking(array_merge($this->bookingPayload(), [
            'check_in' => '2030-06-01',
            'check_out' => '2030-06-03',
            'payment_channel' => 'pay_at_resort',
        ]), $guest);
        $this->assertSame('confirmed', $sold->status);

        try {
            $service->transitionStatus($stale, 'confirmed', $staff);
            $this->fail('Expected the stale booking to be rejected.');
        } catch (RoomUnavailableException $e) {
            $this->assertSame(409, $e->status);
        }

        $this->assertSame('pending', $stale->fresh()->status);
    }

    public function test_room_cannot_use_a_room_type_from_another_branch(): void
    {
        Sanctum::actingAs($this->admin());

        $this->postJson('/api/admin/rooms', [
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branchA->id,
            'room_type_id' => $this->typeB->id,
            'room_number' => 'X1',
            'status' => 'available',
        ])->assertStatus(422)
            ->assertJsonPath('errors.room_type_id.0', 'The selected room type id does not belong to the authorized branch.');

        $this->assertDatabaseMissing('rooms', ['room_number' => 'X1']);
    }

    public function test_room_update_cannot_swap_to_another_branch_type_or_move_branch_under_its_type(): void
    {
        Sanctum::actingAs($this->admin());

        $this->putJson("/api/admin/rooms/{$this->room->id}", ['room_type_id' => $this->typeB->id])
            ->assertStatus(422)
            ->assertJsonPath('errors.room_type_id.0', 'The selected room type id does not belong to the authorized branch.');

        $this->putJson("/api/admin/rooms/{$this->room->id}", ['branch_id' => $this->branchB->id])
            ->assertStatus(422)
            ->assertJsonPath('errors.room_type_id.0', 'The selected room type id does not belong to the authorized branch.');

        $this->putJson("/api/admin/rooms/{$this->room->id}", ['room_type_id' => $this->typeA->id, 'notes' => 'ok'])
            ->assertOk();
    }

    public function test_guest_and_staff_quote_endpoints_return_identical_server_breakdowns(): void
    {
        $payload = [
            'branch_id' => $this->branchA->id,
            'room_ids' => [$this->room->id],
            'check_in' => '2030-07-01',
            'check_out' => '2030-07-04',
            'adults' => 2,
            'children' => 0,
        ];

        $guest = $this->postJson('/api/customer/booking-quote', $payload)->assertOk();

        Sanctum::actingAs($this->admin());
        $staff = $this->postJson('/api/admin/bookings/quote', $payload)->assertOk();

        // 3 nights x $100 = $300, +10% VAT +10% service on the net = $360.00
        $guest->assertJsonPath('data.total_cents', 36000)
            ->assertJsonPath('data.breakdown.vat.cents', 3000)
            ->assertJsonPath('data.breakdown.service_charge.formatted', '$30.00')
            ->assertJsonPath('data.breakdown.total.formatted', '$360.00')
            ->assertJsonPath('data.total_khr', 1476000);

        $this->assertSame($guest->json('data'), $staff->json('data'));

        // What the quote promised is exactly what the booking stores.
        Sanctum::actingAs($this->guest());
        $created = $this->postJson('/api/customer/bookings', array_merge($this->bookingPayload(), [
            'check_in' => '2030-07-01',
            'check_out' => '2030-07-04',
        ]))->assertCreated();
        $this->assertSame(360.0, (float) $created->json('data.total_amount'));
        $this->assertSame(360.0, (float) $created->json('data.balance_due'));
    }

    public function test_room_image_url_uses_the_public_r2_host(): void
    {
        config(['filesystems.disks.r2.url' => 'https://pub-dedb8021329e405597e41584f1c8ade6.r2.dev']);

        $image = \App\Models\RoomImage::create([
            'room_id' => $this->room->id,
            'image_path' => 'rooms/demo.jpg',
            'is_primary' => true,
        ]);

        $this->assertSame(
            'https://pub-dedb8021329e405597e41584f1c8ade6.r2.dev/rooms/demo.jpg',
            $image->url
        );
    }
}
