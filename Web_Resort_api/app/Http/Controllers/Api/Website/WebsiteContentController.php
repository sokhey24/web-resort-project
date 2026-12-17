<?php

namespace App\Http\Controllers\Api\Website;

use App\Http\Controllers\Controller;
use App\Models\WebsiteContent;
use App\Support\MediaDisk;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Validation\ValidationException;

class WebsiteContentController extends Controller
{
    public const PUBLIC_CACHE_KEY = 'website_content_all';

    public const PUBLIC_CACHE_SECONDS = 300;

    // GET /website-content and GET /admin/website-content — all content grouped by section
    public function index(Request $request): JsonResponse
    {
        if ($request->is('api/admin/*')) {
            return $this->contentJson($this->groupAllContent());
        }

        $grouped = Cache::remember(
            self::PUBLIC_CACHE_KEY,
            self::PUBLIC_CACHE_SECONDS,
            fn () => $this->groupAllContent()
        );

        return $this->contentJson($grouped);
    }

    // POST /admin/website-content — upsert one field
    public function upsert(Request $request): JsonResponse
    {
        $request->validate([
            'section'          => 'required|string|max:100',
            'key'              => 'required|string|max:100',
            'value'            => 'nullable|string',
            'last_updated_at'  => 'nullable|string',
            'expected_version' => 'nullable|string',
            'image'            => [
                'nullable',
                function ($attribute, $value, $fail) {
                    if (!$value || !($value instanceof \Illuminate\Http\UploadedFile)) return;
                    $mime    = $value->getMimeType() ?? '';
                    $isVideo = str_starts_with($mime, 'video/');
                    $isImage = in_array($mime, ['image/jpeg','image/png','image/gif','image/svg+xml','image/webp']);
                    if (!$isVideo && !$isImage) {
                        $fail('The file must be an image (jpeg, png, gif, svg, webp) or video (mp4, webm, mov).');
                        return;
                    }
                    $maxBytes = $isVideo ? 200 * 1024 * 1024 : 10 * 1024 * 1024; // 200MB video / 10MB image
                    if ($value->getSize() > $maxBytes) {
                        $fail('The file may not be larger than ' . ($isVideo ? '200MB' : '10MB') . '.');
                    }
                },
            ],
        ]);

        $row = WebsiteContent::firstOrNew([
            'section' => $request->section,
            'key'     => $request->key,
        ]);

        if ($row->exists) {
            $clientStamp = $request->input('last_updated_at') ?? $request->input('expected_version');
            if ($clientStamp !== null && $clientStamp !== '') {
                try {
                    $currentUpdatedAt = Carbon::parse($row->updated_at)->timestamp;
                    $clientUpdatedAt    = Carbon::parse($clientStamp)->timestamp;
                    if ($currentUpdatedAt > $clientUpdatedAt) {
                        return response()->json([
                            'error'   => 'CONFLICT_DETECTED',
                            'message' => 'The website content was modified by another administrator. Please refresh before saving.',
                        ], 409);
                    }
                } catch (\Throwable) {
                    return response()->json([
                        'error'   => 'INVALID_VERSION',
                        'message' => 'Invalid last_updated_at timestamp.',
                    ], 422);
                }
            }
        }

        if ($request->filled('value')) {
            $value = $request->value;
            if ($request->section === 'activities' && $request->key === 'items') {
                $value = $this->mergeActivitiesItemsJson($row->exists ? $row->value : null, $value);
            }
            if ($request->section === 'dining' && $request->key === 'space_gallery') {
                $value = $this->normalizeDiningSpaceGalleryJson($value);
            }
            $row->value = $value;
        }

        if ($request->hasFile('image')) {
            if ($row->image_path) {
                MediaDisk::delete($row->image_path);
            }
            $file     = $request->file('image');
            $isVideo  = str_starts_with($file->getMimeType(), 'video/');
            $folder   = $isVideo ? "website/{$request->section}/videos" : "website/{$request->section}";
            $row->image_path = $file->store($folder, MediaDisk::DISK);
        }

        $row->save();

        self::forgetPublicCache();

        return response()->json(['data' => $row->fresh()]);
    }

    // DELETE /admin/website-content/{websiteContent}/image
    public function deleteImage(WebsiteContent $websiteContent): JsonResponse
    {
        if ($websiteContent->image_path) {
            MediaDisk::delete($websiteContent->image_path);
            $websiteContent->update(['image_path' => null]);
        }

        self::forgetPublicCache();

        return response()->json(['data' => $websiteContent->fresh()]);
    }

    public static function forgetPublicCache(): void
    {
        Cache::forget(self::PUBLIC_CACHE_KEY);

        try {
            Cache::tags(['website_content'])->flush();
        } catch (\Throwable) {
            // file / database / array drivers do not support tags
        }
    }

    private function groupAllContent(): array
    {
        $rows    = WebsiteContent::all();
        $grouped = [];
        foreach ($rows as $row) {
            $grouped[$row->section][$row->key] = [
                'id'         => $row->id,
                'value'      => $row->value,
                'image_url'  => $row->image_url,
                'updated_at' => $row->updated_at?->toIso8601String(),
            ];
        }

        return $grouped;
    }

    private function contentJson(array $grouped): JsonResponse
    {
        return response()
            ->json(['data' => $grouped])
            ->header('Cache-Control', 'private, no-cache, must-revalidate')
            ->header('Pragma', 'no-cache');
    }

    /**
     * Preserve CMS-only fields (badges, subtitles, etc.) when the catalog editor saves tabular updates.
     */
    private function mergeActivitiesItemsJson(?string $existingValue, string $incomingValue): string
    {
        $existingItems = [];
        if ($existingValue) {
            $decoded = json_decode($existingValue, true);
            if (is_array($decoded)) {
                $existingItems = $decoded;
            }
        }

        $incomingItems = json_decode($incomingValue, true);
        if (! is_array($incomingItems)) {
            return $incomingValue;
        }

        $existingById = [];
        foreach ($existingItems as $item) {
            if (! is_array($item)) {
                continue;
            }
            $id = $item['id'] ?? null;
            if (is_string($id) && $id !== '') {
                $existingById[$id] = $item;
            }
        }

        $merged = [];
        foreach ($incomingItems as $item) {
            if (! is_array($item)) {
                continue;
            }
            $id = $item['id'] ?? null;
            if (is_string($id) && $id !== '' && isset($existingById[$id])) {
                $merged[] = array_merge($existingById[$id], $item);
            } else {
                $merged[] = $item;
            }
        }

        return json_encode($merged, JSON_UNESCAPED_UNICODE);
    }

    /**
     * Validate and sanitize dining "Ambiance / The Space" gallery JSON for CMS storage.
     */
    private function normalizeDiningSpaceGalleryJson(string $value): string
    {
        $decoded = json_decode($value, true);
        if (json_last_error() !== JSON_ERROR_NONE || ! is_array($decoded)) {
            throw ValidationException::withMessages([
                'value' => ['The space gallery must be a valid JSON array.'],
            ]);
        }

        if (count($decoded) > 6) {
            throw ValidationException::withMessages([
                'value' => ['The space gallery may not contain more than 6 items.'],
            ]);
        }

        $allowedLayouts = ['feature', 'wide', 'square', 'tall'];
        $allowedKeys    = ['id', 'title', 'title_km', 'alt', 'alt_km', 'layout', 'image'];
        $sanitized      = [];

        foreach ($decoded as $index => $item) {
            if (! is_array($item)) {
                throw ValidationException::withMessages([
                    'value' => ["Gallery item at index {$index} must be an object."],
                ]);
            }

            $layout = $item['layout'] ?? null;
            if (! is_string($layout) || ! in_array($layout, $allowedLayouts, true)) {
                throw ValidationException::withMessages([
                    'value' => ["Gallery item at index {$index} has an invalid layout."],
                ]);
            }

            $clean = [];
            foreach ($allowedKeys as $key) {
                if (! array_key_exists($key, $item)) {
                    continue;
                }
                $field = $item[$key];
                if (is_string($field) || is_numeric($field)) {
                    $clean[$key] = (string) $field;
                }
            }
            $clean['layout'] = $layout;
            $sanitized[]     = $clean;
        }

        return json_encode($sanitized, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }
}
