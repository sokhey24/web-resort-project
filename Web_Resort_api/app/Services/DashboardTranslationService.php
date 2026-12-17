<?php

namespace App\Services;

use App\Models\DashboardTranslation;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

class DashboardTranslationService
{
    public function forgetCache(): void
    {
        Cache::forget(DashboardTranslation::CACHE_KEY);
    }

    /**
     * @return array<string, array<int, array<string, mixed>>>
     */
    public function groupedDictionary(): array
    {
        return Cache::remember(
            DashboardTranslation::CACHE_KEY,
            DashboardTranslation::CACHE_TTL_SECONDS,
            fn () => $this->buildGroupedFromDatabase()
        );
    }

    /**
     * @return array<string, array<int, array<string, mixed>>>
     */
    public function buildGroupedFromDatabase(): array
    {
        /** @var Collection<int, DashboardTranslation> $rows */
        $rows = DashboardTranslation::query()
            ->orderBy('group')
            ->orderBy('key')
            ->get();

        $grouped = [];

        foreach ($rows as $row) {
            $grouped[$row->group][] = $row->toDictionaryEntry();
        }

        return $grouped;
    }

    /**
     * @param  list<array{key: string, custom_text_en?: string|null, custom_text_km?: string|null}>  $updates
     * @return array<string, array<int, array<string, mixed>>>
     */
    public function applyUpdates(array $updates): array
    {
        $keys = collect($updates)->pluck('key')->unique()->values()->all();

        DB::transaction(function () use ($updates, $keys) {
            $byKey = DashboardTranslation::query()
                ->whereIn('key', $keys)
                ->get()
                ->keyBy('key');

            foreach ($updates as $item) {
                $row = $byKey->get($item['key']);
                if (! $row) {
                    continue;
                }

                if (array_key_exists('custom_text_en', $item)) {
                    $row->custom_text_en = $this->nullableTrimmed($item['custom_text_en']);
                }
                if (array_key_exists('custom_text_km', $item)) {
                    $row->custom_text_km = $this->nullableTrimmed($item['custom_text_km']);
                }

                $row->save();
            }
        });

        $this->forgetCache();

        return $this->buildGroupedFromDatabase();
    }

    /**
     * @param  list<string>|null  $keys
     * @param  list<string>|null  $groups
     * @return array<string, array<int, array<string, mixed>>>
     */
    /**
     * @param  array{group: string, key: string, default_text_en: string, custom_text_en?: string|null, custom_text_km?: string|null}  $data
     * @return array<string, array<int, array<string, mixed>>>
     */
    public function createEntry(array $data): array
    {
        DashboardTranslation::query()->create([
            'group' => $data['group'],
            'key' => $data['key'],
            'default_text_en' => trim($data['default_text_en']),
            'custom_text_en' => $this->nullableTrimmed($data['custom_text_en'] ?? null),
            'custom_text_km' => $this->nullableTrimmed($data['custom_text_km'] ?? null),
        ]);

        $this->forgetCache();

        return $this->buildGroupedFromDatabase();
    }

    /**
     * @param  list<string>|null  $keys
     * @param  list<string>|null  $groups
     * @return array<string, array<int, array<string, mixed>>>
     */
    public function reset(?array $keys = null, ?array $groups = null): array
    {
        $query = DashboardTranslation::query();
        $hasKeys = $keys !== null && $keys !== [];
        $hasGroups = $groups !== null && $groups !== [];

        if ($hasKeys && $hasGroups) {
            $query->where(function ($inner) use ($keys, $groups) {
                $inner->whereIn('key', $keys)->orWhereIn('group', $groups);
            });
        } elseif ($hasKeys) {
            $query->whereIn('key', $keys);
        } else {
            $query->whereIn('group', $groups);
        }

        $query->update([
            'custom_text_en' => null,
            'custom_text_km' => null,
            'updated_at' => now(),
        ]);

        $this->forgetCache();

        return $this->buildGroupedFromDatabase();
    }

    protected function nullableTrimmed(mixed $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $trimmed = trim((string) $value);

        return $trimmed === '' ? null : $trimmed;
    }
}