<?php

namespace App\Support;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

/**
 * Guest-site filters for food categories and menu items scoped to a branch.
 * By default, branch-scoped requests are strict (branch-owned rows only).
 * Pass strict_branch=0 to include resort-wide categories (null branch_id).
 */
final class CustomerRestaurantScope
{
    /**
     * @return array{0: ?int, 1: bool} [branchId, isStrict]
     */
    public static function resolveBranchScope(Request $request): array
    {
        if (! $request->filled('branch_id')) {
            return [null, true];
        }

        if ($request->input('branch_id') === 'all') {
            return [null, true];
        }

        $request->validate(['branch_id' => 'integer|min:1|exists:branches,id']);
        $branchId = (int) $request->input('branch_id');
        $isStrict = $request->boolean('strict_branch', true);

        return [$branchId, $isStrict];
    }

    public static function applyCategoryBranchScope(Builder $query, int $branchId, bool $isStrict = true): void
    {
        if ($isStrict) {
            $query->where('branch_id', $branchId);

            return;
        }

        $query->where(function ($q) use ($branchId) {
            $q->where('branch_id', $branchId)
                ->orWhereNull('branch_id');
        });
    }

    public static function constrainActiveCategory(Builder $query, ?int $branchId, bool $isStrict = true): void
    {
        $query->where('status', 'active');

        if ($branchId !== null) {
            self::applyCategoryBranchScope($query, $branchId, $isStrict);
        }

        $query->whereHas('menuItems', fn (Builder $itemQ) => self::constrainOrderableMenuItem($itemQ, null, $isStrict));
    }

    public static function constrainOrderableMenuItem(Builder $query, ?int $branchId = null, bool $isStrict = true): void
    {
        $query->where('status', 'active')->where('is_available', true);

        $query->whereHas('category', function (Builder $categoryQ) use ($branchId, $isStrict) {
            $categoryQ->where('status', 'active');
            if ($branchId !== null) {
                self::applyCategoryBranchScope($categoryQ, $branchId, $isStrict);
            }
        });
    }

    public static function activeMenuItemsCountRelation(): array
    {
        return [
            'menuItems as active_menu_items_count' => fn (Builder $q) => $q
                ->where('status', 'active')
                ->where('is_available', true),
        ];
    }

    public static function categoryBelongsToBranch(?int $categoryBranchId, int $branchId, bool $isStrict): bool
    {
        if ($isStrict) {
            return $categoryBranchId !== null && (int) $categoryBranchId === $branchId;
        }

        return $categoryBranchId === null || (int) $categoryBranchId === $branchId;
    }
}