<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Nested FK must live on the same branch as the parent being written.
 * A NULL branch_id on the related row means "shared across the resort" and is allowed.
 */
class SameBranchAs implements ValidationRule
{
    public function __construct(
        protected string $table,
        protected mixed $branchId,
        protected string $column = 'branch_id',
    ) {}

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if ($value === null || $value === '') {
            return;
        }

        $expected = (int) $this->branchId;
        if ($expected <= 0) {
            $fail('The selected :attribute does not belong to the authorized branch.');

            return;
        }

        if (! Schema::hasTable($this->table) || ! Schema::hasColumn($this->table, $this->column)) {
            $fail('The selected :attribute does not belong to the authorized branch.');

            return;
        }

        $row = DB::table($this->table)->where('id', $value)->first([$this->column]);
        if (! $row) {
            $fail('The selected :attribute does not belong to the authorized branch.');

            return;
        }

        $related = $row->{$this->column};
        if ($related === null || $related === '') {
            return;
        }

        if ((int) $related !== $expected) {
            $fail('The selected :attribute does not belong to the authorized branch.');
        }
    }
}
