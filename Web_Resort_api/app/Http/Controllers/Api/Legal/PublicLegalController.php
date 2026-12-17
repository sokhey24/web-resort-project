<?php

namespace App\Http\Controllers\Api\Legal;

use App\Http\Controllers\Api\Admin\LegalDocumentController;
use App\Http\Controllers\Controller;
use App\Models\LegalDocument;
use App\Support\MediaDisk;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;

class PublicLegalController extends Controller
{
    public function show(string $slug): JsonResponse
    {
        if (! LegalDocument::isAllowedSlug($slug)) {
            return response()->json(['message' => 'Legal document not found.'], 404);
        }

        $payload = Cache::remember(
            LegalDocumentController::publicCacheKey($slug),
            3600,
            function () use ($slug) {
                $doc = LegalDocument::query()
                    ->where('slug', $slug)
                    ->where('is_published', true)
                    ->first();

                if (! $doc) {
                    return null;
                }

                return $this->publicPayload($doc);
            }
        );

        if ($payload === null) {
            return response()->json(['message' => 'Legal document not found.'], 404);
        }

        return response()->json(['data' => $payload]);
    }

    /**
     * @return array<string, mixed>
     */
    protected function publicPayload(LegalDocument $doc): array
    {
        return [
            'slug' => $doc->slug,
            'title_en' => $doc->title_en,
            'title_km' => $doc->title_km,
            'summary_en' => $doc->summary_en,
            'summary_km' => $doc->summary_km,
            'content_en' => $doc->content_en,
            'content_km' => $doc->content_km,
            'cover_image' => MediaDisk::url($doc->cover_image),
            'content_html_en' => Str::markdown($doc->content_en ?? ''),
            'content_html_km' => Str::markdown($doc->content_km ?? ''),
            'updated_at' => $doc->updated_at?->toIso8601String(),
        ];
    }
}