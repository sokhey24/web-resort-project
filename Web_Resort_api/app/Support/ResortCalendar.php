<?php

namespace App\Support;

use Carbon\CarbonImmutable;

/**
 * Timestamps are stored in UTC, but a hotel "day" is a calendar day in the resort's timezone.
 */
final class ResortCalendar
{
    /**
     * UTC bounds of one resort-local calendar day as a half-open interval [start, end),
     * formatted for direct use in query comparisons against UTC datetime columns.
     *
     * @return array{0: string, 1: string}
     */
    public static function dayHalfOpenIntervalUtc(string $dateYmd, ?string $timezone = null): array
    {
        $tz = $timezone ?: (string) config('app.resort_timezone', config('app.timezone', 'UTC'));

        $start = CarbonImmutable::createFromFormat('Y-m-d', $dateYmd, $tz)->startOfDay();
        $end = $start->addDay();

        return [
            $start->utc()->format('Y-m-d H:i:s'),
            $end->utc()->format('Y-m-d H:i:s'),
        ];
    }
}
