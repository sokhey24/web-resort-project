<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Resort;
use Tests\TestCase;

class BranchSlugAndNotFoundTest extends TestCase
{
    protected Resort $resort;

    protected function setUp(): void
    {
        parent::setUp();

        $this->resort = Resort::create([
            'name' => 'Slug Resort',
            'slug' => 'slug-resort',
            'address' => 'Road 1',
            'city' => 'Phnom Penh',
            'status' => 'active',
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

    public function test_blank_slug_is_generated_from_name_and_kept_unique(): void
    {
        $first = $this->makeBranch(['name' => 'Bokor Sky Retreat']);
        $second = $this->makeBranch(['name' => 'Bokor Sky Retreat']);
        $explicit = $this->makeBranch(['name' => 'Another', 'slug' => 'custom-slug']);
        $symbols = $this->makeBranch(['name' => '!!!']);

        $this->assertSame('bokor-sky-retreat', $first->slug);
        $this->assertSame('bokor-sky-retreat-2', $second->slug);
        $this->assertSame('custom-slug', $explicit->slug);
        $this->assertSame('branch', $symbols->slug);
    }

    public function test_existing_slug_is_not_overwritten_on_update(): void
    {
        $branch = $this->makeBranch(['name' => 'Kampot Lodge']);
        $branch->update(['name' => 'Kampot Lodge Renamed']);

        $this->assertSame('kampot-lodge', $branch->fresh()->slug);
    }

    public function test_missing_branch_returns_masked_404_without_model_class_names(): void
    {
        $response = $this->getJson('/api/customer/branches/999999')->assertNotFound();

        $response->assertJson(['message' => 'The requested destination or resource was not found.']);
        $this->assertStringNotContainsString('App\\Models', $response->getContent());
        $this->assertStringNotContainsString('No query results', $response->getContent());
    }

    public function test_unknown_slug_returns_masked_404(): void
    {
        $response = $this->getJson('/api/customer/branches/does-not-exist')->assertNotFound();

        $this->assertStringNotContainsString('App\\Models', $response->getContent());
    }

    public function test_branch_resolves_by_id_and_slug(): void
    {
        $branch = $this->makeBranch(['name' => 'Siem Angkor Pavilion']);

        $this->getJson("/api/customer/branches/{$branch->id}")->assertOk();
        $this->getJson("/api/customer/branches/{$branch->slug}")->assertOk();
    }
}
