<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Services\ActivityLogger;
use App\Services\BranchAccessService;
use App\Services\ReportExportService;
use App\Services\ReportService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ReportController extends Controller
{
    public function __construct(
        protected ReportService $reports,
        protected ReportExportService $exportService,
        protected ActivityLogger $activityLogger,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $filters = $this->validatedFilters($request);
        $page = max(1, (int) $request->input('page', 1));
        $perPage = min(100, max(1, (int) $request->input('per_page', 15)));

        return response()->json([
            'success' => true,
            'data'    => $this->reports->fullReport($filters, $request->user(), $page, $perPage),
        ]);
    }

    public function bookings(Request $request): JsonResponse
    {
        $filters = $this->validatedFilters($request);

        return response()->json([
            'success' => true,
            'data'    => $this->reports->bookingsReport($filters, $request->user()),
        ]);
    }

    public function revenue(Request $request): JsonResponse
    {
        $filters = $this->validatedFilters($request);

        return response()->json([
            'success' => true,
            'data'    => $this->reports->revenueReport($filters, $request->user()),
        ]);
    }

    public function rooms(Request $request): JsonResponse
    {
        $filters = $this->validatedFilters($request);

        return response()->json([
            'success' => true,
            'data'    => $this->reports->roomsReport($filters, $request->user()),
        ]);
    }

    public function guests(Request $request): JsonResponse
    {
        $filters = $this->validatedFilters($request);

        return response()->json([
            'success' => true,
            'data'    => $this->reports->guestsReport($filters, $request->user()),
        ]);
    }

    public function daily(Request $request): JsonResponse
    {
        $filters = $this->validatedFilters($request);
        $page = max(1, (int) $request->input('page', 1));
        $perPage = min(100, max(1, (int) $request->input('per_page', 15)));

        return response()->json([
            'success' => true,
            'data'    => $this->reports->dailyBreakdown($filters, $request->user(), $page, $perPage),
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $request->validate([
            'format' => 'nullable|in:xlsx,csv',
            'search' => 'nullable|string|max:200',
        ]);

        $filters = $this->validatedFilters($request);
        $format = $request->input('format', 'csv');
        $search = $request->input('search');

        if (! empty($filters['branch_id'])) {
            app(BranchAccessService::class)->assertBranchAccessible(
                $request->user(),
                (int) $filters['branch_id']
            );
        }

        $payload = $this->exportService->buildPayload($filters, $request->user(), $search);
        $filename = $this->exportService->buildFilename($filters, $payload, $format);

        $this->activityLogger->log(
            $request->user(),
            'reports_exported',
            'Exported reports workbook',
            [
                'format' => $format,
                'branch_id' => $filters['branch_id'] ?? null,
                'resort_id' => $filters['resort_id'] ?? null,
                'filters' => $filters,
            ]
        );

        $contentType = $format === 'csv'
            ? 'text/csv; charset=UTF-8'
            : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

        return response()->streamDownload(
            function () use ($payload, $format) {
                if ($format === 'csv') {
                    $this->exportService->writeCsv($payload);
                } else {
                    $this->exportService->writeXlsx($payload);
                }
            },
            $filename,
            [
                'Content-Type' => $contentType,
                'Access-Control-Expose-Headers' => 'Content-Disposition',
            ]
        );
    }

    /** @return array<string, mixed> */
    protected function validatedFilters(Request $request): array
    {
        if ($request->input('branch_id') === 'all') {
            $request->merge(['branch_id' => null]);
        }
        if ($request->input('resort_id') === 'all') {
            $request->merge(['resort_id' => null]);
        }

        $request->validate([
            'date_from'  => 'nullable|date',
            'date_to'    => 'nullable|date|after_or_equal:date_from',
            'resort_id'  => 'nullable|integer|exists:resorts,id',
            'branch_id'  => 'nullable|integer|exists:branches,id',
            'page'       => 'sometimes|integer|min:1',
            'per_page'   => 'sometimes|integer|min:1|max:100',
        ]);

        return $request->only(['date_from', 'date_to', 'resort_id', 'branch_id']);
    }
}