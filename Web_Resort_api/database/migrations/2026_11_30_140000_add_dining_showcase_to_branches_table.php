<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('branches', function (Blueprint $table) {
            if (! Schema::hasColumn('branches', 'dining_showcase_enabled')) {
                $table->boolean('dining_showcase_enabled')->default(true)->after('amenities');
            }
            if (! Schema::hasColumn('branches', 'dining_showcase_config')) {
                $table->json('dining_showcase_config')->nullable()->after('dining_showcase_enabled');
            }
        });
    }

    public function down(): void
    {
        Schema::table('branches', function (Blueprint $table) {
            if (Schema::hasColumn('branches', 'dining_showcase_config')) {
                $table->dropColumn('dining_showcase_config');
            }
            if (Schema::hasColumn('branches', 'dining_showcase_enabled')) {
                $table->dropColumn('dining_showcase_enabled');
            }
        });
    }
};