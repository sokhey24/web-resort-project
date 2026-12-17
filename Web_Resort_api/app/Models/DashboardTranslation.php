<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DashboardTranslation extends Model
{
    public const CACHE_KEY = 'dashboard_ui_translations_dict';

    public const CACHE_TTL_SECONDS = 86400;

    protected $fillable = [
        'group',
        'key',
        'default_text_en',
        'custom_text_en',
        'custom_text_km',
    ];

    /**
     * @return array<string, mixed>
     */
    public function toDictionaryEntry(): array
    {
        return [
            'key' => $this->key,
            'default_text_en' => $this->default_text_en,
            'custom_text_en' => $this->custom_text_en,
            'custom_text_km' => $this->custom_text_km,
            'text_en' => $this->custom_text_en ?? $this->default_text_en,
            'text_km' => $this->custom_text_km,
        ];
    }
}