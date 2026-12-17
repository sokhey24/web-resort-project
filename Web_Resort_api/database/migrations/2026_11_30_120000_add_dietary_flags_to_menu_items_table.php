<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('menu_items', function (Blueprint $table) {
            if (! Schema::hasColumn('menu_items', 'is_vegetarian')) {
                $table->boolean('is_vegetarian')->default(false)->after('is_featured');
            }
            if (! Schema::hasColumn('menu_items', 'is_spicy')) {
                $table->boolean('is_spicy')->default(false)->after('is_vegetarian');
            }
            if (! Schema::hasColumn('menu_items', 'is_chefs_pick')) {
                $table->boolean('is_chefs_pick')->default(false)->after('is_spicy');
            }
        });
    }

    public function down(): void
    {
        Schema::table('menu_items', function (Blueprint $table) {
            $columns = array_filter([
                Schema::hasColumn('menu_items', 'is_chefs_pick') ? 'is_chefs_pick' : null,
                Schema::hasColumn('menu_items', 'is_spicy') ? 'is_spicy' : null,
                Schema::hasColumn('menu_items', 'is_vegetarian') ? 'is_vegetarian' : null,
            ]);
            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });
    }
};