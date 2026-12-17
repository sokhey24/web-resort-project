<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\FoodCategory;
use App\Models\GeneralSetting;
use App\Models\MenuItem;
use App\Models\MenuItemReview;
use App\Models\Resort;
use App\Models\Role;
use App\Models\User;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class MenuItemReviewModerationTest extends TestCase
{
    private MenuItem $menuItem;

    protected function setUp(): void
    {
        parent::setUp();

        $resort = Resort::create([
            'name' => 'Moderation Resort',
            'slug' => 'moderation-resort-'.uniqid(),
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
            'name' => 'Soup',
            'price' => 12,
            'is_available' => true,
            'status' => 'active',
            'rating' => null,
        ]);
    }

    private function customer(string $email = 'dish-guest@example.com'): User
    {
        $user = User::create([
            'name' => 'Dish Guest',
            'email' => $email,
            'password' => bcrypt('password'),
            'status' => 'active',
        ]);
        $role = Role::firstOrCreate(['name' => 'customer'], ['display_name' => 'Customer']);
        $user->roles()->attach($role->id);

        return $user;
    }

    private function admin(): User
    {
        $user = User::create([
            'name' => 'Admin',
            'email' => 'admin-dish-'.uniqid().'@example.com',
            'password' => bcrypt('secret'),
        ]);
        $role = Role::firstOrCreate(['name' => 'admin'], ['display_name' => 'Admin']);
        $user->roles()->attach($role->id);

        return $user;
    }

    /**
     * @return array<string, mixed>
     */
    private function generalSettingsPayload(array $overrides = []): array
    {
        return array_merge([
            'currency' => 'USD',
            'timezone' => 'Asia/Phnom_Penh',
            'language' => 'en',
            'date_format' => 'YYYY-MM-DD',
            'check_in_time' => '14:00',
            'check_out_time' => '12:00',
            'session_timeout' => 60,
        ], $overrides);
    }

    public function test_staff_approval_dish_review_stays_pending_and_hidden_publicly(): void
    {
        GeneralSetting::current()->update(['dish_review_moderation' => 'staff_approval']);

        $user = $this->customer();
        Sanctum::actingAs($user);

        $this->postJson('/api/customer/menu-items/'.$this->menuItem->id.'/reviews', [
            'rating' => 5,
            'comment' => 'Pending dish',
        ])->assertCreated()
            ->assertJsonPath('data.status', 'pending');

        $this->getJson('/api/customer/menu-items/'.$this->menuItem->id.'/reviews')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        $this->menuItem->refresh();
        $this->assertNull($this->menuItem->rating);
    }

    public function test_auto_publish_dish_review_appears_and_updates_menu_item_rating(): void
    {
        GeneralSetting::current()->update(['dish_review_moderation' => 'auto_publish']);

        $user = $this->customer('auto-dish@example.com');
        Sanctum::actingAs($user);

        $response = $this->postJson('/api/customer/menu-items/'.$this->menuItem->id.'/reviews', [
            'rating' => 4,
            'comment' => 'Instant',
        ])->assertCreated();

        $reviewId = $response->json('data.id');

        $this->assertDatabaseHas('menu_item_reviews', [
            'id' => $reviewId,
            'status' => 'approved',
            'moderated_by' => null,
            'moderated_at' => null,
        ]);

        $this->getJson('/api/customer/menu-items/'.$this->menuItem->id.'/reviews')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $reviewId);

        $this->menuItem->refresh();
        $this->assertSame(4.0, (float) $this->menuItem->rating);
    }

    public function test_staff_can_reject_and_delete_auto_published_dish_review(): void
    {
        GeneralSetting::current()->update(['dish_review_moderation' => 'auto_publish']);

        $user = $this->customer('moderate-dish@example.com');
        Sanctum::actingAs($user);

        $reviewId = $this->postJson('/api/customer/menu-items/'.$this->menuItem->id.'/reviews', [
            'rating' => 5,
            'comment' => 'Live dish review',
        ])->assertCreated()->json('data.id');

        $admin = $this->admin();
        Sanctum::actingAs($admin);

        $this->putJson('/api/admin/menu-item-reviews/'.$reviewId, ['status' => 'rejected'])
            ->assertOk()
            ->assertJsonPath('data.status', 'rejected');

        $this->getJson('/api/customer/menu-items/'.$this->menuItem->id.'/reviews')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        $replacement = MenuItemReview::find($reviewId);
        $this->assertNotNull($replacement);
        Sanctum::actingAs($admin);
        $this->deleteJson('/api/admin/menu-item-reviews/'.$reviewId)->assertNoContent();

        $this->assertDatabaseMissing('menu_item_reviews', ['id' => $reviewId]);
    }

    public function test_public_settings_expose_review_policy(): void
    {
        GeneralSetting::current()->update([
            'room_review_moderation' => 'auto_publish',
            'dish_review_moderation' => 'staff_approval',
        ]);

        $this->getJson('/api/settings/general')
            ->assertOk()
            ->assertJsonPath('data.review_policy.room', 'auto_publish')
            ->assertJsonPath('data.review_policy.dish', 'staff_approval');
    }

    public function test_guest_and_unprivileged_staff_cannot_update_review_moderation_settings(): void
    {
        $payload = $this->generalSettingsPayload([
            'room_review_moderation' => 'auto_publish',
            'dish_review_moderation' => 'auto_publish',
        ]);

        $this->putJson('/api/admin/settings/general', $payload)->assertUnauthorized();

        Sanctum::actingAs($this->customer('no-admin@example.com'));
        $this->putJson('/api/admin/settings/general', $payload)->assertForbidden();
    }

    public function test_admin_can_toggle_review_moderation_modes_via_settings_api(): void
    {
        Sanctum::actingAs($this->admin());

        $this->putJson('/api/admin/settings/general', $this->generalSettingsPayload([
            'room_review_moderation' => 'auto_publish',
            'dish_review_moderation' => 'auto_publish',
        ]))->assertOk()
            ->assertJsonPath('data.room_review_moderation', 'auto_publish')
            ->assertJsonPath('data.dish_review_moderation', 'auto_publish');

        $this->assertDatabaseHas('general_settings', [
            'room_review_moderation' => 'auto_publish',
            'dish_review_moderation' => 'auto_publish',
        ]);
    }
}