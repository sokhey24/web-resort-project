<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('general_settings', function (Blueprint $table) {
            if (! Schema::hasColumn('general_settings', 'khr_rate')) {
                $table->unsignedInteger('khr_rate')->default(4100)->after('service_charge_rate_percent');
            }

            if (! Schema::hasColumn('general_settings', 'maintenance_mode')) {
                $table->boolean('maintenance_mode')->default(false)->after('khr_rate');
            }

            if (! Schema::hasColumn('general_settings', 'online_booking_enabled')) {
                $table->boolean('online_booking_enabled')->default(true)->after('maintenance_mode');
            }

            if (! Schema::hasColumn('general_settings', 'receipt_footer_note')) {
                $table->text('receipt_footer_note')->nullable()->after('online_booking_enabled');
            }
        });
    }

    public function down(): void
    {
        Schema::table('general_settings', function (Blueprint $table) {
            $columns = ['receipt_footer_note', 'online_booking_enabled', 'maintenance_mode'];

            foreach ($columns as $column) {
                if (Schema::hasColumn('general_settings', $column)) {
                    $table->dropColumn($column);
                }
            }
        });
    }
};