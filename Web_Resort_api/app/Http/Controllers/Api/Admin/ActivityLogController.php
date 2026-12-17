<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ActivityLogController extends Controller
{
    private function resolveAudience(Request $request): string
    {
        $audience = $request->string('audience', 'staff')->lower()->toString();

        return in_array($audience, ['staff', 'guest'], true) ? $audience : 'staff';
    }

    /**
     * Guest activity uses resort.guests.activity_log.view; staff audit uses admin.activity_logs*.
     */
    private function authorizeActivityLogRequest(Request $request, bool $staffOnly = false): void
    {
        $user = $request->user();
        if (! $user instanceof User) {
            abort(401, 'Unauthenticated.');
        }

        $snapshot = $user->cachedPermissionSnapshot();
        if (! empty($snapshot['is_admin'])) {
            return;
        }

        $effective = $snapshot['permissions'] ?? [];
        $hasStaffLog = in_array('admin.activity_logs.view', $effective, true)
            || in_array('admin.activity_logs', $effective, true);
        $hasGuestLog = in_array('resort.guests.activity_log.view', $effective, true);

        if ($staffOnly) {
            if (! $hasStaffLog) {
                abort(403, 'Forbidden. You do not have permission to perform this action.');
            }

            return;
        }

        $audience = $this->resolveAudience($request);
        if ($audience === 'guest') {
            if (! $hasGuestLog) {
                abort(403, 'Forbidden. You do not have permission to perform this action.');
            }

            return;
        }

        if (! $hasStaffLog) {
            abort(403, 'Forbidden. You do not have permission to perform this action.');
        }
    }

    /**
     * @param  'staff'|'guest'  $audience
     */
    private function applyAudienceFilter($query, string $audience): void
    {
        if ($audience === 'guest') {
            $query->whereHas('user.roles', fn ($r) => $r->where('name', 'customer'));

            return;
        }

        $query->where(function ($q) {
            $q->whereNull('user_id')
                ->orWhereHas('user', function ($u) {
                    $u->whereDoesntHave('roles', fn ($r) => $r->where('name', 'customer'));
                });
        });
    }

    private function buildFilterQuery(Request $request)
    {
        $days = min(90, max(1, (int) $request->input('days', 90)));
        $audience = $this->resolveAudience($request);

        $query = ActivityLog::query()
            ->with([
                'user:id,name,email',
                'user.roles:id,name,display_name',
                'user.branches:id,name',
            ])
            ->where('created_at', '>=', now()->subDays($days));

        $this->applyAudienceFilter($query, $audience);

        if ($request->filled('from')) {
            $query->whereDate('created_at', '>=', $request->date('from'));
        }
        if ($request->filled('to')) {
            $query->whereDate('created_at', '<=', $request->date('to'));
        }
        if ($request->filled('action')) {
            $query->where('action', $request->string('action'));
        }
        if ($request->filled('user_id')) {
            $query->where('user_id', (int) $request->input('user_id'));
        }
        if ($request->filled('branch_id')) {
            $branchId = (int) $request->input('branch_id');
            $query->whereHas('user.branches', fn ($q) => $q->where('branches.id', $branchId));
        }
        if ($request->filled('search')) {
            $term = '%'.$request->string('search').'%';
            $query->where(function ($q) use ($term) {
                $q->where('description', 'like', $term)
                    ->orWhere('action', 'like', $term)
                    ->orWhere('ip_address', 'like', $term)
                    ->orWhereHas('user', fn ($u) => $u->where('name', 'like', $term)->orWhere('email', 'like', $term));
            });
        }

        return $query;
    }

    private function mapRow(ActivityLog $log): array
    {
        $user = $log->user;
        $role = $user?->roles?->first();
        $branch = $user?->branches?->first(fn ($b) => (bool) ($b->pivot?->is_primary ?? false))
            ?? $user?->branches?->first();

        return [
            'id' => $log->id,
            'created_at' => $log->created_at?->toIso8601String(),
            'staff_name' => $user?->name,
            'staff_email' => $user?->email,
            'role' => $role?->display_name ?? $role?->name,
            'branch' => $branch?->name,
            'branch_id' => $branch?->id,
            'action' => $log->action,
            'model_type' => $log->model_type,
            'model_id' => $log->model_id,
            'ip_address' => $log->ip_address,
            'description' => $log->description,
            'changes' => $log->changes,
        ];
    }

    public function index(Request $request): JsonResponse
    {
        $this->authorizeActivityLogRequest($request);

        $perPage = min(100, max(1, (int) $request->input('per_page', 20)));
        $page = max(1, (int) $request->input('page', 1));
        $audience = $this->resolveAudience($request);

        $paginated = $this->buildFilterQuery($request)
            ->orderByDesc('created_at')
            ->paginate($perPage, ['*'], 'page', $page);

        return response()->json([
            'data' => collect($paginated->items())->map(fn (ActivityLog $log) => $this->mapRow($log))->values(),
            'meta' => [
                'current_page' => $paginated->currentPage(),
                'last_page' => $paginated->lastPage(),
                'per_page' => $paginated->perPage(),
                'total' => $paginated->total(),
                'from' => $paginated->firstItem(),
                'to' => $paginated->lastItem(),
                'days_window' => min(90, max(1, (int) $request->input('days', 90))),
            ],
            'filters' => [
                'actions' => tap(
                    ActivityLog::query()->where('created_at', '>=', now()->subDays(90)),
                    fn ($q) => $this->applyAudienceFilter($q, $audience)
                )
                    ->distinct()
                    ->orderBy('action')
                    ->pluck('action')
                    ->values(),
            ],
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $this->authorizeActivityLogRequest($request, staffOnly: true);

        $query = $this->buildFilterQuery($request)->orderByDesc('activity_logs.created_at');

        $headers = [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="staff_audit_logs_'.now()->format('Ymd_His').'.csv"',
        ];

        return response()->stream(function () use ($query) {
            $handle = fopen('php://output', 'w');
            fputcsv($handle, [
                'ID', 'Timestamp', 'Staff Name', 'Email', 'Role', 'Branch', 'Action', 'IP Address', 'Details',
            ]);

            $cursor = $query->with([
                'user:id,name,email',
                'user.roles:id,name,display_name',
                'user.branches:id,name',
            ])->cursor();

            foreach ($cursor as $log) {
                $row = $this->mapRow($log);
                $details = $log->changes ?? null;
                if ($details === null || $details === []) {
                    $details = $log->description;
                }

                fputcsv($handle, [
                    $log->id,
                    $row['created_at'] ?? '',
                    $row['staff_name'] ?? 'System',
                    $row['staff_email'] ?? 'N/A',
                    $row['role'] ?? 'N/A',
                    $row['branch'] ?? 'All Branches',
                    $row['action'] ?? '',
                    $row['ip_address'] ?? '',
                    is_string($details) ? $details : json_encode($details, JSON_UNESCAPED_UNICODE),
                ]);
            }

            fclose($handle);
        }, 200, $headers);
    }
}