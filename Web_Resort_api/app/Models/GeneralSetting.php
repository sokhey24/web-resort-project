<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class GeneralSetting extends Model
{
    protected $fillable = [
        'resort_name',
        'resort_email',
        'resort_phone',
        'resort_address',
        'logo_path',
        'currency',
        'timezone',
        'language',
        'date_format',
        'check_in_time',
        'check_out_time',
        'tax_rate_percent',
        'service_charge_rate_percent',
        'food_tax_inclusive',
        'khr_rate',
        'maintenance_mode',
        'online_booking_enabled',
        'receipt_footer_note',
        'session_timeout_minutes',
        'room_review_moderation',
        'dish_review_moderation',
    ];

    protected $casts = [
        'tax_rate_percent' => 'float',
        'service_charge_rate_percent' => 'float',
        'food_tax_inclusive' => 'boolean',
        'khr_rate' => 'integer',
        'maintenance_mode' => 'boolean',
        'online_booking_enabled' => 'boolean',
        'session_timeout_minutes' => 'integer',
    ];

    public static function current(): self
    {
        return static::query()->orderBy('id')->first()
            ?? static::create([
                'resort_name' => 'Resort Management System',
                'resort_email' => 'info@resort.com',
                'resort_phone' => '+855 12 345 678',
                'resort_address' => 'Siem Reap, Cambodia',
                'currency' => 'USD',
                'timezone' => 'Asia/Phnom_Penh',
                'language' => 'en',
                'date_format' => 'YYYY-MM-DD',
                'check_in_time' => '14:00',
                'check_out_time' => '12:00',
                'tax_rate_percent' => 10,
                'service_charge_rate_percent' => 10,
                'khr_rate' => 4100,
                'maintenance_mode' => false,
                'online_booking_enabled' => true,
                'session_timeout_minutes' => 60,
                'room_review_moderation' => 'staff_approval',
                'dish_review_moderation' => 'staff_approval',
            ]);
    }

    public function taxRateDecimal(): float
    {
        return max(0, (float) $this->tax_rate_percent) / 100;
    }

    public function serviceChargeRateDecimal(): float
    {
        return max(0, (float) $this->service_charge_rate_percent) / 100;
    }

    public static function getTaxRate(): float
    {
        return static::current()->taxRateDecimal();
    }

    public static function getServiceChargeRate(): float
    {
        return static::current()->serviceChargeRateDecimal();
    }

    public function foodTaxInclusive(): bool
    {
        return (bool) ($this->food_tax_inclusive ?? false);
    }
}
