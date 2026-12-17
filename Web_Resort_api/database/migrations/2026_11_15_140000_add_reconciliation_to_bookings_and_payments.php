<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** @var list<string> */
    private const TABLES = ['bookings', 'payments'];

    public function up(): void
    {
        foreach (self::TABLES as $table) {
            if (! Schema::hasTable($table)) {
                continue;
            }

            Schema::table($table, function (Blueprint $t) use ($table) {
                if (! Schema::hasColumn($table, 'needs_reconciliation')) {
                    $t->boolean('needs_reconciliation')->default(false)->index();
                }
                if (! Schema::hasColumn($table, 'reconciliation_reason')) {
                    $t->string('reconciliation_reason')->nullable();
                }
            });
        }
    }

    public function down(): void
    {
        foreach (self::TABLES as $table) {
            if (! Schema::hasTable($table)) {
                continue;
            }

            Schema::table($table, function (Blueprint $t) use ($table) {
                if (Schema::hasColumn($table, 'needs_reconciliation')) {
                    $t->dropIndex(['needs_reconciliation']);
                    $t->dropColumn('needs_reconciliation');
                }
                if (Schema::hasColumn($table, 'reconciliation_reason')) {
                    $t->dropColumn('reconciliation_reason');
                }
            });
        }
    }
};
