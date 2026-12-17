<?php

namespace App\Http\Controllers\Api\Resort;

use App\Http\Controllers\Controller;
use App\Services\ActivityLogger;
use App\Services\BranchAccessService;
use App\Services\ResortDashboardExportService;
use App\Services\ResortDashboardService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ResortDashboardController extends Controller
{
    public function __construct(
        protected ResortDashboardService $service,
        protected ResortDashboardExportService $exportService,
        protected ActivityLogger $activityLogger,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return response()->json($this->service->getSummary($this->validatedFilters($request)));
    }

    public function export(Request $request): StreamedResponse
    {
        $request->validate(['format' => 'nullable|in:xlsx,csv']);
        $filters = $this->validatedFilters($request);
        $format = $request->input('format', 'xlsx');

        if (! empty($filters['branch_id'])) {
            app(BranchAccessService::class)->assertBranchAccessible(
                $request->user(),
                (int) $filters['branch_id']
            );
        }

        $payload = $this->exportService->buildPayload($filters, $request->user());
        $filename = $this->exportService->buildFilename($filters, $payload, $format);

        $this->activityLogger->log(
            $request->user(),
            'resort_dashboard_exported',
            'Exported resort dashboard summary',
            [
                'format' => $format,
                'branch_id' => $filters['branch_id'] ?? null,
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

        $request->validate([
            'branch_id' => 'nullable|integer|exists:branches,id',
            'date' => 'nullable|date',
            'month' => 'nullable|integer|min:1|max:12',
            'year' => 'nullable|integer|min:2000|max:2100',
            'resort_id' => 'nullable|integer|exists:resorts,id',
        ]);

        return $request->only(['date', 'month', 'year', 'resort_id', 'branch_id']);
    }
}
