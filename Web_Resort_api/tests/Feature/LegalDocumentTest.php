<?php

namespace Tests\Feature;

use App\Models\LegalDocument;
use App\Models\Role;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class LegalDocumentTest extends TestCase
{
    protected function admin(): User
    {
        $user = User::create([
            'name' => 'Legal Admin',
            'email' => 'legal-admin-'.uniqid().'@example.com',
            'password' => bcrypt('password'),
        ]);
        $role = Role::firstOrCreate(['name' => 'admin'], ['display_name' => 'Admin']);
        $user->roles()->attach($role->id);

        return $user;
    }

    protected function readOnlyStaff(): User
    {
        $user = User::create([
            'name' => 'Reception',
            'email' => 'reception-'.uniqid().'@example.com',
            'password' => bcrypt('password'),
        ]);
        $role = Role::firstOrCreate(['name' => 'resort_staff'], ['display_name' => 'Resort Staff']);
        $user->roles()->attach($role->id);

        return $user;
    }

    public function test_public_can_fetch_published_legal_document(): void
    {
        $this->seed(\Database\Seeders\LegalDocumentSeeder::class);

        $this->getJson('/api/customer/legal/privacy-policy')
            ->assertOk()
            ->assertJsonPath('data.slug', 'privacy-policy')
            ->assertJsonStructure(['data' => ['title_en', 'content_html_en', 'cover_image']]);
    }

    public function test_admin_can_update_legal_document_and_bust_cache(): void
    {
        $this->seed([
            \Database\Seeders\PermissionSeeder::class,
            \Database\Seeders\RoleSeeder::class,
            \Database\Seeders\LegalDocumentSeeder::class,
        ]);
        Cache::put('legal_privacy-policy', ['stale' => true], 3600);

        $admin = $this->admin();
        Sanctum::actingAs($admin);

        $this->putJson('/api/admin/legal-documents/privacy-policy', [
            'title_en' => 'Updated Privacy',
            'title_km' => 'គោលការណ៍ថ្មី',
            'content_en' => '## Custom privacy body',
            'content_km' => '## ខ្លឹមសារថ្មី',
            'summary_en' => 'Updated summary',
            'summary_km' => 'សង្ខេបថ្មី',
            'cover_image' => 'https://images.unsplash.com/photo-example',
        ])
            ->assertJsonPath('data.cover_image', 'https://images.unsplash.com/photo-example')
            ->assertOk()
            ->assertJsonPath('data.title_en', 'Updated Privacy');

        $this->assertNull(Cache::get('legal_privacy-policy'));

        $this->getJson('/api/customer/legal/privacy-policy')
            ->assertOk()
            ->assertJsonPath('data.title_en', 'Updated Privacy')
            ->assertJsonPath('data.cover_image', 'https://images.unsplash.com/photo-example');
    }

    public function test_admin_can_upload_legal_cover_to_r2_and_bust_cache(): void
    {
        Storage::fake('r2');
        config(['filesystems.disks.r2.url' => 'https://cdn.test.example']);

        $this->seed([
            \Database\Seeders\PermissionSeeder::class,
            \Database\Seeders\RoleSeeder::class,
            \Database\Seeders\LegalDocumentSeeder::class,
        ]);
        Cache::put('legal_privacy-policy', ['stale' => true], 3600);

        Sanctum::actingAs($this->admin());

        $file = UploadedFile::fake()->image('hero.jpg', 1920, 800);

        $response = $this->postJson('/api/admin/legal-documents/privacy-policy/cover', [
            'image' => $file,
        ]);

        $response->assertOk();
        $storedUrl = (string) $response->json('data.cover_image');
        $this->assertStringStartsWith('https://cdn.test.example/legal/privacy-policy/', $storedUrl);
        $this->assertNull(Cache::get('legal_privacy-policy'));

        $key = substr($storedUrl, strlen('https://cdn.test.example/'));
        Storage::disk('r2')->assertExists($key);

        $this->getJson('/api/customer/legal/privacy-policy')
            ->assertOk()
            ->assertJsonPath('data.cover_image', $storedUrl);
    }

    public function test_read_only_staff_cannot_update_legal_document(): void
    {
        $this->seed([
            \Database\Seeders\PermissionSeeder::class,
            \Database\Seeders\RoleSeeder::class,
            \Database\Seeders\LegalDocumentSeeder::class,
        ]);
        $staff = $this->readOnlyStaff();
        Sanctum::actingAs($staff);

        $this->putJson('/api/admin/legal-documents/privacy-policy', [
            'title_en' => 'Blocked',
            'title_km' => 'Blocked',
            'content_en' => 'x',
            'content_km' => 'x',
        ])->assertStatus(403);
    }
}