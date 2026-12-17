<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\FoodCategory;
use App\Models\MenuItem;
use App\Models\Resort;
use App\Models\Role;
use App\Models\User;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RestaurantMenuCatalogTest extends TestCase
{
    private Resort $resort;

    private Branch $branch;

    private FoodCategory $category;

    protected function setUp(): void
    {
        parent::setUp();

        $this->resort = Resort::create([
            'name' => 'Menu Test Resort',
            'slug' => 'menu-test-resort',
            'address' => 'Street',
            'city' => 'Phnom Penh',
        ]);

        $this->branch = Branch::create([
            'resort_id' => $this->resort->id,
            'name' => 'Main Branch',
            'address' => 'Street',
            'status' => 'active',
        ]);

        $this->category = FoodCategory::create([
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branch->id,
            'name' => 'Mains',
            'status' => 'active',
        ]);
    }

    public function test_guest_index_returns_available_items_only(): void
    {
        $available = MenuItem::create([
            'food_category_id' => $this->category->id,
            'name' => 'Lok Lak',
            'price' => 22,
            'is_available' => true,
            'status' => 'active',
        ]);

        MenuItem::create([
            'food_category_id' => $this->category->id,
            'name' => 'Hidden Soup',
            'price' => 10,
            'is_available' => false,
            'status' => 'active',
        ]);

        $response = $this->getJson('/api/customer/menu-items');

        $response->assertOk();
        $ids = collect($response->json())->pluck('id')->all();
        $this->assertContains($available->id, $ids);
        $this->assertCount(1, $ids);
    }

    public function test_customer_food_categories_scope_to_branch_and_skip_empty_tabs(): void
    {
        $otherBranch = Branch::create([
            'resort_id' => $this->resort->id,
            'name' => 'Sister Branch',
            'address' => 'Other',
            'status' => 'active',
        ]);

        $sharedCategory = FoodCategory::create([
            'resort_id' => $this->resort->id,
            'branch_id' => null,
            'name' => 'Resort Wide',
            'status' => 'active',
        ]);

        $otherBranchCategory = FoodCategory::create([
            'resort_id' => $this->resort->id,
            'branch_id' => $otherBranch->id,
            'name' => 'Sister Mains',
            'status' => 'active',
        ]);

        $emptyCategory = FoodCategory::create([
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branch->id,
            'name' => 'Empty Tab',
            'status' => 'active',
        ]);

        MenuItem::create([
            'food_category_id' => $this->category->id,
            'name' => 'Branch Dish',
            'price' => 12,
            'is_available' => true,
            'status' => 'active',
        ]);

        MenuItem::create([
            'food_category_id' => $sharedCategory->id,
            'name' => 'Shared Dish',
            'price' => 9,
            'is_available' => true,
            'status' => 'active',
        ]);

        MenuItem::create([
            'food_category_id' => $otherBranchCategory->id,
            'name' => 'Other Branch Dish',
            'price' => 20,
            'is_available' => true,
            'status' => 'active',
        ]);

        $response = $this->getJson('/api/customer/food-categories?branch_id='.$this->branch->id);

        $response->assertOk();
        $names = collect($response->json())->pluck('name')->all();

        $this->assertContains('Mains', $names);
        $this->assertNotContains('Resort Wide', $names);
        $this->assertNotContains('Sister Mains', $names);
        $this->assertNotContains('Empty Tab', $names);

        $legacy = $this->getJson('/api/customer/food-categories?branch_id='.$this->branch->id.'&strict_branch=0');
        $legacy->assertOk();
        $legacyNames = collect($legacy->json())->pluck('name')->all();
        $this->assertContains('Resort Wide', $legacyNames);
    }

    public function test_customer_menu_items_scope_to_branch_with_flags_and_khr(): void
    {
        $otherBranch = Branch::create([
            'resort_id' => $this->resort->id,
            'name' => 'Far Branch',
            'address' => 'Far',
            'status' => 'active',
        ]);

        $sharedCategory = FoodCategory::create([
            'resort_id' => $this->resort->id,
            'branch_id' => null,
            'name' => 'Shared',
            'status' => 'active',
        ]);

        $otherCategory = FoodCategory::create([
            'resort_id' => $this->resort->id,
            'branch_id' => $otherBranch->id,
            'name' => 'Other',
            'status' => 'active',
        ]);

        $local = MenuItem::create([
            'food_category_id' => $this->category->id,
            'name' => 'Lok Lak',
            'price' => 22,
            'is_available' => true,
            'status' => 'active',
            'is_vegetarian' => true,
            'is_spicy' => false,
            'is_chefs_pick' => true,
            'is_featured' => false,
        ]);

        MenuItem::create([
            'food_category_id' => $sharedCategory->id,
            'name' => 'Shared Soup',
            'price' => 10,
            'is_available' => true,
            'status' => 'active',
        ]);

        MenuItem::create([
            'food_category_id' => $otherCategory->id,
            'name' => 'Far Away',
            'price' => 15,
            'is_available' => true,
            'status' => 'active',
        ]);

        $response = $this->getJson('/api/customer/menu-items?branch_id='.$this->branch->id);

        $response->assertOk();
        $names = collect($response->json())->pluck('name')->all();
        $this->assertSame(['Lok Lak'], $names);

        $legacy = $this->getJson('/api/customer/menu-items?branch_id='.$this->branch->id.'&strict_branch=0');
        $legacy->assertOk();
        $this->assertSame(['Lok Lak', 'Shared Soup'], collect($legacy->json())->pluck('name')->all());

        $row = collect($response->json())->firstWhere('id', $local->id);
        $this->assertTrue($row['is_vegetarian']);
        $this->assertTrue($row['is_chef_special']);
        $this->assertTrue($row['is_signature']);
        $this->assertSame(90200, $row['price_khr']); // 22 USD x 4100 default rate
    }

    public function test_guest_can_fetch_menu_item_by_id(): void
    {
        $item = MenuItem::create([
            'food_category_id' => $this->category->id,
            'name' => 'Amok',
            'price' => 18.5,
            'is_available' => true,
            'status' => 'active',
        ]);

        $this->getJson('/api/customer/menu-items/'.$item->id)
            ->assertOk()
            ->assertJsonPath('id', $item->id)
            ->assertJsonPath('name', 'Amok');
    }

    public function test_admin_can_create_and_update_menu_item(): void
    {
        Sanctum::actingAs($this->admin());

        $create = $this->postJson('/api/admin/menu-items', [
            'food_category_id' => $this->category->id,
            'name' => 'Pepper Crab',
            'price' => 42,
            'is_available' => true,
            'status' => 'active',
        ]);

        $create->assertCreated()->assertJsonPath('name', 'Pepper Crab');
        $id = $create->json('id');

        $this->putJson('/api/admin/menu-items/'.$id, [
            'name' => 'Kep Pepper Crab',
            'is_available' => false,
        ])->assertOk()->assertJsonPath('name', 'Kep Pepper Crab')
            ->assertJsonPath('is_available', false);

        $this->assertDatabaseHas('menu_items', [
            'id' => $id,
            'name' => 'Kep Pepper Crab',
            'is_available' => 0,
        ]);
    }

    public function test_cannot_delete_category_with_menu_items(): void
    {
        Sanctum::actingAs($this->admin());

        MenuItem::create([
            'food_category_id' => $this->category->id,
            'name' => 'Linked Dish',
            'price' => 12,
            'is_available' => true,
            'status' => 'active',
        ]);

        $this->deleteJson('/api/admin/food-categories/'.$this->category->id)
            ->assertStatus(422);

        $this->assertDatabaseHas('food_categories', ['id' => $this->category->id]);
    }

    public function test_admin_can_create_and_delete_empty_category(): void
    {
        Sanctum::actingAs($this->admin());

        $create = $this->postJson('/api/admin/food-categories', [
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branch->id,
            'name' => 'Drinks',
            'status' => 'active',
        ]);

        $create->assertCreated()->assertJsonPath('name', 'Drinks');
        $id = $create->json('id');

        $this->deleteJson('/api/admin/food-categories/'.$id)->assertNoContent();
        $this->assertDatabaseMissing('food_categories', ['id' => $id]);
    }

    private function admin(): User
    {
        $role = Role::firstOrCreate(
            ['name' => 'admin'],
            ['display_name' => 'Admin']
        );
        $user = User::factory()->create();
        $user->roles()->attach($role->id);

        return $user;
    }
}
