<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Resort;
use App\Models\Review;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use Illuminate\Support\Facades\Config;
use Tests\TestCase;

class BranchCatalogGuestFilterTest extends TestCase
{
    protected Resort $resort;

    protected User $customer;

    protected Branch $islandBranch;

    protected Branch $wellnessBranch;

    protected Branch $heritageBranch;

    protected function setUp(): void
    {
        parent::setUp();

        Config::set('pricing.tax_rate', 0.10);
        Config::set('pricing.service_charge_rate', 0.05);

        $this->resort = Resort::create([
            'name' => 'Catalog Resort',
            'slug' => 'catalog-resort',
            'address' => 'Road 1',
            'city' => 'Phnom Penh',
            'status' => 'active',
        ]);

        $this->customer = User::create([
            'name' => 'Guest',
            'email' => 'branch-catalog-guest@example.com',
            'password' => bcrypt('secret'),
        ]);

        $this->islandBranch = $this->makeBranch([
            'name' => 'Koh Rong Sanctuary',
            'city' => 'Koh Rong',
            'address' => 'Beach Road',
        ]);
        $this->wellnessBranch = $this->makeBranch([
            'name' => 'Bokor Sky Retreat',
            'city' => 'Kampot',
            'address' => 'Mountain View',
        ]);
        $this->heritageBranch = $this->makeBranch([
            'name' => 'Siem Angkor Pavilion',
            'city' => 'Siem Reap',
            'address' => 'Temple Lane',
        ]);

        $islandRoom = $this->makeRoom($this->islandBranch, 50);
        $this->makeRoom($this->wellnessBranch, 250);
        $heritageRoom = $this->makeRoom($this->heritageBranch, 120);

        Review::create([
            'user_id' => $this->customer->id,
            'booking_id' => null,
            'room_id' => $heritageRoom->id,
            'resort_id' => $this->resort->id,
            'rating' => 5,
            'title' => 'Heritage stay',
            'comment' => 'Excellent',
            'status' => 'approved',
        ]);

        Review::create([
            'user_id' => $this->customer->id,
            'booking_id' => null,
            'room_id' => $islandRoom->id,
            'resort_id' => $this->resort->id,
            'rating' => 3,
            'title' => 'Island stay',
            'comment' => 'Fine',
            'status' => 'approved',
        ]);
    }

    protected function makeBranch(array $overrides = []): Branch
    {
        return Branch::create(array_merge([
            'resort_id' => $this->resort->id,
            'address' => 'Address',
            'status' => 'active',
        ], $overrides));
    }

    protected function makeRoom(Branch $branch, float $nightly): Room
    {
        $type = RoomType::create([
            'resort_id' => $this->resort->id,
            'branch_id' => $branch->id,
            'name' => 'Deluxe',
            'base_price' => $nightly,
            'discount_percent' => 0,
            'max_occupancy' => 2,
            'status' => 'active',
        ]);

        return Room::create([
            'resort_id' => $this->resort->id,
            'branch_id' => $branch->id,
            'room_type_id' => $type->id,
            'room_number' => 'T-'.uniqid(),
            'price_per_night' => $nightly,
            'discounted_price_per_night' => $nightly,
            'status' => 'available',
        ]);
    }

    public function test_customer_branch_list_returns_catalogue_rows(): void
    {
        $response = $this->getJson('/api/customer/branches?per_page=50')->assertOk();

        $ids = collect($response->json('data'))->pluck('id');
        $this->assertTrue($ids->contains($this->islandBranch->id));
        $first = collect($response->json('data'))->firstWhere('id', $this->islandBranch->id);
        $this->assertArrayHasKey('price_from', $first);
        $this->assertArrayHasKey('rating', $first);
    }

    public function test_max_price_filter_uses_guest_catalog_path_without_error(): void
    {
        $response = $this->getJson('/api/customer/branches?max_price=80&per_page=50')->assertOk();

        $ids = collect($response->json('data'))->pluck('id')->all();
        $this->assertContains($this->islandBranch->id, $ids);
        $this->assertNotContains($this->wellnessBranch->id, $ids);
    }

    public function test_min_rating_filter_excludes_lower_rated_branches(): void
    {
        $response = $this->getJson('/api/customer/branches?min_rating=4.5&per_page=50')->assertOk();

        $ids = collect($response->json('data'))->pluck('id')->all();
        $this->assertContains($this->heritageBranch->id, $ids);
        $this->assertNotContains($this->islandBranch->id, $ids);
    }

    public function test_sanctuary_type_filter_matches_heuristic_taxonomy(): void
    {
        $response = $this->getJson('/api/customer/branches?sanctuary_type=island-beach&per_page=50')->assertOk();

        $ids = collect($response->json('data'))->pluck('id')->all();
        $this->assertContains($this->islandBranch->id, $ids);
        $this->assertNotContains($this->heritageBranch->id, $ids);
    }

    public function test_sort_by_price_orders_catalogue_rows(): void
    {
        $response = $this->getJson('/api/customer/branches?sort_by=price&sort_order=asc&per_page=50')->assertOk();

        $orderedIds = collect($response->json('data'))->pluck('id')->all();
        $pos = fn (int $id) => array_search($id, $orderedIds, true);

        $this->assertNotFalse($pos($this->islandBranch->id));
        $this->assertNotFalse($pos($this->heritageBranch->id));
        $this->assertNotFalse($pos($this->wellnessBranch->id));
        $this->assertLessThan($pos($this->heritageBranch->id), $pos($this->islandBranch->id));
        $this->assertLessThan($pos($this->wellnessBranch->id), $pos($this->heritageBranch->id));
    }

    public function test_combined_guest_filters_return_paginated_json_shape(): void
    {
        $response = $this->getJson(
            '/api/customer/branches?max_price=200&min_rating=2&sort_by=price&sort_order=desc&per_page=2&page=1'
        )->assertOk();

        $payload = $response->json();
        $this->assertArrayHasKey('data', $payload);
        $this->assertArrayHasKey('total', $payload);
        $this->assertArrayHasKey('per_page', $payload);
        $this->assertLessThanOrEqual(2, count($payload['data']));
        foreach ($payload['data'] as $row) {
            $this->assertIsArray($row);
            $this->assertArrayHasKey('id', $row);
            $this->assertLessThanOrEqual(200, (float) $row['price_from']);
        }
    }
}
