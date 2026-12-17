<?php

namespace App\Services;

use App\Models\Branch;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Str;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Writer\XLSX\Writer as XlsxWriter;

class ResortDashboardExportService
{
    public function __construct(protected ResortDashboardService $dashboardService) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    public function buildPayload(array $filters, ?User $user): array
    {
        $summary = $this->dashboardService->getSummary($filters);

        $branchName = 'All Branches';
        if (! empty($filters['branch_id'])) {
            $branchName = Branch::query()->whereKey((int) $filters['branch_id'])->value('name')
              ?? 'Branch #'.$filters['branch_id'];
        }

        return [
            'summary' => $summary,
            'meta' => [
                'branch_name' => $branchName,
                'branch_slug' => Str::slug($branchName) ?: 'all-branches',
                'period_label' => $this->periodLabel($filters),
                'period_slug' => $this->periodSlug($filters),
                'generated_at' => now()->toIso8601String(),
                'exported_by' => $user?->name ?? 'System',
            ],
            'kpi_sheet' => $this->kpiSheetRows($summary, $branchName, $filters, $user),
            'monthly_revenue_sheet' => $this->monthlyRevenueRows($summary),
            'occupancy_trend_sheet' => $this->occupancyTrendRows($summary),
        ];
    }

    /**
     * @param  array<string, mixed>  $filters
     */
    public function buildFilename(array $filters, array $payload, string $format): string
    {
        $ext = $format === 'csv' ? 'csv' : 'xlsx';

        return sprintf(
            'resort-dashboard-%s-%s.%s',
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

        $writer->getCurrentSheet()->setName('KPI Summary');
        foreach ($payload['kpi_sheet'] as $row) {
            $writer->addRow(Row::fromValues($this->sanitizeRow($row)));
        }

        $writer->addNewSheetAndMakeItCurrent();
        $writer->getCurrentSheet()->setName('Monthly Revenue');
        foreach ($payload['monthly_revenue_sheet'] as $row) {
            $writer->addRow(Row::fromValues($this->sanitizeRow($row)));
        }

        $writer->addNewSheetAndMakeItCurrent();
        $writer->getCurrentSheet()->setName('Occupancy Trend');
        foreach ($payload['occupancy_trend_sheet'] as $row) {
            $writer->addRow(Row::fromValues($this->sanitizeRow($row)));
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

        $writeSection = function (array $rows) use ($out): void {
            foreach ($rows as $row) {
                fputcsv($out, $this->sanitizeRow($row));
            }
        };

        $writeSection($payload['kpi_sheet']);
        fputcsv($out, []);
        $writeSection($payload['monthly_revenue_sheet']);
        fputcsv($out, []);
        $writeSection($payload['occupancy_trend_sheet']);

        fclose($out);
    }

    /**
     * @param  array<string, mixed>  $summary
     * @return array<int, array<int, mixed>>
     */
    protected function kpiSheetRows(array $summary, string $branchName, array $filters, ?User $user): array
    {
        $rows = [
            ['Branch', $branchName],
            ['Period', $this->periodLabel($filters)],
            ['Generated At', now()->toDateTimeString()],
            ['Exported By', $user?->name ?? 'System'],
            [],
            ['Metric', 'Value'],
        ];

        $metrics = [
            'rooms_available' => 'Rooms Available',
            'rooms_occupied' => 'Rooms Occupied',
            'rooms_reserved' => 'Rooms Reserved',
            'occupancy_rate' => 'Occupancy Rate (%)',
            'rooms_maintenance' => 'Rooms In Maintenance',
            'pending_bookings' => 'Pending Bookings',
            'current_stays' => 'Current Stays',
            'active_bookings' => 'Active Bookings',
            'checkin_today' => 'Check-ins Today',
            'checkout_today' => 'Check-outs Today',
            'revenue_today' => 'Revenue Today (USD)',
            'revenue_total' => 'Revenue Total (USD)',
            'outstanding_balance' => 'Outstanding Balance (USD)',
            'average_rating' => 'Average Rating',
            'coupon_used' => 'Coupons Used',
            'payments_paid' => 'Payments Paid',
            'payments_pending' => 'Payments Pending',
            'payments_refunded' => 'Payments Refunded',
        ];

        foreach ($metrics as $key => $label) {
            $value = $summary[$key] ?? 0;
            $rows[] = [$label, is_float($value) || is_int($value) ? $value : (string) $value];
        }

        return $rows;
    }

    /**
     * @param  array<string, mixed>  $summary
     * @return array<int, array<int, mixed>>
     */
    protected function monthlyRevenueRows(array $summary): array
    {
        $rows = [['Month', 'Revenue (USD)']];
        foreach ($summary['monthly_revenue'] ?? [] as $row) {
            $rows[] = [
                $row['month'] ?? '',
                isset($row['revenue']) ? (float) $row['revenue'] : 0,
            ];
        }

        return $rows;
    }

    /**
     * @param  array<string, mixed>  $summary
     * @return array<int, array<int, mixed>>
     */
    protected function occupancyTrendRows(array $summary): array
    {
        $period = $summary['occupancy_trend_period'] ?? [];
        $rows = [
            ['Period From', $period['date_from'] ?? ''],
            ['Period To', $period['date_to'] ?? ''],
            [],
            ['Date', 'Occupancy (%)'],
        ];

        foreach ($summary['occupancy_trend'] ?? [] as $point) {
            $rows[] = [
                $point['date'] ?? '',
                isset($point['rate']) ? (float) $point['rate'] : 0,
            ];
        }

        return $rows;
    }

    /**
     * @param  array<string, mixed>  $filters
     */
    protected function periodLabel(array $filters): string
    {
        if (! empty($filters['date'])) {
            return Carbon::parse($filters['date'])->toFormattedDateString();
        }
        if (! empty($filters['month'])) {
            $year = $filters['year'] ?? Carbon::now()->year;

            return Carbon::createFromDate((int) $year, (int) $filters['month'], 1)->format('F Y');
        }
        if (! empty($filters['year'])) {
            return 'Year '.$filters['year'];
        }

        return 'Current Overview';
    }

    /**
     * @param  array<string, mixed>  $filters
     */
    protected function periodSlug(array $filters): string
    {
        if (! empty($filters['date'])) {
            return Str::slug($filters['date']);
        }
        if (! empty($filters['month'])) {
            $year = $filters['year'] ?? Carbon::now()->year;

            return sprintf('%04d-%02d', (int) $year, (int) $filters['month']);
        }
        if (! empty($filters['year'])) {
            return (string) (int) $filters['year'];
        }

        return 'current-overview';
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
