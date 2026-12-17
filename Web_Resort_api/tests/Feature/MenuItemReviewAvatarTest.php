<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\FoodCategory;
use App\Models\MenuItem;
use App\Models\MenuItemReview;
use App\Models\Resort;
use App\Models\Role;
use App\Models\User;
use App\Support\MediaDisk;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class MenuItemReviewAvatarTest extends TestCase
{
    private MenuItem $menuItem;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake('r2');

        $resort = Resort::create([
            'name' => 'Avatar Review Resort',
            'slug' => 'avatar-review-resort',
            'address' => 'Street',
            'city' => 'Phnom Penh',
        ]);

        $branch = Branch::create([
            'resort_id' => $resort->id,
            'name' => 'Main',
            'address' => 'Street',
            'status' => 'active',
        ]);

        $category = FoodCategory::create([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'name' => 'Mains',
            'status' => 'active',
        ]);

        $this->menuItem = MenuItem::create([
            'food_category_id' => $category->id,
            'name' => 'Curry',
            'price' => 18,
            'is_available' => true,
            'status' => 'active',
        ]);
    }

    private function customer(string $email, string $name, ?string $profileImage = null): User
    {
        $user = User::create([
            'name' => $name,
            'email' => $email,
            'password' => bcrypt('password'),
            'status' => 'active',
            'profile_image' => $profileImage,
        ]);
        $role = Role::firstOrCreate(['name' => 'customer'], ['display_name' => 'Customer']);
        $user->roles()->attach($role->id);

        return $user;
    }

    public function test_public_menu_item_reviews_expose_profile_image_url_without_pii(): void
    {
        $withPhoto = $this->customer(
            'guest-photo@example.com',
            'Photo Guest',
            'profile_images/guest-avatar.jpg'
        );
        $noPhoto = $this->customer('guest-plain@example.com', 'Plain Guest', null);

        MenuItemReview::create([
            'menu_item_id' => $this->menuItem->id,
            'user_id' => $withPhoto->id,
            'branch_id' => $this->menuItem->category?->branch_id,
            'rating' => 5,
            'comment' => 'Excellent',
            'status' => 'approved',
            'verified_diner' => true,
        ]);

        MenuItemReview::create([
            'menu_item_id' => $this->menuItem->id,
            'user_id' => $noPhoto->id,
            'branch_id' => $this->menuItem->category?->branch_id,
            'rating' => 4,
            'comment' => 'Good',
            'status' => 'approved',
            'verified_diner' => false,
        ]);

        $expectedPhotoUrl = MediaDisk::url('profile_images/guest-avatar.jpg');

        $response = $this->getJson('/api/customer/menu-items/'.$this->menuItem->id.'/reviews')
            ->assertOk();

        $rows = collect($response->json('data'));
        $this->assertCount(2, $rows);

        $photoRow = $rows->first(fn (array $row) => ($row['user']['name'] ?? '') === 'Photo Guest');
        $plainRow = $rows->first(fn (array $row) => ($row['user']['name'] ?? '') === 'Plain Guest');

        $this->assertNotNull($photoRow);
        $this->assertNotNull($plainRow);
        $this->assertNotEmpty($photoRow['user']['profile_image_url']);
        $this->assertSame($expectedPhotoUrl, $photoRow['user']['profile_image_url']);
        $this->assertNull($plainRow['user']['profile_image_url']);

        foreach ($rows as $row) {
            $user = $row['user'] ?? [];
            $this->assertArrayHasKey('name', $user);
            $this->assertArrayHasKey('profile_image_url', $user);
            $this->assertArrayNotHasKey('id', $user);
            $this->assertArrayNotHasKey('email', $user);
            $this->assertArrayNotHasKey('profile_image', $user);
        }
    }
}