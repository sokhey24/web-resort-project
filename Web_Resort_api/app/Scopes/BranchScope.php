<?php

namespace App\Scopes;

use App\Models\User;
use App\Services\BranchAccessService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Scope;
use Illuminate\Support\Facades\Schema;

/**
 * Restricts SELECT queries to the authenticated staff member's assigned branches.
 * Admins, guests, and unauthenticated catalogue reads are left untouched.
 */
class BranchScope implements Scope
{
    public function apply(Builder $builder, Model $model): void
    {
        $user = auth()->user();
        if (! $user instanceof User) {
            return;
        }
        if ($user->isGuestAccount()) {
            return;
        }

        $access = app(BranchAccessService::class);
        if ($access->bypassesBranchScope($user)) {
            return;
        }

        $table = $model->getTable();
        if (! Schema::hasColumn($table, 'branch_id')) {
            return;
        }

        $assigned = $access->assignedBranchIds($user);
        if ($assigned === []) {
            $builder->whereRaw('1 = 0');

            return;
        }

        $builder->whereIn($model->qualifyColumn('branch_id'), $assigned);
    }
}
