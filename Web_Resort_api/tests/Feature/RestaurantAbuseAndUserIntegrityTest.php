<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Branch;
use App\Models\FoodOrder;
use App\Models\Payment;
use App\Models\Resort;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use App\Services\BookingService;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RestaurantAbuseAndUserIntegrityTest extends TestCase
{
    protected function guestUser(bool $verified = false): User
    {
        $user = User::create([
            'name' => 'Pack3 Guest',
            'email' => 'pack3-'.uniqid().'@example.com',
            'password' => bcrypt('password'),
        ]);
        if ($verified) {
            $user->forceFill(['email_verified_at' => now()])->save();
        }
        $role = Role::firstOrCreate(['name' => 'customer'], ['display_name' => 'Customer']);
        $user->roles()->attach($role->id);

        return $user->fresh();
    }

    protected function adminUser(): User
    {
        $user = User::create([
            'name' => 'Pack3 Admin',
            'email' => 'pack3-admin-'.uniqid().'@example.com',
            'password' => bcrypt('password'),
        ]);
        $role = Role::firstOrCreate(['name' => 'admin'], ['display_name' => 'Admin']);
        $user->roles()->attach($role->id);

        return $user;
    }

    /** @return array{0: User, 1: FoodOrder} */
    protected function pendingUnpaidOrder(): array
    {
        $guest = $this->guestUser();
        $resort = Resort::create(['name' => 'R', 'slug' => 'r-p3-'.uniqid(), 'address' => 'a', 'city' => 'c']);
        $branch = Branch::create([
            'resort_id' => $resort->id,
            'name' => 'Dining',
            'address' => 'a',
            'status' => 'active',
            'is_active' => true,
        ]);

        // Cash/charge_to_room auto-advance to preparing; seed a pending unpaid KHQR-style row
        // so guest mutation guards can be exercised without calling Bakong.
        $order = FoodOrder::create([
            'user_id' => $guest->id,
            'branch_id' => $branch->id,
            'order_code' => 'ORD-P3'.strtoupper(substr(uniqid(), -6)),
            'fulfillment_type' => 'dine_in',
            'payment_method' => 'khqr',
            'subtotal' => 8,
            'tax' => 0.8,
            'service_charge' => 0.8,
            'total' => 9.6,
            'status' => 'pending',
            'paid_at' => null,
        ]);

        return [$guest, $order];
    }

    public function test_guest_cannot_push_food_order_to_preparing(): void
    {
        [$guest, $order] = $this->pendingUnpaidOrder();
        Sanctum::actingAs($guest);

        $this->patchJson("/api/customer/food-orders/{$order->id}", [
            'status' => 'preparing',
        ])->assertStatus(422)->assertJsonValidationErrors(['status']);

        $this->patchJson("/api/customer/food-orders/{$order->id}", [
            'status' => 'served',
        ])->assertStatus(422)->assertJsonValidationErrors(['status']);

        $this->assertSame('pending', $order->fresh()->status);
    }

    public function test_guest_can_update_note_and_cancel_unpaid_pending_order(): void
    {
        [$guest, $order] = $this->pendingUnpaidOrder();
        Sanctum::actingAs($guest);

        $this->patchJson("/api/customer/food-orders/{$order->id}", [
            'note' => 'No chili',
        ])->assertOk();

        $this->assertSame('No chili', $order->fresh()->note);

        $this->patchJson("/api/customer/food-orders/{$order->id}", [
            'status' => 'cancelled',
        ])->assertOk()->assertJsonPath('status', 'cancelled');
    }

    public function test_guest_cannot_mutate_paid_or_preparing_order(): void
    {
        [$guest, $order] = $this->pendingUnpaidOrder();
        $order->update(['status' => 'preparing', 'paid_at' => now()]);
        Sanctum::actingAs($guest);

        $this->patchJson("/api/customer/food-orders/{$order->id}", [
            'note' => 'Too late',
        ])->assertForbidden();
    }

    public function test_register_is_rate_limited(): void
    {
        $last = null;
        for ($i = 0; $i < 6; $i++) {
            $last = $this->postJson('/api/auth/register', [
                'name' => "User {$i}",
                'email' => "rl-{$i}-".uniqid().'@example.com',
                'password' => 'password123',
                'password_confirmation' => 'password123',
            ]);
        }

        $last->assertStatus(429);
    }

    public function test_cannot_delete_user_with_settled_payments(): void
    {
        $admin = $this->adminUser();
        $guest = $this->guestUser();
        Payment::create([
            'user_id' => $guest->id,
            'amount' => 50,
            'paid_amount' => 50,
            'status' => 'paid',
            'method' => 'cash',
            'transaction_ref' => 'TXN-P3',
            'paid_at' => now(),
        ]);

        Sanctum::actingAs($admin);
        $this->deleteJson("/api/admin/users/{$guest->id}")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['user']);

        $this->assertDatabaseHas('users', ['id' => $guest->id, 'deleted_at' => null]);
    }

    public function test_cannot_delete_user_with_active_booking(): void
    {
        $admin = $this->adminUser();
        $guest = $this->guestUser(true);

        $resort = Resort::create(['name' => 'R', 'slug' => 'r-del-'.uniqid(), 'address' => 'a', 'city' => 'c']);
        $branch = Branch::create([
            'resort_id' => $resort->id,
            'name' => 'Main',
            'address' => 'a',
            'status' => 'active',
            'is_active' => true,
        ]);
        $type = RoomType::create([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'name' => 'Std',
            'base_price' => 100,
            'max_occupancy' => 2,
        ]);
        $room = Room::create([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_type_id' => $type->id,
            'room_number' => 'D1',
            'price_per_night' => 100,
            'status' => 'available',
        ]);

        app(BookingService::class)->createBooking([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-11-01',
            'check_out' => '2029-11-03',
            'adults' => 1,
            'user_id' => $guest->id,
            'source' => 'website',
            'payment_channel' => 'pay_at_resort',
        ], $guest);

        $this->assertSame('confirmed', Booking::where('user_id', $guest->id)->value('status'));

        Sanctum::actingAs($admin);
        $this->deleteJson("/api/admin/users/{$guest->id}")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['user']);
    }

    public function test_user_without_financial_ties_is_soft_deleted(): void
    {
        $admin = $this->adminUser();
        $guest = $this->guestUser();

        Sanctum::actingAs($admin);
        $this->deleteJson("/api/admin/users/{$guest->id}")->assertNoContent();

        $this->assertSoftDeleted('users', ['id' => $guest->id]);
    }
}
