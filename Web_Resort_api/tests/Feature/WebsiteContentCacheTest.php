<?php

namespace Tests\Feature;

use App\Http\Controllers\Api\Website\WebsiteContentController;
use App\Models\Role;
use App\Models\User;
use App\Models\WebsiteContent;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class WebsiteContentCacheTest extends TestCase
{
    public function test_public_index_sets_no_cache_headers_and_warm_cache(): void
    {
        WebsiteContent::create([
            'section' => 'hero',
            'key' => 'title',
            'value' => 'Find Your Sanctuary',
        ]);

        $response = $this->getJson('/api/website-content');

        $response->assertOk()
            ->assertJsonPath('data.hero.title.value', 'Find Your Sanctuary');

        $cacheControl = strtolower((string) $response->headers->get('Cache-Control'));
        $this->assertStringContainsString('no-cache', $cacheControl);
        $this->assertNotNull(Cache::get(WebsiteContentController::PUBLIC_CACHE_KEY));
    }

    public function test_upsert_clears_public_content_cache(): void
    {
        WebsiteContent::create([
            'section' => 'hero',
            'key' => 'title',
            'value' => 'Original',
        ]);

        $this->getJson('/api/website-content')->assertOk();
        $this->assertNotNull(Cache::get(WebsiteContentController::PUBLIC_CACHE_KEY));

        Sanctum::actingAs($this->admin());

        $this->postJson('/api/admin/website-content', [
            'section' => 'hero',
            'key' => 'title',
            'value' => 'Updated sanctuary headline',
        ])->assertOk();

        $this->assertNull(Cache::get(WebsiteContentController::PUBLIC_CACHE_KEY));

        $this->getJson('/api/website-content')
            ->assertOk()
            ->assertJsonPath('data.hero.title.value', 'Updated sanctuary headline');
    }

    public function test_delete_image_clears_public_content_cache(): void
    {
        Storage::fake('r2');

        $row = WebsiteContent::create([
            'section' => 'about',
            'key' => 'hero_image',
            'value' => null,
            'image_path' => 'website/about/banner.jpg',
        ]);

        $this->getJson('/api/website-content')->assertOk();
        $this->assertNotNull(Cache::get(WebsiteContentController::PUBLIC_CACHE_KEY));

        Sanctum::actingAs($this->admin());

        $this->deleteJson('/api/admin/website-content/'.$row->id.'/image')->assertOk();

        $this->assertNull(Cache::get(WebsiteContentController::PUBLIC_CACHE_KEY));
    }

    private function admin(): User
    {
        $role = Role::firstOrCreate(['name' => 'admin'], ['display_name' => 'Admin']);
        $user = User::factory()->create();
        $user->roles()->attach($role->id);

        return $user;
    }
}
