<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Resort;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use App\Services\BookingService;
use Tests\TestCase;

class BookingLookupTest extends TestCase
{
    protected function guestWithPhone(): User
    {
        $user = User::create([
            'name' => 'Lookup Guest',
            'email' => 'lookup-'.uniqid().'@example.com',
            'phone' => '+85512345678',
            'password' => bcrypt('password'),
        ]);
        $role = Role::firstOrCreate(['name' => 'customer'], ['display_name' => 'Customer']);
        $user->roles()->attach($role->id);

        return $user;
    }

    protected function makeBooking(User $user)
    {
        $resort = Resort::create([
            'name' => 'Lookup Resort',
            'slug' => 'lookup-'.uniqid(),
            'address' => 'a',
            'city' => 'Phnom Penh',
        ]);
        $branch = Branch::create([
            'resort_id' => $resort->id,
            'name' => 'Riverside',
            'address' => 'a',
            'city' => 'Phnom Penh',
            'status' => 'active',
            'is_active' => true,
        ]);
        $type = RoomType::create([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'name' => 'Deluxe',
            'base_price' => 120,
            'max_occupancy' => 2,
        ]);
        $room = Room::create([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_type_id' => $type->id,
            'room_number' => 'L101',
            'price_per_night' => 120,
            'status' => 'available',
        ]);

        return app(BookingService::class)->createBooking([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-08-01',
            'check_out' => '2029-08-03',
            'adults' => 2,
            'user_id' => $user->id,
            'source' => 'website',
            'payment_channel' => 'online',
        ], $user);
    }

    public function test_guest_can_lookup_booking_with_code_and_email(): void
    {
        $user = $this->guestWithPhone();
        $booking = $this->makeBooking($user);

        $this->postJson('/api/customer/booking/lookup', [
            'booking_code' => '#'.$booking->booking_code,
            'contact' => $user->email,
        ])
            ->assertOk()
            ->assertJsonPath('data.booking_code', $booking->booking_code)
            ->assertJsonPath('data.status', $booking->status)
            ->assertJsonPath('data.branch.name', 'Riverside')
            ->assertJsonStructure([
                'data' => [
                    'booking_code',
                    'status',
                    'payment_status',
                    'check_in',
                    'check_out',
                    'rooms',
                    'guest_name',
                ],
            ]);
    }

    public function test_guest_can_lookup_booking_with_phone(): void
    {
        $user = $this->guestWithPhone();
        $booking = $this->makeBooking($user);

        $this->postJson('/api/customer/booking/lookup', [
            'booking_code' => $booking->booking_code,
            'contact' => '012345678',
        ])
            ->assertOk()
            ->assertJsonPath('data.booking_code', $booking->booking_code);
    }

    public function test_lookup_rejects_wrong_contact(): void
    {
        $user = $this->guestWithPhone();
        $booking = $this->makeBooking($user);

        $this->postJson('/api/customer/booking/lookup', [
            'booking_code' => $booking->booking_code,
            'contact' => 'wrong@example.com',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['booking_code']);
    }
}
