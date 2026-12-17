<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\Coupon;
use App\Models\Review;
use App\Models\Room;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class ResortDashboardService
{
    public function __construct(
        protected PaymentService $payments,
        protected ReportService $reports,
    ) {}

    public function getSummary(array $filters = []): array
    {
        $today = Carbon::today();
        $user = Auth::user();
        $payFilters = array_merge($filters, ['source' => 'resort']);
        $payStats = $user
            ? $this->payments->stats($payFilters, $user)
            : ['collected' => 0, 'pending' => 0, 'refunded' => 0, 'paid_count' => 0, 'pending_count' => 0, 'refunded_count' => 0, 'outstanding' => 0];

        $todayPayFilters = array_merge($payFilters, ['date' => $filters['date'] ?? $today->toDateString()]);
        if (! empty($filters['month']) && empty($filters['date'])) {
            $todayPayFilters = $payFilters;
        }
        $todayStats = $user ? $this->payments->stats($todayPayFilters, $user) : $payStats;

        $branchId = ! empty($filters['branch_id']) ? (int) $filters['branch_id'] : null;
        $branchAccess = app(BranchAccessService::class);

        $rooms = Room::query();
        $bookings = Booking::query();
        $reviews = Review::query();
        $this->applyResortScope($rooms, $user, $filters['resort_id'] ?? null);
        $this->applyResortScope($bookings, $user, $filters['resort_id'] ?? null);
        $this->applyResortScope($reviews, $user, $filters['resort_id'] ?? null);
        $branchAccess->applyBranchColumnScope($rooms, $user, 'branch_id', $branchId);
        $branchAccess->applyBookingBranchScope($bookings, $user, $branchId);
        if ($branchId) {
            $reviews->where(function ($q) use ($branchId) {
                $q->whereHas('room', fn ($r) => $r->where('branch_id', $branchId))
                    ->orWhereHas('booking', fn ($b) => $b->where('branch_id', $branchId));
            });
        }

        $checkin = clone $bookings;
        $checkout = clone $bookings;
        $this->applyStayDate($checkin, $filters, 'check_in', $today);
        $this->applyStayDate($checkout, $filters, 'check_out', $today);

        $active = (clone $bookings)->whereIn('status', ['confirmed', 'checked_in']);
        $totalRooms = (clone $rooms)->count();
        $maintenanceRooms = (clone $rooms)->where('status', 'maintenance')->count();
        $sellableRooms = max(1, $totalRooms - $maintenanceRooms);
        $occupiedRooms = (clone $rooms)->where('status', 'occupied')->count();
        $occupancyRate = round(($occupiedRooms / $sellableRooms) * 100, 1);

        $trendFilters = [
            'date_from' => $today->copy()->startOfMonth()->toDateString(),
            'date_to'   => $today->toDateString(),
            'resort_id' => ! empty($filters['resort_id']) ? (int) $filters['resort_id'] : null,
            'branch_id' => $branchId,
        ];

        return [
            'rooms_available' => (clone $rooms)->where('status', 'available')->count(),
            'rooms_occupied' => $occupiedRooms,
            'rooms_maintenance' => $maintenanceRooms,
            'rooms_reserved' => (clone $rooms)->where('status', 'reserved')->count(),
            'occupancy_rate' => $occupancyRate,
            'occupancy_trend' => $this->reports->occupancyTrend($trendFilters, $user),
            'occupancy_trend_period' => [
                'date_from' => $trendFilters['date_from'],
                'date_to'   => $trendFilters['date_to'],
            ],
            'checkin_today' => (clone $checkin)->whereIn('status', ['confirmed', 'checked_in'])->count(),
            'checkout_today' => (clone $checkout)->whereIn('status', ['checked_in', 'completed'])->count(),
            'active_bookings' => $active->count(),
            'current_stays' => (clone $bookings)->where('status', 'checked_in')->count(),
            'pending_bookings' => (clone $bookings)->where('status', 'pending')->count(),
            'average_rating' => round((float) ($reviews->avg('rating') ?? 0), 1),
            'coupon_used' => $this->couponUsedCount($filters, $user),
            'revenue_today' => $todayStats['collected'] ?? 0,
            'revenue_total' => $payStats['collected'] ?? 0,
            'payments_paid' => $payStats['paid_count'] ?? 0,
            'payments_pending' => $payStats['pending_count'] ?? 0,
            'payments_refunded' => $payStats['refunded_count'] ?? 0,
            'outstanding_balance' => $payStats['outstanding'] ?? 0,
            'monthly_revenue' => $this->monthlyRevenue($filters, $user),
        ];
    }

    protected function monthlyRevenue(array $filters, $user): array
    {
        $year = ! empty($filters['year']) ? $filters['year'] : Carbon::now()->year;
        $query = \App\Models\Payment::query()
            ->where('status', 'paid')
            ->whereYear('paid_at', $year)
            ->where(function ($q) {
                $q->where('source', 'resort')
                    ->orWhere(function ($legacy) {
                        $legacy->whereNull('source')->whereNotNull('booking_id');
                    });
            });
        if ($user && ! $user->canViewAllResortData()) {
            $assigned = $user->assignedResortIds();
            if ($assigned === []) {
                $query->whereRaw('1 = 0');
            } else {
                $query->whereHas('booking', fn ($b) => $b->whereIn('resort_id', $assigned));
            }
        }
        if (! empty($filters['resort_id'])) {
            $query->whereHas('booking', fn ($b) => $b->where('resort_id', (int) $filters['resort_id']));
        }
        if (! empty($filters['branch_id'])) {
            $query->whereHas('booking', fn ($b) => $b->where('branch_id', (int) $filters['branch_id']));
        }

        $monthNumExpression = DB::connection()->getDriverName() === 'sqlite'
            ? DB::raw("CAST(strftime('%m', paid_at) AS INTEGER) as month_num")
            : DB::raw('MONTH(paid_at) as month_num');

        return $query->select(
                $monthNumExpression,
                DB::raw('SUM(paid_amount) as revenue')
            )
            ->groupBy('month_num')
            ->orderBy('month_num')
            ->get()
            ->map(fn ($row) => [
                'month' => Carbon::createFromDate((int) $year, (int) $row->month_num, 1)->format('F'),
                'revenue' => (float) $row->revenue,
            ])
            ->values()
            ->toArray();
    }

    protected function couponUsedCount(array $filters, ?User $user): int
    {
        if (! Schema::hasTable('coupons')) {
            return 0;
        }

        $resortId = ! empty($filters['resort_id']) ? (int) $filters['resort_id'] : null;
        $branchId = ! empty($filters['branch_id']) ? (int) $filters['branch_id'] : null;
        $query = Coupon::query();

        if ($branchId && Schema::hasColumn('coupons', 'branch_id')) {
            $query->where(function ($q) use ($branchId) {
                $q->whereNull('branch_id')->orWhere('branch_id', $branchId);
            });
        } elseif ($resortId) {
            if (Schema::hasColumn('coupons', 'resort_id')) {
                $query->where('resort_id', $resortId);
            } elseif (Schema::hasColumn('coupons', 'branch_id')) {
                $query->where(function ($q) use ($resortId) {
                    $q->whereNull('branch_id')
                        ->orWhereHas('branch', fn ($b) => $b->where('resort_id', $resortId));
                });
            }
        }

        if ($user && ! app(ResortAccessService::class)->bypassesResortScope($user) && ! $resortId && ! $branchId) {
            $assigned = $user->assignedResortIds();
            if ($assigned === []) {
                return 0;
            }
            if (Schema::hasColumn('coupons', 'branch_id')) {
                $query->where(function ($q) use ($assigned) {
                    $q->whereNull('branch_id')
                        ->orWhereHas('branch', fn ($b) => $b->whereIn('resort_id', $assigned));
                });
            }
        }

        if (Schema::hasColumn('coupons', 'used_count')) {
            return (int) $query->sum('used_count');
        }
        if (Schema::hasColumn('coupons', 'is_used')) {
            return (int) (clone $query)->where('is_used', true)->count();
        }

        return 0;
    }

    protected function applyStayDate($query, array $filters, string $column, Carbon $today): void
    {
        if (! empty($filters['date'])) {
            $query->whereDate($column, $filters['date']);

            return;
        }
        if (! empty($filters['month'])) {
            $query->whereMonth($column, $filters['month'])
                ->whereYear($column, $filters['year'] ?? $today->year);

            return;
        }
        if (! empty($filters['year'])) {
            $query->whereYear($column, $filters['year']);

            return;
        }

        $query->whereDate($column, $today);
    }

    protected function applyResortScope($query, $user, mixed $resortId): void
    {
        if (! $user) {
            return;
        }

        app(ResortAccessService::class)->applyResortColumnScope($query, $user, 'resort_id', $resortId);
    }
}
