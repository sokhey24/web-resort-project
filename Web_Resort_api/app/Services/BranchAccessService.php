<?php

namespace App\Services;

use App\Models\Branch;
use App\Models\User;
use App\Scopes\BranchScope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Schema;

/**
 * Enterprise Branch-level data visibility & security service.
 * Enforces single-brand multi-branch data isolation:
 * - Super admins and platform admins with no `user_branch` row see all branches.
 * - Branch admins (`admin` role + primary branch) have full permissions but data is scoped to that branch only.
 * - Operational staff are scoped to assigned branches in `user_branch`.
 */
class BranchAccessService
{
    /**
     * Global operators may view all branches and optionally narrow with ?branch_id=.
     * Super admins and unassigned platform admins qualify; branch-assigned admins do not.
     */
    public function hasGlobalBranchAccess(?User $user): bool
    {
        if ($user === null) {
            return false;
        }

        if ($user->isSuperAdmin()) {
            return true;
        }

        if ($user->isAdmin() && $this->assignedBranchIds($user) === []) {
            return true;
        }

        return false;
    }

    public function bypassesBranchScope(?User $user): bool
    {
        return $this->hasGlobalBranchAccess($user);
    }

    /**
     * Retrieve the list of branch IDs the user has been assigned to.
     *
     * @return int[]
     */
    public function assignedBranchIds(?User $user): array
    {
        if (! $user) {
            return [];
        }

        if (Schema::hasTable('user_branch')) {
            $direct = $user->branches()->pluck('branches.id')->map(fn ($id) => (int) $id)->all();
            if ($direct !== []) {
                return $direct;
            }
        }

        // Fallback: if user has assigned resort in legacy user_resort
        if (Schema::hasTable('user_resort')) {
            $resortIds = $user->resorts()->pluck('resorts.id')->map(fn ($id) => (int) $id)->all();
            if ($resortIds !== []) {
                return Branch::query()
                    ->whereIn('resort_id', $resortIds)
                    ->pluck('id')
                    ->map(fn ($id) => (int) $id)
                    ->all();
            }
        }

        return [];
    }

    /**
     * Enforce branch scope on an Eloquent query builder.
     * If user has global scope, applies optional filterBranchId if provided.
     * Otherwise, restricts records strictly to assignedBranchIds().
     */
    public function applyBranchScope(
        Builder $query,
        ?User $user,
        string $column = 'branch_id',
        ?int $filterBranchId = null
    ): void {
        if (! str_contains($column, '.')) {
            $column = $query->getModel()->getTable().'.'.$column;
        }

        $filterId = $filterBranchId ? (int) $filterBranchId : null;

        // Website guests are scoped by user_id on bookings; branch staff assignments do not apply.
        if ($user?->isGuestAccount()) {
            if ($filterId) {
                $query->where($column, $filterId);
            }

            return;
        }

        if ($this->bypassesBranchScope($user)) {
            if ($filterId) {
                $query->where($column, $filterId);
            }

            return;
        }

        $assigned = $this->assignedBranchIds($user);
        if ($assigned === []) {
            $query->whereRaw('1 = 0');

            return;
        }

        $query->whereIn($column, $assigned);

        if ($filterId) {
            if (in_array($filterId, $assigned, true)) {
                $query->where($column, $filterId);
            } else {
                $query->whereRaw('1 = 0');
            }
        }
    }

    /**
     * Backward-compatible alias for applyBranchScope.
     */
    public function applyBranchColumnScope(
        Builder $query,
        ?User $user,
        string $column = 'branch_id',
        mixed $filterBranchId = null
    ): void {
        $this->applyBranchScope($query, $user, $column, $filterBranchId ? (int) $filterBranchId : null);
    }

    /**
     * Assert that the current user has permission to access the target branch.
     * Aborts with HTTP 403 Forbidden on violation.
     */
    public function assertBranchAccessible(?User $user, int $branchId): void
    {
        if ($this->bypassesBranchScope($user)) {
            return;
        }

        $assigned = $this->assignedBranchIds($user);
        if ($assigned === [] || ! in_array($branchId, $assigned, true)) {
            abort(403, 'Forbidden: You do not have permission to access data for this branch.');
        }
    }

    /**
     * User directory is stricter than operational data: only true admins see every
     * employee. Branch managers remain limited to staff assigned to their branches
     * even if they hold global report/dashboard permissions.
     */
    public function applyUserDirectoryScope(Builder $query, ?User $user): void
    {
        if (! $user || $user->isGuestAccount()) {
            $query->whereRaw('1 = 0');

            return;
        }

        if ($this->hasGlobalBranchAccess($user)) {
            return;
        }

        $assigned = $this->assignedBranchIds($user);
        if ($assigned === []) {
            $query->whereRaw('1 = 0');

            return;
        }

        $query->whereHas('branches', fn (Builder $b) => $b->whereIn('branches.id', $assigned));
    }

    /**
     * Operational staff may only assign users to a branch they themselves belong to.
     */
    public function assertCanAssignBranch(?User $user, int $branchId): void
    {
        if ($this->hasGlobalBranchAccess($user)) {
            return;
        }

        $assigned = $this->assignedBranchIds($user);
        if ($assigned === [] || ! in_array($branchId, $assigned, true)) {
            abort(403, 'Forbidden: You do not have permission to assign users to this branch.');
        }
    }

    /**
     * Prevent Branch A managers from viewing or mutating Branch B employees.
     */
    public function assertUserManageable(?User $actor, User $subject): void
    {
        if ($this->hasGlobalBranchAccess($actor)) {
            return;
        }

        if (! $actor || $actor->isGuestAccount()) {
            abort(403, 'You cannot manage users for this branch.');
        }

        $assigned = $this->assignedBranchIds($actor);
        $subjectBranchIds = $subject->branches()
            ->pluck('branches.id')
            ->map(fn ($id) => (int) $id)
            ->all();

        if ($assigned === [] || $subjectBranchIds === [] || array_intersect($assigned, $subjectBranchIds) === []) {
            abort(403, 'You cannot manage users for this branch.');
        }
    }

    /**
     * Restrict bookings to allowed / filtered branches.
     */
    public function applyBookingBranchScope(Builder $query, ?User $user, mixed $filterBranchId = null): void
    {
        if ($user?->isGuestAccount()) {
            return;
        }

        $filterId = $filterBranchId ? (int) $filterBranchId : null;
        $table = $query->getModel()->getTable();

        if (Schema::hasColumn($table, 'branch_id')) {
            $this->applyBranchScope($query, $user, "{$table}.branch_id", $filterId);

            return;
        }

        if ($this->bypassesBranchScope($user)) {
            if ($filterId) {
                $query->whereHas('rooms', fn (Builder $r) => $r->where('branch_id', $filterId));
            }

            return;
        }

        $assigned = $this->assignedBranchIds($user);
        if ($assigned === []) {
            $query->whereRaw('1 = 0');

            return;
        }

        $query->whereHas('rooms', function (Builder $r) use ($assigned, $filterId) {
            $r->whereIn('branch_id', $assigned);
            if ($filterId) {
                $r->where('branch_id', $filterId);
            }
        });
    }

    /**
     * Restrict food orders to allowed / filtered branches.
     */
    /**
     * Bulk writes: every ID must exist, share one branch, and that branch must be
     * authorized. A single foreign ID aborts the whole request.
     *
     * @param  class-string<Model>  $modelClass
     * @param  array<int, mixed>  $ids
     */
    public function assertBulkIdsBelongToAuthorizedBranches(
        string $modelClass,
        array $ids,
        ?User $user,
        string $column = 'branch_id'
    ): void {
        $ids = array_values(array_unique(array_filter(array_map('intval', $ids))));
        if ($ids === []) {
            abort(403, 'Unauthorized: Cross-branch bulk operation detected.');
        }

        /** @var Model $model */
        $model = new $modelClass;
        $rows = $modelClass::query()
            ->withoutGlobalScope(BranchScope::class)
            ->whereIn($model->getKeyName(), $ids)
            ->get([$model->getKeyName(), $column]);

        if ($rows->count() !== count($ids)) {
            abort(403, 'Unauthorized: Cross-branch bulk operation detected.');
        }

        $branchIds = $rows
            ->pluck($column)
            ->map(fn ($id) => $id === null || $id === '' ? null : (int) $id)
            ->unique()
            ->values();

        if ($branchIds->count() !== 1 || $branchIds->first() === null) {
            abort(403, 'Unauthorized: Cross-branch bulk operation detected.');
        }

        $this->assertBranchAccessible($user, (int) $branchIds->first());
    }

    public function applyFoodOrderBranchScope(Builder $query, ?User $user, mixed $filterBranchId = null): void
    {
        $filterId = $filterBranchId ? (int) $filterBranchId : null;
        $table = $query->getModel()->getTable();

        if (Schema::hasColumn($table, 'branch_id')) {
            $this->applyBranchScope($query, $user, "{$table}.branch_id", $filterId);

            return;
        }

        $query->whereHas('restaurantTable', function (Builder $t) use ($user, $filterId) {
            if (Schema::hasColumn($t->getModel()->getTable(), 'branch_id')) {
                $this->applyBranchScope($t, $user, 'branch_id', $filterId);
            } elseif ($user && ! $this->bypassesBranchScope($user)) {
                $assigned = $this->assignedBranchIds($user);
                if ($assigned === []) {
                    $t->whereRaw('1 = 0');
                }
            }
        });
    }
}
