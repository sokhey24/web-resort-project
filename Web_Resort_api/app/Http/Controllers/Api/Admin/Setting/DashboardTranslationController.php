<?php

namespace App\Http\Controllers\Api\Admin\Setting;

use App\Http\Controllers\Controller;
use App\Services\DashboardTranslationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class DashboardTranslationController extends Controller
{
    public function __construct(
        protected DashboardTranslationService $translations
    ) {}

    public function index(): JsonResponse
    {
        return response()->json([
            'data' => $this->translations->groupedDictionary(),
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $raw = $request->all();
        $updates = (is_array($raw) && array_key_exists('translations', $raw) && is_array($raw['translations']))
            ? $raw['translations']
            : $raw;

        if (! is_array($updates) || ! array_is_list($updates) || $updates === []) {
            return response()->json([
                'message' => 'Request body must be a non-empty array of translation updates.',
            ], 422);
        }

        $request->merge(['_ui_translation_updates' => $updates]);

        $validated = $request->validate([
            '_ui_translation_updates' => ['required', 'array', 'min:1'],
            '_ui_translation_updates.*.key' => [
                'required',
                'string',
                'max:255',
                Rule::exists('dashboard_translations', 'key'),
            ],
            '_ui_translation_updates.*.custom_text_en' => ['nullable', 'string', 'max:10000'],
            '_ui_translation_updates.*.custom_text_km' => ['nullable', 'string', 'max:10000'],
        ]);

        $data = $this->translations->applyUpdates($validated['_ui_translation_updates']);

        return response()->json([
            'data' => $data,
            'message' => 'Dashboard UI translations updated.',
        ]);
    }

    public function storeKey(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'group' => ['required', 'string', 'max:64', 'regex:/^[a-z][a-z0-9_]*$/'],
            'key' => ['required', 'string', 'max:255', 'unique:dashboard_translations,key'],
            'default_text_en' => ['required', 'string', 'max:10000'],
            'custom_text_en' => ['nullable', 'string', 'max:10000'],
            'custom_text_km' => ['nullable', 'string', 'max:10000'],
        ]);

        $group = $validated['group'];
        $key = $validated['key'];

        if (! str_starts_with($key, $group.'.')) {
            throw ValidationException::withMessages([
                'key' => ['The key must start with the selected group prefix (e.g. '.$group.'.my_label).'],
            ]);
        }

        $data = $this->translations->createEntry($validated);

        return response()->json([
            'data' => $data,
            'message' => 'Dashboard translation key created.',
        ], 201);
    }

    public function reset(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'keys' => ['sometimes', 'array'],
            'keys.*' => [
                'string',
                'max:255',
                Rule::exists('dashboard_translations', 'key'),
            ],
            'groups' => ['sometimes', 'array'],
            'groups.*' => [
                'string',
                'max:64',
                Rule::exists('dashboard_translations', 'group'),
            ],
        ]);

        $keys = $validated['keys'] ?? null;
        $groups = $validated['groups'] ?? null;

        if (($keys === null || $keys === []) && ($groups === null || $groups === [])) {
            return response()->json([
                'message' => 'Provide at least one key or group to reset.',
            ], 422);
        }

        $data = $this->translations->reset($keys, $groups);

        return response()->json([
            'data' => $data,
            'message' => 'Dashboard UI translations reset to defaults.',
        ]);
    }
}