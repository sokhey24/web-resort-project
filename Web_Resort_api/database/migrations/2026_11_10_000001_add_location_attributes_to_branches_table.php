<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('branches', function (Blueprint $table) {
            if (! Schema::hasColumn('branches', 'region_group')) {
                $table->string('region_group', 100)->default('coastal')->after('city');
            }
            if (! Schema::hasColumn('branches', 'google_maps_url')) {
                $table->text('google_maps_url')->nullable()->after('longitude');
            }
            if (! Schema::hasColumn('branches', 'arrival_guide')) {
                $table->text('arrival_guide')->nullable()->after('google_maps_url');
            }
            if (! Schema::hasColumn('branches', 'arrival_guide_km')) {
                $table->text('arrival_guide_km')->nullable()->after('arrival_guide');
            }
            if (! Schema::hasColumn('branches', 'display_order')) {
                $table->integer('display_order')->default(0)->after('status');
            }
        });
    }

    public function down(): void
    {
        Schema::table('branches', function (Blueprint $table) {
            $columns = [
                'region_group',
                'google_maps_url',
                'arrival_guide',
                'arrival_guide_km',
                'display_order',
            ];
            foreach ($columns as $col) {
                if (Schema::hasColumn('branches', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};
