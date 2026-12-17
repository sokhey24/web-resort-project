<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\FoodCategory;
use App\Models\FoodOrder;
use App\Models\FoodOrderItem;
use App\Models\MenuItem;
use App\Models\Resort;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

class PopularDishesTest extends TestCase
{
    private Resort $resort;

    private Branch $branchA;

    private Branch $branchB;

    private FoodCategory $khmerA;

    private FoodCategory $westernB;

    protected function setUp(): void
    {
        parent::setUp();

        Cache::flush();
        config(['filesystems.disks.r2.url' => 'https://pub-dedb8021329e405597e41584f1c8ade6.r2.dev']);

        $this->resort = Resort::create(['name' => 'Menu', 'slug' => 'menu-'.uniqid(), 'address' => 'a', 'city' => 'c']);
        $this->branchA = Branch::create(['resort_id' => $this->resort->id, 'name' => 'A', 'address' => 'a', 'status' => 'active']);
        $this->branchB = Branch::create(['resort_id' => $this->resort->id, 'name' => 'B', 'address' => 'b', 'status' => 'active']);
        $this->khmerA = FoodCategory::create(['resort_id' => $this->resort->id, 'branch_id' => $this->branchA->id, 'name' => 'Khmer Food', 'status' => 'active']);
        $this->westernB = FoodCategory::create(['resort_id' => $this->resort->id, 'branch_id' => $this->branchB->id, 'name' => 'Western', 'status' => 'active']);
    }

    private function dish(FoodCategory $category, string $name, array $attrs = []): MenuItem
    {
        return MenuItem::create(array_merge([
            'food_category_id' => $category->id,
            'name' => $name,
            'price' => 10,
            'is_available' => true,
            'status' => 'active',
        ], $attrs));
    }

    public function test_returns_the_normalized_live_dish_shape(): void
    {
        $this->dish($this->khmerA, 'Royal Fish Amok', [
            'name_km' => 'អាម៉ុកត្រីរាជ',
            'description' => 'Steamed river fish',
            'price' => 18.5,
            'rating' => 4.9,
            'is_featured' => true,
            'image' => 'menu/amok.jpg',
        ]);

        $this->getJson('/api/customer/menu/popular')
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.title', 'Royal Fish Amok')
            ->assertJsonPath('0.title_km', 'អាម៉ុកត្រីរាជ')
            ->assertJsonPath('0.category', 'khmer')
            ->assertJsonPath('0.price', 18.5)
            ->assertJsonPath('0.rating', 4.9)
            ->assertJsonPath('0.image', 'https://pub-dedb8021329e405597e41584f1c8ade6.r2.dev/menu/amok.jpg')
            ->assertJsonPath('0.description', 'Steamed river fish')
            ->assertJsonPath('0.is_available', true);
    }

    public function test_hides_unavailable_inactive_and_inactive_category_dishes(): void
    {
        $this->dish($this->khmerA, 'Visible');
        $this->dish($this->khmerA, 'Sold Out', ['is_available' => false]);
        $this->dish($this->khmerA, 'Retired', ['status' => 'inactive']);
        $hidden = FoodCategory::create(['resort_id' => $this->resort->id, 'branch_id' => $this->branchA->id, 'name' => 'Closed', 'status' => 'inactive']);
        $this->dish($hidden, 'In Closed Category');

        $titles = collect($this->getJson('/api/customer/menu/popular')->assertOk()->json())->pluck('title');

        $this->assertSame(['Visible'], $titles->all());
    }

    public function test_ranks_featured_then_rating_then_units_ordered(): void
    {
        $plain = $this->dish($this->khmerA, 'Plain');
        $rated = $this->dish($this->khmerA, 'Rated', ['rating' => 4.2]);
        $featured = $this->dish($this->khmerA, 'Featured', ['is_featured' => true]);
        $bestseller = $this->dish($this->khmerA, 'Bestseller');

        $order = FoodOrder::query()->forceCreate(['branch_id' => $this->branchA->id, 'order_code' => 'FO-TEST', 'subtotal' => 90, 'total' => 90]);
        FoodOrderItem::create([
            'food_order_id' => $order->id, 'menu_item_id' => $bestseller->id,
            'item_name' => 'Bestseller', 'quantity' => 9, 'unit_price' => 10, 'subtotal' => 90,
        ]);

        $titles = collect($this->getJson('/api/customer/menu/popular')->json())->pluck('title')->all();

        $this->assertSame(['Featured', 'Rated', 'Bestseller', 'Plain'], $titles);
    }

    public function test_scopes_by_branch_and_category(): void
    {
        $this->dish($this->khmerA, 'Amok');
        $this->dish($this->westernB, 'Steak');

        $branchA = collect($this->getJson("/api/customer/menu/popular?branch_id={$this->branchA->id}")->json())->pluck('title')->all();
        $this->assertSame(['Amok'], $branchA);

        $western = collect($this->getJson('/api/customer/menu/popular?category=western')->json())->pluck('title')->all();
        $this->assertSame(['Steak'], $western);
    }

    public function test_filters_food_vs_drink_buckets_per_branch(): void
    {
        $drinksA = FoodCategory::create([
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branchA->id,
            'name' => 'House Beverages',
            'status' => 'active',
        ]);

        $this->dish($this->khmerA, 'Fish Amok');
        $this->dish($drinksA, 'Passion Mojito');
        $this->dish($this->westernB, 'Sister Steak');

        $foodAtA = collect($this->getJson(
            "/api/customer/menu/popular?branch_id={$this->branchA->id}&strict_branch=1&category=food&limit=4"
        )->json())->pluck('title')->all();
        $this->assertSame(['Fish Amok'], $foodAtA);

        $drinksAtA = collect($this->getJson(
            "/api/customer/menu/popular?branch_id={$this->branchA->id}&strict_branch=1&category=drink&limit=4"
        )->json())->pluck('title')->all();
        $this->assertSame(['Passion Mojito'], $drinksAtA);
    }

    public function test_menu_changes_bust_the_cache_immediately(): void
    {
        $dish = $this->dish($this->khmerA, 'Amok', ['price' => 10]);

        $this->getJson('/api/customer/menu/popular')->assertJsonPath('0.price', 10);

        $dish->update(['price' => 12.75]);
        $this->getJson('/api/customer/menu/popular')->assertJsonPath('0.price', 12.75);

        $dish->update(['is_available' => false]);
        $this->getJson('/api/customer/menu/popular')->assertJsonCount(0);
    }
}
