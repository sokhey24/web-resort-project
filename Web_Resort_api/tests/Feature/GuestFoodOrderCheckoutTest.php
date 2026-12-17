<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\FoodCategory;
use App\Models\FoodOrder;
use App\Models\MenuItem;
use App\Models\Permission;
use App\Models\Resort;
use App\Models\Role;
use App\Models\User;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class GuestFoodOrderCheckoutTest extends TestCase
{
    protected function guest(): User
    {
        $user = User::create([
            'name' => 'Diner',
            'email' => 'diner-food@example.com',
            'password' => bcrypt('password'),
        ]);
        $role = Role::firstOrCreate(['name' => 'customer'], ['display_name' => 'Customer']);
        $user->roles()->attach($role->id);

        return $user;
    }

    protected function guestCheckoutPayload(int $menuItemId, array $overrides = []): array
    {
        return array_merge([
            'client_request_id' => 'req-'.uniqid(),
            'fulfillment_type' => 'dine_in',
            'payment_method' => 'cash',
            'items' => [
                ['menu_item_id' => $menuItemId, 'quantity' => 2],
            ],
        ], $overrides);
    }

    protected function branchStaff(Resort $resort, Branch $branch): User
    {
        $user = User::create([
            'name' => 'Outlet Staff',
            'email' => 'staff-food-'.uniqid().'@example.com',
            'password' => bcrypt('password'),
        ]);
        $role = Role::create(['name' => 'staff_'.uniqid(), 'display_name' => 'Staff']);
        $perm = Permission::firstOrCreate(
            ['name' => 'restaurant.orders.create'],
            ['description' => 'Create orders']
        );
        $role->permissions()->attach($perm->id);
        $user->roles()->attach($role->id);
        $user->resorts()->attach($resort->id, ['role' => 'staff', 'is_primary' => true, 'assigned_at' => now()]);
        $user->branches()->attach($branch->id, ['role' => 'staff', 'is_primary' => true, 'assigned_at' => now()]);

        return $user->fresh();
    }

    protected function adminUser(): User
    {
        $user = User::create([
            'name' => 'Admin Diner',
            'email' => 'admin-food-'.uniqid().'@example.com',
            'password' => bcrypt('password'),
        ]);
        $role = Role::firstOrCreate(['name' => 'admin'], ['display_name' => 'Admin']);
        $user->roles()->attach($role->id);

        return $user->fresh();
    }

    protected function menuLine(): array
    {
        $resort = Resort::create(['name' => 'R', 'slug' => 'r-food', 'address' => 'a', 'city' => 'c']);
        $branch = Branch::create(['resort_id' => $resort->id, 'name' => 'Dining', 'address' => 'a', 'status' => 'active']);
        $category = FoodCategory::create([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'name' => 'Mains',
            'status' => 'active',
        ]);
        $item = MenuItem::create([
            'food_category_id' => $category->id,
            'name' => 'Curry',
            'price' => 12.50,
            'is_available' => true,
            'status' => 'active',
        ]);

        return ['item' => $item, 'branch' => $branch, 'resort' => $resort];
    }

    public function test_staff_can_place_customer_channel_order_without_table_id(): void
    {
        ['item' => $item, 'branch' => $branch, 'resort' => $resort] = $this->menuLine();
        $staff = $this->branchStaff($resort, $branch);
        Sanctum::actingAs($staff);

        $this->postJson('/api/customer/food-orders', $this->guestCheckoutPayload($item->id))
            ->assertCreated()
            ->assertJsonPath('data.restaurant_table_id', null);

        $this->assertDatabaseHas('food_orders', [
            'user_id' => $staff->id,
            'restaurant_table_id' => null,
            'fulfillment_type' => 'dine_in',
        ]);
    }

    public function test_admin_can_place_customer_channel_order_without_table_id(): void
    {
        ['item' => $item] = $this->menuLine();
        Sanctum::actingAs($this->adminUser());

        $this->postJson('/api/customer/food-orders', $this->guestCheckoutPayload($item->id, [
            'items' => [['menu_item_id' => $item->id, 'quantity' => 1]],
        ]))
            ->assertCreated()
            ->assertJsonMissingValidationErrors('table_id');
    }

    public function test_guest_checkout_persists_order_with_server_totals(): void
    {
        ['item' => $item] = $this->menuLine();
        $guest = $this->guest();
        Sanctum::actingAs($guest);

        $payload = [
            'client_request_id' => 'req-'.uniqid(),
            'fulfillment_type' => 'dine_in',
            'payment_method' => 'cash',
            'items' => [
                ['menu_item_id' => $item->id, 'quantity' => 2],
            ],
        ];

        $response = $this->postJson('/api/customer/food-orders', $payload)->assertCreated();
        $data = $response->json('data');
        $this->assertSame(25.0, (float) $data['subtotal']);
        $this->assertNotEmpty($data['order_code']);
        $this->assertDatabaseHas('food_order_items', [
            'menu_item_id' => $item->id,
            'item_name' => 'Curry',
            'quantity' => 2,
        ]);

        $this->postJson('/api/customer/food-orders', $payload)->assertCreated();
        $this->assertSame(1, \App\Models\FoodOrder::where('client_request_id', $payload['client_request_id'])->count());
    }

    /** Exact payload the guest site (`submitDiningCheckout`) sends — must never 500. */
    public function test_guest_site_payload_creates_order_without_table(): void
    {
        ['item' => $item, 'branch' => $branch] = $this->menuLine();
        $guest = $this->guest();
        Sanctum::actingAs($guest);

        $this->postJson('/api/customer/food-orders', [
            'client_request_id' => 'fo-1765650000000-abc12345',
            'fulfillment_type' => 'dine_in',
            'payment_method' => 'cash',
            'items' => [['menu_item_id' => $item->id, 'quantity' => 2]],
        ])
            ->assertCreated()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.restaurant_table_id', null)
            ->assertJsonPath('data.status', 'preparing')
            ->assertJsonPath('khqr', null);

        $this->assertDatabaseHas('food_orders', [
            'user_id' => $guest->id,
            'client_request_id' => 'fo-1765650000000-abc12345',
            'restaurant_table_id' => null,
            'branch_id' => $branch->id,
        ]);
    }

    public function test_invalid_checkout_payload_returns_422_not_500(): void
    {
        ['item' => $item] = $this->menuLine();
        Sanctum::actingAs($this->guest());

        $this->postJson('/api/customer/food-orders', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['fulfillment_type', 'payment_method', 'items'])
            ->assertJsonMissingValidationErrors('table_id');

        $this->postJson('/api/customer/food-orders', [
            'fulfillment_type' => 'dine_in',
            'payment_method' => 'cash',
            'items' => [['menu_item_id' => 999999, 'quantity' => 1]],
        ])->assertStatus(422)->assertJsonValidationErrors('items.0.menu_item_id');

        $this->postJson('/api/customer/food-orders', [
            'fulfillment_type' => 'room_delivery',
            'payment_method' => 'cash',
            'items' => [['menu_item_id' => $item->id, 'quantity' => 1]],
        ])->assertStatus(422)->assertJsonValidationErrors('booking_id');

        $item->update(['is_available' => false]);
        $this->postJson('/api/customer/food-orders', [
            'fulfillment_type' => 'dine_in',
            'payment_method' => 'cash',
            'items' => [['menu_item_id' => $item->id, 'quantity' => 1]],
        ])->assertStatus(422)->assertJsonValidationErrors('items');

        $this->assertSame(0, FoodOrder::count());
    }

    public function test_client_request_id_owned_by_another_account_returns_409(): void
    {
        ['item' => $item] = $this->menuLine();
        $payload = $this->guestCheckoutPayload($item->id, ['client_request_id' => 'shared-key-1']);

        Sanctum::actingAs($this->guest());
        $this->postJson('/api/customer/food-orders', $payload)->assertCreated();

        $other = User::create([
            'name' => 'Other Diner',
            'email' => 'other-diner@example.com',
            'password' => bcrypt('password'),
        ]);
        $other->roles()->attach(Role::where('name', 'customer')->value('id'));
        Sanctum::actingAs($other);

        $this->postJson('/api/customer/food-orders', $payload)
            ->assertStatus(409)
            ->assertJsonValidationErrors('client_request_id');

        $this->assertSame(1, FoodOrder::where('client_request_id', 'shared-key-1')->count());
    }

    public function test_unexpected_khqr_failure_returns_503_json_not_500(): void
    {
        ['item' => $item] = $this->menuLine();
        Sanctum::actingAs($this->guest());

        $mock = \Mockery::mock(\App\Services\BakongKhqrService::class);
        $mock->shouldReceive('generate')->andThrow(new \RuntimeException('Bakong SDK exploded'));
        $this->app->instance(\App\Services\BakongKhqrService::class, $mock);

        $this->postJson('/api/customer/food-orders', $this->guestCheckoutPayload($item->id, [
            'payment_method' => 'khqr',
        ]))
            ->assertStatus(503)
            ->assertJsonStructure(['message', 'errors' => ['order']]);
    }

    public function test_customer_channel_lists_and_cancels_only_own_orders(): void
    {
        ['item' => $item] = $this->menuLine();
        $guest = $this->guest();
        Sanctum::actingAs($guest);

        $mock = \Mockery::mock(\App\Services\BakongKhqrService::class);
        $mock->shouldReceive('generate')->andReturn([
            'qr' => 'QR-CANCEL',
            'md5' => 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
        ]);
        $this->app->instance(\App\Services\BakongKhqrService::class, $mock);

        $orderId = $this->postJson('/api/customer/food-orders', $this->guestCheckoutPayload($item->id, [
            'payment_method' => 'khqr',
        ]))->json('data.id');

        $this->getJson('/api/customer/food-orders')
            ->assertOk()
            ->assertJsonPath('meta.total', 1);

        $this->deleteJson("/api/customer/food-orders/{$orderId}")->assertNoContent();
        $this->assertSame('cancelled', FoodOrder::findOrFail($orderId)->status);
        $this->deleteJson("/api/customer/food-orders/{$orderId}")->assertForbidden();

        $intruder = User::create([
            'name' => 'Intruder',
            'email' => 'intruder-food@example.com',
            'password' => bcrypt('password'),
        ]);
        $intruder->roles()->attach(Role::where('name', 'customer')->value('id'));
        Sanctum::actingAs($intruder);

        $this->getJson("/api/customer/food-orders/{$orderId}")->assertForbidden();
        $this->getJson('/api/customer/food-orders')->assertOk()->assertJsonPath('meta.total', 0);
    }

    public function test_guest_cannot_submit_trusted_client_total(): void
    {
        ['item' => $item] = $this->menuLine();
        Sanctum::actingAs($this->guest());

        $subtotal = 12.50;
        $tax = round($subtotal * (float) config('pricing.tax_rate', 0.10), 2);
        $service = round($subtotal * (float) config('pricing.service_charge_rate', 0.10), 2);
        $expected = round($subtotal + $tax + $service, 2);

        $response = $this->postJson('/api/customer/food-orders', [
            'fulfillment_type' => 'dine_in',
            'payment_method' => 'cash',
            'total' => 0.01,
            'items' => [['menu_item_id' => $item->id, 'quantity' => 1]],
        ])->assertCreated();

        $this->assertEqualsWithDelta($expected, (float) $response->json('data.total'), 0.01);
    }

    public function test_khqr_food_order_verify_moves_order_to_preparing(): void
    {
        ['item' => $item] = $this->menuLine();
        $guest = $this->guest();
        Sanctum::actingAs($guest);

        $mock = \Mockery::mock(\App\Services\BakongKhqrService::class);
        $mock->shouldReceive('generate')->once()->andReturn([
            'qr' => 'QR-FOOD',
            'md5' => 'dddddddddddddddddddddddddddddddd',
        ]);
        $mock->shouldReceive('checkByMd5')->once()->andReturn([
            'state' => 'paid',
            'message' => 'ok',
            'data' => ['amount' => 13.75, 'currency' => 'USD', 'hash' => 'fo-hash'],
        ]);
        $mock->shouldReceive('transactionMatches')->once()->andReturn(true);
        $this->app->instance(\App\Services\BakongKhqrService::class, $mock);

        $create = $this->postJson('/api/customer/food-orders', [
            'client_request_id' => 'req-khqr-'.uniqid(),
            'fulfillment_type' => 'dine_in',
            'payment_method' => 'khqr',
            'items' => [['menu_item_id' => $item->id, 'quantity' => 1]],
        ])->assertCreated();

        $orderId = $create->json('data.id');
        $this->assertSame('pending', $create->json('data.status'));

        $this->postJson('/api/customer/khqr/verify', [
            'md5' => 'dddddddddddddddddddddddddddddddd',
        ])->assertOk()->assertJsonPath('paid', true);

        $order = \App\Models\FoodOrder::findOrFail($orderId);
        $this->assertSame('preparing', $order->status);
        $this->assertSame('paid', \App\Models\Payment::where('reference_id', $orderId)->where('reference_type', \App\Models\FoodOrder::class)->value('status'));
    }
}
