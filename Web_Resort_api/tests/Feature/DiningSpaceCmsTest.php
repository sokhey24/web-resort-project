<?php

namespace Tests\Feature;

use App\Http\Controllers\Api\Website\WebsiteContentController;
use App\Models\Role;
use App\Models\User;
use App\Models\WebsiteContent;
use Illuminate\Support\Facades\Cache;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DiningSpaceCmsTest extends TestCase
{
    private function admin(): User
    {
        $user = User::factory()->create();
        $role = Role::firstOrCreate(['name' => 'admin'], ['display_name' => 'Admin']);
        $user->roles()->attach($role->id);

        return $user;
    }

    private function customer(): User
    {
        $user = User::factory()->create();
        $role = Role::firstOrCreate(['name' => 'customer'], ['display_name' => 'Customer']);
        $user->roles()->attach($role->id);

        return $user;
    }

    /** @return list<array<string, string>> */
    private function validGalleryPayload(int $count = 1): array
    {
        $layouts = ['feature', 'wide', 'square', 'tall'];
        $items   = [];
        for ($i = 0; $i < $count; $i++) {
            $items[] = [
                'id'       => 'space-item-'.$i,
                'title'    => 'Title '.$i,
                'title_km' => 'ចំណងជើង '.$i,
                'layout'   => $layouts[$i % count($layouts)],
                'image'    => 'https://images.unsplash.com/photo-example-'.$i,
                'alt'      => 'Alt '.$i,
                'alt_km'   => 'អាល់ត ខ្មែរ '.$i,
                'extra'    => 'should-be-stripped',
            ];
        }

        return $items;
    }

    public function test_admin_can_upsert_dining_space_copy_and_gallery_and_public_index_reflects_changes(): void
    {
        Sanctum::actingAs($this->admin());

        $gallery = $this->validGalleryPayload(2);

        $this->postJson('/api/admin/website-content', [
            'section' => 'dining',
            'key'     => 'space_eyebrow',
            'value'   => 'Ambiance Updated',
        ])->assertOk();

        $this->postJson('/api/admin/website-content', [
            'section' => 'dining',
            'key'     => 'space_eyebrow_km',
            'value'   => 'បរិយាកាសថ្មី',
        ])->assertOk();

        $this->postJson('/api/admin/website-content', [
            'section' => 'dining',
            'key'     => 'space_title',
            'value'   => 'The Space Refined',
        ])->assertOk();

        $galleryResponse = $this->postJson('/api/admin/website-content', [
            'section' => 'dining',
            'key'     => 'space_gallery',
            'value'   => json_encode($gallery),
        ])->assertOk();

        $saved = json_decode((string) $galleryResponse->json('data.value'), true);
        $this->assertIsArray($saved);
        $this->assertArrayNotHasKey('extra', $saved[0]);

        $this->assertNull(Cache::get(WebsiteContentController::PUBLIC_CACHE_KEY));

        $this->getJson('/api/website-content')->assertOk()
            ->assertJsonPath('data.dining.space_eyebrow.value', 'Ambiance Updated')
            ->assertJsonPath('data.dining.space_eyebrow_km.value', 'បរិយាកាសថ្មី')
            ->assertJsonPath('data.dining.space_title.value', 'The Space Refined');

        $this->getJson('/api/website-content')
            ->assertOk()
            ->assertJsonPath('data.dining.space_gallery.value', $galleryResponse->json('data.value'));
    }

    public function test_guest_and_customer_cannot_upsert_dining_space_content(): void
    {
        $payload = [
            'section' => 'dining',
            'key'     => 'space_title',
            'value'   => 'Blocked',
        ];

        $this->postJson('/api/admin/website-content', $payload)->assertUnauthorized();

        Sanctum::actingAs($this->customer());
        $this->postJson('/api/admin/website-content', $payload)->assertForbidden();
    }

    public function test_space_gallery_validation_rejects_invalid_json_too_many_items_and_bad_layout(): void
    {
        Sanctum::actingAs($this->admin());

        $this->postJson('/api/admin/website-content', [
            'section' => 'dining',
            'key'     => 'space_gallery',
            'value'   => 'not-json',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['value']);

        $this->postJson('/api/admin/website-content', [
            'section' => 'dining',
            'key'     => 'space_gallery',
            'value'   => json_encode($this->validGalleryPayload(7)),
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['value']);

        $badLayout = $this->validGalleryPayload(1);
        $badLayout[0]['layout'] = 'panorama';

        $this->postJson('/api/admin/website-content', [
            'section' => 'dining',
            'key'     => 'space_gallery',
            'value'   => json_encode($badLayout),
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['value']);
    }

    public function test_upsert_returns_conflict_when_last_updated_at_is_stale(): void
    {
        $row = WebsiteContent::create([
            'section' => 'dining',
            'key'     => 'space_subtitle',
            'value'   => 'Original subtitle',
        ]);

        Sanctum::actingAs($this->admin());

        $stale = $row->updated_at->copy()->subHour()->toIso8601String();

        $this->postJson('/api/admin/website-content', [
            'section'         => 'dining',
            'key'             => 'space_subtitle',
            'value'           => 'Should not save',
            'last_updated_at' => $stale,
        ])
            ->assertStatus(409)
            ->assertJsonPath('error', 'CONFLICT_DETECTED');

        $this->assertDatabaseHas('website_contents', [
            'id'    => $row->id,
            'value' => 'Original subtitle',
        ]);
    }
}