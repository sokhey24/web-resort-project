<?php

namespace App\Http\Controllers\Api\Resort;

use App\Http\Controllers\Controller;
use App\Models\GeneralSetting;
use App\Services\ReviewModerationConfig;
use App\Support\MediaDisk;
use Illuminate\Http\JsonResponse;

class SettingController extends Controller
{
    /** Public operational + pricing settings for guest apps. */
    public function general(): JsonResponse
    {
        return response()->json(['data' => $this->publicPayload(GeneralSetting::current())]);
    }

    /**
     * @return array<string, mixed>
     */
    protected function publicPayload(GeneralSetting $settings): array
    {
        $moderation = app(ReviewModerationConfig::class);

        return [
            'resort_name' => $settings->resort_name,
            'logo_url' => MediaDisk::url($settings->logo_path),
            'currency' => $settings->currency,
            'timezone' => $settings->timezone,
            'language' => $settings->language,
            'date_format' => $settings->date_format,
            'check_in_time' => $settings->check_in_time,
            'check_out_time' => $settings->check_out_time,
            'tax_rate' => $settings->taxRateDecimal(),
            'service_charge_rate' => $settings->serviceChargeRateDecimal(),
            'tax_inclusive' => $settings->foodTaxInclusive(),
            'khr_rate' => (int) $settings->khr_rate,
            'review_policy' => [
                'room' => $moderation->roomMode(),
                'dish' => $moderation->dishMode(),
            ],
        ];
    }
}
