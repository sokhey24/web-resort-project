<?php

namespace App\Services;

use App\Models\FoodOrder;
use App\Models\MenuItem;
use App\Models\RestaurantBill;
use App\Models\RestaurantTable;
use App\Models\TableReservation;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

class RestaurantDashboardService
{
    public function __construct(protected BranchAccessService $branchAccess) {}

    /**
     * @param  array<string, mixed>  $filters
     */
    public function getSummary(?User $user = null, array $filters = []): array
    {
        $today = Carbon::today();
        $branchId = ! empty($filters['branch_id']) ? (int) $filters['branch_id'] : null;

        $orders = $this->scopedFoodOrders($user, $branchId);
        $tables = $this->scopedTables($user, $branchId);
        $bills = $this->scopedBills($user, $branchId);
        $menuItems = $this->scopedMenuItems($user, $branchId);

        $reservationsToday = TableReservation::query()
            ->whereHas('table', function (Builder $t) use ($user, $branchId) {
                $this->branchAccess->applyBranchColumnScope($t, $user, 'branch_id', $branchId);
            })
            ->whereDate('reserved_at', $today)
            ->count();

        $totalMenu = (clone $menuItems)->count();
        $completedOrders = (clone $orders)->where('status', 'completed')->count();
        $totalRevenue = (float) (clone $bills)->where('status', 'paid')->sum('total');
        $tablesReserved = $reservationsToday;

        return [
            'orders_today' => (clone $orders)->whereDate('created_at', $today)->count(),
            'pending_orders' => (clone $orders)->where('status', 'pending')->count(),
            'completed_orders' => $completedOrders,
            'tables_available' => (clone $tables)->where('status', 'available')->count(),
            'tables_occupied' => (clone $tables)->where('status', 'occupied')->count(),
            'tables_reserved' => $tablesReserved,
            'reservations_today' => $reservationsToday,
            'revenue_today' => (clone $bills)->whereDate('created_at', $today)->sum('total'),
            'total_revenue' => $totalRevenue,
            'total_menu' => $totalMenu,
            'top_menu_items' => MenuItem::withCount(['orderItems' => function ($q) use ($user, $branchId) {
                $q->whereHas('foodOrder', function (Builder $o) use ($user, $branchId) {
                    $this->branchAccess->applyFoodOrderBranchScope($o, $user, $branchId);
                });
            }])
                ->orderByDesc('order_items_count')
                ->take(5)
                ->get(),
            'monthly_orders' => $this->getMonthlyOrders($user, $branchId),
            'category_distribution' => $this->getCategoryDistribution($user, $branchId),
        ];
    }

    protected function getMonthlyOrders(?User $user, ?int $branchId): array
    {
        $results = $this->scopedFoodOrders($user, $branchId)
            ->selectRaw('MONTH(created_at) as month_num, DATE_FORMAT(created_at, "%b") as month, COUNT(*) as orders')
            ->whereYear('created_at', Carbon::now()->year)
            ->groupBy('month_num', 'month')
            ->orderBy('month_num')
            ->get();

        return $results->map(fn ($row) => [
            'month' => $row->month,
            'orders' => (int) $row->orders,
        ])->values()->toArray();
    }

    protected function getCategoryDistribution(?User $user, ?int $branchId): array
    {
        $ordersSub = $this->scopedFoodOrders($user, $branchId)->select('id');

        return DB::table('food_order_items')
            ->joinSub($ordersSub, 'scoped_orders', function ($join) {
                $join->on('food_order_items.food_order_id', '=', 'scoped_orders.id');
            })
            ->join('menu_items', 'food_order_items.menu_item_id', '=', 'menu_items.id')
            ->join('food_categories', 'menu_items.food_category_id', '=', 'food_categories.id')
            ->selectRaw('food_categories.name as name, COUNT(food_order_items.id) as value')
            ->groupBy('food_categories.id', 'food_categories.name')
            ->orderByDesc('value')
            ->limit(5)
            ->get()
            ->map(fn ($row) => [
                'name' => $row->name,
                'value' => (int) $row->value,
            ])
            ->values()
            ->toArray();
    }

    protected function scopedFoodOrders(?User $user, ?int $branchId): Builder
    {
        $query = FoodOrder::query();
        $this->branchAccess->applyFoodOrderBranchScope($query, $user, $branchId);

        return $query;
    }

    protected function scopedTables(?User $user, ?int $branchId): Builder
    {
        $query = RestaurantTable::query();
        $this->branchAccess->applyBranchColumnScope($query, $user, 'branch_id', $branchId);

        return $query;
    }

    protected function scopedBills(?User $user, ?int $branchId): Builder
    {
        return RestaurantBill::query()->whereHas('order', function (Builder $q) use ($user, $branchId) {
            $this->branchAccess->applyFoodOrderBranchScope($q, $user, $branchId);
        });
    }

    protected function scopedMenuItems(?User $user, ?int $branchId): Builder
    {
        $query = MenuItem::query()->where('status', 'active');

        $query->whereHas('category', function (Builder $category) use ($user, $branchId) {
            $this->branchAccess->applyBranchColumnScope($category, $user, 'branch_id', $branchId);
        });

        return $query;
    }
}
