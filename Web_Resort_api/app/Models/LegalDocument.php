<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LegalDocument extends Model
{
    public const SLUG_PRIVACY = 'privacy-policy';

    public const SLUG_TERMS = 'terms-conditions';

    public const SLUG_CANCELLATION = 'cancellation-policy';

    /** @var list<string> */
    public const SLUGS = [
        self::SLUG_PRIVACY,
        self::SLUG_TERMS,
        self::SLUG_CANCELLATION,
    ];

    protected $fillable = [
        'slug',
        'title_en',
        'title_km',
        'content_en',
        'content_km',
        'summary_en',
        'summary_km',
        'cover_image',
        'is_published',
        'last_updated_by',
    ];

    protected $casts = [
        'is_published' => 'boolean',
    ];

    public function lastUpdatedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'last_updated_by');
    }

    public static function isAllowedSlug(string $slug): bool
    {
        return in_array($slug, self::SLUGS, true);
    }
}