<?php

namespace Tests\Unit;

use App\Models\Branch;
use App\Models\GeneralSetting;
use App\Models\Resort;
use App\Services\GeminiConciergeService;
use App\Services\PricingService;
use ReflectionMethod;
use Tests\TestCase;

class GeminiConciergeContactHygieneTest extends TestCase
{
    public function test_branch_without_phone_uses_settings_inquiry_line_not_synthetic_id(): void
    {
        $resort = Resort::create([
            'name' => 'Solara',
            'slug' => 'solara-ai-'.uniqid(),
            'address' => 'a',
            'city' => 'Phnom Penh',
            'phone' => '+855 23 216 123',
        ]);
        GeneralSetting::query()->delete();
        GeneralSetting::create([
            'resort_name' => 'Solara',
            'resort_email' => 'concierge@solararesort.com',
            'resort_phone' => '+855 23 216 123',
            'currency' => 'USD',
            'timezone' => 'Asia/Phnom_Penh',
            'language' => 'en',
            'date_format' => 'YYYY-MM-DD',
            'check_in_time' => '14:00',
            'check_out_time' => '12:00',
            'tax_rate_percent' => 10,
            'service_charge_rate_percent' => 10,
            'khr_rate' => 4100,
            'session_timeout_minutes' => 60,
        ]);

        $branch = Branch::create([
            'resort_id' => $resort->id,
            'name' => 'Riverside',
            'address' => 'River Road',
            'status' => 'active',
            'is_active' => true,
            'phone' => null,
        ]);

        $service = app(GeminiConciergeService::class);
        $method = new ReflectionMethod($service, 'buildLiveResortContext');
        $method->setAccessible(true);
        $context = $method->invoke($service, (int) $branch->id, null);

        $this->assertStringContainsString('Reception: +855 23 216 123', $context);
        $this->assertStringNotContainsString('+855 23 888', $context);
        $this->assertStringNotContainsString('+855 23 999 888', $context);
        $this->assertStringNotContainsString('+855 12 345 678', $context);
    }

    public function test_demo_placeholder_phones_are_not_published(): void
    {
        GeneralSetting::query()->delete();
        GeneralSetting::create([
            'resort_name' => 'Demo',
            'resort_email' => 'info@resort.com',
            'resort_phone' => '+855 12 345 678',
            'currency' => 'USD',
            'timezone' => 'Asia/Phnom_Penh',
            'language' => 'en',
            'date_format' => 'YYYY-MM-DD',
            'check_in_time' => '14:00',
            'check_out_time' => '12:00',
            'tax_rate_percent' => 10,
            'service_charge_rate_percent' => 10,
            'khr_rate' => 4100,
            'session_timeout_minutes' => 60,
        ]);

        $service = new GeminiConciergeService(app(PricingService::class));
        $method = new ReflectionMethod($service, 'resolveInquiryContacts');
        $method->setAccessible(true);
        $contacts = $method->invoke($service);

        $this->assertNull($contacts['phone']);
    }
}
