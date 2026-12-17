<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\Branch;
use App\Models\Resort;
use App\Models\User;
use Illuminate\Support\Str;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Writer\XLSX\Writer as XlsxWriter;

class ReportExportService
{
    /** @var string[] */
    public const SHEET_ORDER = [
        'Summary',
        'Daily',
        'Bookings',
        'Revenue',
        'Rooms',
        'Guests',
        'Booking Details',
    ];

    public function __construct(protected ReportService $reports) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    public function buildPayload(array $filters, ?User $user, ?string $bookingSearch = null): array
    {
        $report = $this->reports->fullReport($filters, $user, 1, 10000);
        $daily = $this->reports->dailyBreakdown($filters, $user, 1, 10000);
        $bookings = $this->reports->bookingsForExport($filters, $user, $bookingSearch, 5000);

        $resortName = 'All Resorts';
        if (! empty($filters['resort_id'])) {
            $resortName = Resort::query()->whereKey((int) $filters['resort_id'])->value('name')
                ?? 'Resort #'.$filters['resort_id'];
        }

        $branchName = 'All Branches';
        if (! empty($filters['branch_id'])) {
            $branchName = Branch::query()->whereKey((int) $filters['branch_id'])->value('name')
                ?? 'Branch #'.$filters['branch_id'];
        }

        $periodFrom = $report['period']['date_from'] ?? '';
        $periodTo = $report['period']['date_to'] ?? '';

        $meta = [
            'resort_name' => $resortName,
            'branch_name' => $branchName,
            'period_from' => $periodFrom,
            'period_to' => $periodTo,
            'generated_at' => now()->toDateTimeString(),
            'exported_by' => $user?->name ?? 'System',
            'branch_slug' => Str::slug($branchName) ?: 'all-branches',
            'period_slug' => $periodFrom && $periodTo
                ? Str::slug($periodFrom).'-to-'.Str::slug($periodTo)
                : 'all-dates',
        ];

        $sheets = [
            'Summary' => $this->summarySheetRows($meta, $report),
            'Daily' => $this->dailySheetRows($daily['rows'] ?? []),
            'Bookings' => $this->bookingsSheetRows($report['bookings'] ?? []),
            'Revenue' => $this->revenueSheetRows($report['revenue'] ?? []),
            'Rooms' => $this->roomsSheetRows($report['rooms'] ?? []),
            'Guests' => $this->guestsSheetRows($report['guests'] ?? []),
            'Booking Details' => $this->bookingDetailsSheetRows($bookings),
        ];

        return [
            'meta' => $meta,
            'sheets' => $sheets,
            'filters' => $filters,
        ];
    }

    /**
     * @param  array<string, mixed>  $filters
     */
    public function buildFilename(array $filters, array $payload, string $format): string
    {
        $ext = $format === 'csv' ? 'csv' : 'xlsx';

        return sprintf(
            'resort-report-%s-%s.%s',
            $payload['meta']['branch_slug'],
            $payload['meta']['period_slug'],
            $ext
        );
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    public function writeXlsx(array $payload): void
    {
        $writer = new XlsxWriter;
        $writer->openToFile('php://output');

        $first = true;
        foreach (self::SHEET_ORDER as $title) {
            if (! $first) {
                $writer->addNewSheetAndMakeItCurrent();
            }
            $first = false;
            $writer->getCurrentSheet()->setName($title);
            foreach ($payload['sheets'][$title] ?? [] as $row) {
                $writer->addRow(Row::fromValues($this->sanitizeRow($row)));
            }
        }

        $writer->close();
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    public function writeCsv(array $payload): void
    {
        $out = fopen('php://output', 'w');
        fwrite($out, "\xEF\xBB\xBF");

        $writeSection = function (array $rows, string $sectionTitle) use ($out): void {
            fputcsv($out, [$sectionTitle]);
            foreach ($rows as $row) {
                fputcsv($out, $this->sanitizeRow($row));
            }
            fputcsv($out, []);
        };

        foreach (self::SHEET_ORDER as $title) {
            $writeSection($payload['sheets'][$title] ?? [], $title);
        }

        fclose($out);
    }

    /**
     * @param  array<string, mixed>  $meta
     * @param  array<string, mixed>  $report
     * @return array<int, array<int, mixed>>
     */
    protected function summarySheetRows(array $meta, array $report): array
    {
        $summary = $report['summary'] ?? [];
        $revenue = $report['revenue'] ?? [];

        return [
            ['Period From', $meta['period_from']],
            ['Period To', $meta['period_to']],
            ['Resort', $meta['resort_name']],
            ['Branch', $meta['branch_name']],
            ['Generated At', $meta['generated_at']],
            ['Exported By', $meta['exported_by']],
            [],
            ['Metric', 'Value'],
            ['Total Bookings', $summary['total_bookings'] ?? 0],
            ['Total Revenue (Gross)', $revenue['gross_revenue'] ?? 0],
            ['Paid Amount', $revenue['paid_amount'] ?? 0],
            ['Pending Amount', $revenue['pending_amount'] ?? 0],
            ['Refunded Amount', $revenue['refunded_amount'] ?? 0],
            ['Occupancy Rate (%)', $summary['occupancy_rate'] ?? 0],
            ['Total Guests', $summary['total_guests'] ?? 0],
        ];
    }

    /**
     * @param  array<int, array<string, mixed>>  $rows
     * @return array<int, array<int, mixed>>
     */
    protected function dailySheetRows(array $rows): array
    {
        $out = [['Date', 'Bookings', 'Guests', 'Revenue', 'Paid', 'Pending', 'Active Stays']];
        foreach ($rows as $row) {
            $out[] = [
                $row['date'] ?? '',
                (int) ($row['bookings'] ?? 0),
                (int) ($row['guests'] ?? 0),
                (float) ($row['revenue'] ?? 0),
                (float) ($row['paid'] ?? 0),
                (float) ($row['pending'] ?? 0),
                (int) ($row['active_stays'] ?? 0),
            ];
        }

        return $out;
    }

    /**
     * @param  array<string, mixed>  $bookings
     * @return array<int, array<int, mixed>>
     */
    protected function bookingsSheetRows(array $bookings): array
    {
        $rows = [
            ['Total Bookings', (int) ($bookings['total'] ?? 0)],
            [],
            ['Status', 'Count'],
        ];

        foreach ($bookings['by_status'] ?? [] as $status => $count) {
            $rows[] = [$status, (int) $count];
        }

        $rows[] = [];
        $rows[] = ['Resort', 'Count'];
        foreach ($bookings['by_resort'] ?? [] as $row) {
            $rows[] = [$row['resort_name'] ?? '', (int) ($row['count'] ?? 0)];
        }

        $rows[] = [];
        $rows[] = ['Date', 'Bookings'];
        foreach ($bookings['by_date'] ?? [] as $row) {
            $rows[] = [$row['date'] ?? '', (int) ($row['count'] ?? 0)];
        }

        return $rows;
    }

    /**
     * @param  array<string, mixed>  $revenue
     * @return array<int, array<int, mixed>>
     */
    protected function revenueSheetRows(array $revenue): array
    {
        $rows = [
            ['Paid Amount', (float) ($revenue['paid_amount'] ?? 0)],
            ['Pending Amount', (float) ($revenue['pending_amount'] ?? 0)],
            ['Refunded Amount', (float) ($revenue['refunded_amount'] ?? 0)],
            ['Gross Revenue', (float) ($revenue['gross_revenue'] ?? 0)],
            [],
            ['Date', 'Revenue'],
        ];

        foreach ($revenue['by_date'] ?? [] as $row) {
            $rows[] = [$row['date'] ?? '', (float) ($row['revenue'] ?? 0)];
        }

        return $rows;
    }

    /**
     * @param  array<string, mixed>  $rooms
     * @return array<int, array<int, mixed>>
     */
    protected function roomsSheetRows(array $rooms): array
    {
        $rows = [
            ['Occupancy Rate (%)', (float) ($rooms['occupancy_rate'] ?? 0)],
            [],
            ['Status', 'Count'],
        ];

        foreach ($rooms['by_status'] ?? [] as $status => $count) {
            $rows[] = [$status, (int) $count];
        }

        $rows[] = [];
        $rows[] = ['Date', 'Occupancy (%)', 'Occupied', 'Sellable', 'Active Stays'];
        foreach ($rooms['occupancy_by_date'] ?? [] as $row) {
            $rows[] = [
                $row['date'] ?? '',
                (float) ($row['rate'] ?? 0),
                (int) ($row['occupied'] ?? 0),
                (int) ($row['sellable'] ?? 0),
                (int) ($row['active_stays'] ?? 0),
            ];
        }

        return $rows;
    }

    /**
     * @param  array<string, mixed>  $guests
     * @return array<int, array<int, mixed>>
     */
    protected function guestsSheetRows(array $guests): array
    {
        return [
            ['Unique Guests', (int) ($guests['unique_guests'] ?? 0)],
            ['Guest Headcount', (int) ($guests['guest_headcount'] ?? 0)],
            ['New Guests', (int) ($guests['new_guests'] ?? 0)],
            ['Returning Guests', (int) ($guests['returning_guests'] ?? 0)],
            ['Total Registered', (int) ($guests['total_registered'] ?? 0)],
            [],
            ['Date', 'Guests'],
            ...array_map(
                fn ($row) => [$row['date'] ?? '', (int) ($row['guests'] ?? 0)],
                $guests['by_date'] ?? []
            ),
        ];
    }

    /**
     * @param  iterable<int, Booking>  $bookings
     * @return array<int, array<int, mixed>>
     */
    protected function bookingDetailsSheetRows(iterable $bookings): array
    {
        $rows = [[
            'Booking Code',
            'Guest Name',
            'Resort',
            'Branch',
            'Check-in',
            'Check-out',
            'Nights',
            'Status',
            'Total Amount',
            'Paid Amount',
            'Balance Due',
        ]];

        foreach ($bookings as $booking) {
            $guestName = $booking->guest?->name
                ?? $booking->user?->name
                ?? 'Guest';

            $paid = $booking->relationLoaded('payments')
                ? (float) $booking->payments->where('status', 'paid')->sum('paid_amount')
                : 0.0;

            $rows[] = [
                $booking->booking_code,
                $guestName,
                $booking->resort?->name ?? '',
                $booking->branch?->name ?? '',
                $booking->check_in?->toDateString() ?? '',
                $booking->check_out?->toDateString() ?? '',
                (int) ($booking->nights ?? 0),
                $booking->status,
                (float) ($booking->total_amount ?? 0),
                round($paid, 2),
                (float) ($booking->balance_due ?? 0),
            ];
        }

        return $rows;
    }

    /**
     * @param  array<int, mixed>  $row
     * @return array<int, mixed>
     */
    protected function sanitizeRow(array $row): array
    {
        return array_map(fn ($cell) => $this->sanitizeCell($cell), $row);
    }

    protected function sanitizeCell(mixed $value): mixed
    {
        if (! is_string($value)) {
            return $value;
        }

        $trimmed = ltrim($value);
        if ($trimmed !== '' && in_array($trimmed[0], ['=', '+', '-', '@'], true)) {
            return "'".$value;
        }

        return $value;
    }
}