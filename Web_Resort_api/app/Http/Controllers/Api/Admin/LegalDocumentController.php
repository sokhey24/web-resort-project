<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\LegalDocument;
use App\Support\MediaDisk;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
class LegalDocumentController extends Controller
{
    public function index(): JsonResponse
    {
        $docs = LegalDocument::query()
            ->with('lastUpdatedBy:id,name,email')
            ->orderBy('slug')
            ->get()
            ->map(fn (LegalDocument $doc) => $this->adminPayload($doc));

        return response()->json(['data' => $docs]);
    }

    public function update(Request $request, string $slug): JsonResponse
    {
        if (! LegalDocument::isAllowedSlug($slug)) {
            return response()->json(['message' => 'Legal document not found.'], 404);
        }

        $validated = $request->validate([
            'title_en' => ['required', 'string', 'max:255'],
            'title_km' => ['required', 'string', 'max:255'],
            'content_en' => ['required', 'string', 'max:500000'],
            'content_km' => ['required', 'string', 'max:500000'],
            'summary_en' => ['nullable', 'string', 'max:2000'],
            'summary_km' => ['nullable', 'string', 'max:2000'],
            'cover_image' => ['nullable', 'string', 'max:1000'],
            'is_published' => ['sometimes', 'boolean'],
        ]);

        $doc = LegalDocument::query()->where('slug', $slug)->firstOrFail();
        $before = $doc->only(['title_en', 'title_km', 'is_published']);

        if (array_key_exists('cover_image', $validated)) {
            $newCover = ($validated['cover_image'] ?? '') !== '' ? $validated['cover_image'] : null;
            if ($newCover !== $doc->cover_image) {
                $this->deleteStoredCoverIfAny($doc->cover_image);
            }
        }

        $doc->fill([
            'title_en' => $validated['title_en'],
            'title_km' => $validated['title_km'],
            'content_en' => $validated['content_en'],
            'content_km' => $validated['content_km'],
            'summary_en' => $validated['summary_en'] ?? null,
            'summary_km' => $validated['summary_km'] ?? null,
            'cover_image' => array_key_exists('cover_image', $validated)
                ? ($validated['cover_image'] !== '' ? $validated['cover_image'] : null)
                : $doc->cover_image,
            'is_published' => array_key_exists('is_published', $validated)
                ? (bool) $validated['is_published']
                : $doc->is_published,
            'last_updated_by' => $request->user()?->id,
        ]);
        $doc->save();

        Cache::forget($this->publicCacheKey($slug));

        ActivityLog::create([
            'user_id' => $request->user()?->id,
            'action' => 'legal_document.updated',
            'model_type' => LegalDocument::class,
            'model_id' => $doc->id,
            'description' => "Updated legal document: {$slug}",
            'changes' => ['before' => $before, 'after' => $doc->only(['title_en', 'title_km', 'is_published'])],
            'ip_address' => $request->ip(),
            'user_agent' => (string) $request->userAgent(),
        ]);

        $doc->load('lastUpdatedBy:id,name,email');

        return response()->json(['data' => $this->adminPayload($doc)]);
    }

    public function uploadCover(Request $request, string $slug): JsonResponse
    {
        if (! LegalDocument::isAllowedSlug($slug)) {
            return response()->json(['message' => 'Legal document not found.'], 404);
        }

        $request->validate([
            'image' => ['required', 'image', 'mimes:jpeg,jpg,png,webp', 'max:5120'],
        ]);

        $doc = LegalDocument::query()->where('slug', $slug)->firstOrFail();
        $this->deleteStoredCoverIfAny($doc->cover_image);

        $path = $request->file('image')->store("legal/{$slug}", MediaDisk::DISK);
        $cdnUrl = MediaDisk::url($path);
        $doc->cover_image = $cdnUrl;
        $doc->last_updated_by = $request->user()?->id;
        $doc->save();

        Cache::forget($this->publicCacheKey($slug));

        ActivityLog::create([
            'user_id' => $request->user()?->id,
            'action' => 'legal_document.cover_updated',
            'model_type' => LegalDocument::class,
            'model_id' => $doc->id,
            'description' => "Updated legal cover image: {$slug}",
            'changes' => ['cover_image' => $cdnUrl],
            'ip_address' => $request->ip(),
            'user_agent' => (string) $request->userAgent(),
        ]);

        $doc->load('lastUpdatedBy:id,name,email');

        return response()->json(['data' => $this->adminPayload($doc)]);
    }

    protected function deleteStoredCoverIfAny(?string $coverImage): void
    {
        MediaDisk::deleteByReference($coverImage);
    }

    public static function publicCacheKey(string $slug): string
    {
        return "legal_{$slug}";
    }

    /**
     * @return array<string, mixed>
     */
    protected function adminPayload(LegalDocument $doc): array
    {
        return [
            'id' => $doc->id,
            'slug' => $doc->slug,
            'title_en' => $doc->title_en,
            'title_km' => $doc->title_km,
            'content_en' => $doc->content_en,
            'content_km' => $doc->content_km,
            'summary_en' => $doc->summary_en,
            'summary_km' => $doc->summary_km,
            'cover_image' => $doc->cover_image,
            'cover_image_url' => MediaDisk::url($doc->cover_image),
            'is_published' => (bool) $doc->is_published,
            'updated_at' => $doc->updated_at?->toIso8601String(),
            'last_updated_by' => $doc->last_updated_by,
            'last_updated_by_user' => $doc->lastUpdatedBy ? [
                'id' => $doc->lastUpdatedBy->id,
                'name' => $doc->lastUpdatedBy->name,
                'email' => $doc->lastUpdatedBy->email,
            ] : null,
        ];
    }
}