<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('menu_items', function (Blueprint $table) {
            $table->string('name_km')->nullable()->after('name');
            $table->boolean('is_featured')->default(false)->after('is_available');
            // Editorial rating (0.0 - 5.0). Null means "not rated"; the API never invents one.
            $table->decimal('rating', 2, 1)->nullable()->after('is_featured');
            $table->index(['is_available', 'is_featured'], 'menu_items_popular_idx');
        });
    }

    public function down(): void
    {
        Schema::table('menu_items', function (Blueprint $table) {
            $table->dropIndex('menu_items_popular_idx');
            $table->dropColumn(['name_km', 'is_featured', 'rating']);
        });
    }
};
