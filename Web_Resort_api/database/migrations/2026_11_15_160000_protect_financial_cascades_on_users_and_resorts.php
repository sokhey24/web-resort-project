<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * H-07: Keep financial history when a user (or resort) account is removed.
 *
 * - Soft-deletes on users (deleted_at) so hard DELETE is rare.
 * - bookings.user_id / payments.user_id: cascade → restrict (DB refuses hard delete).
 * - bookings.resort_id: cascade → restrict (deleting a resort must not wipe bookings).
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('users') && ! Schema::hasColumn('users', 'deleted_at')) {
            Schema::table('users', function (Blueprint $table) {
                $table->softDeletes();
            });
        }

        $this->replaceForeignKey('bookings', 'user_id', 'users', 'restrict');
        $this->replaceForeignKey('payments', 'user_id', 'users', 'restrict');
        $this->replaceForeignKey('bookings', 'resort_id', 'resorts', 'restrict');
    }

    public function down(): void
    {
        $this->replaceForeignKey('bookings', 'user_id', 'users', 'cascade');
        $this->replaceForeignKey('payments', 'user_id', 'users', 'cascade');
        $this->replaceForeignKey('bookings', 'resort_id', 'resorts', 'cascade');

        if (Schema::hasTable('users') && Schema::hasColumn('users', 'deleted_at')) {
            Schema::table('users', function (Blueprint $table) {
                $table->dropSoftDeletes();
            });
        }
    }

    /**
     * Drop the existing FK on $column (if any) and recreate it with cascade or restrict.
     * No-ops gracefully on SQLite when the driver cannot introspect constraint names.
     */
    private function replaceForeignKey(string $table, string $column, string $references, string $onDelete): void
    {
        if (! Schema::hasTable($table) || ! Schema::hasColumn($table, $column)) {
            return;
        }

        $driver = Schema::getConnection()->getDriverName();

        if ($driver === 'mysql') {
            $this->dropMysqlForeignKeyIfExists($table, $column);
        } else {
            // SQLite / others: Laravel rebuilds the table when dropping a foreign key.
            try {
                Schema::table($table, function (Blueprint $blueprint) use ($column) {
                    $blueprint->dropForeign([$column]);
                });
            } catch (\Throwable) {
                // Constraint may already be absent (partial re-runs).
            }
        }

        Schema::table($table, function (Blueprint $blueprint) use ($column, $references, $onDelete) {
            $fk = $blueprint->foreign($column)->references('id')->on($references);
            if ($onDelete === 'restrict') {
                $fk->restrictOnDelete();
            } else {
                $fk->cascadeOnDelete();
            }
        });
    }

    private function dropMysqlForeignKeyIfExists(string $table, string $column): void
    {
        $db = Schema::getConnection()->getDatabaseName();
        $row = DB::selectOne(
            'SELECT CONSTRAINT_NAME AS name FROM information_schema.KEY_COLUMN_USAGE
             WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ? AND REFERENCED_TABLE_NAME IS NOT NULL
             LIMIT 1',
            [$db, $table, $column]
        );

        if (! $row?->name) {
            return;
        }

        $safeTable = str_replace('`', '``', $table);
        $safeName = str_replace('`', '``', $row->name);
        DB::statement("ALTER TABLE `{$safeTable}` DROP FOREIGN KEY `{$safeName}`");
    }
};
