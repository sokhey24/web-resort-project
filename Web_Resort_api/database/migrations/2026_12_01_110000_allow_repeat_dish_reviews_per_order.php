<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('menu_item_reviews', function (Blueprint $table) {
            $table->dropForeign(['user_id']);
            $table->dropForeign(['menu_item_id']);
            $table->dropUnique('menu_item_reviews_user_item_unique');
            $table->unique(
                ['user_id', 'menu_item_id', 'food_order_id'],
                'menu_item_reviews_user_item_order_unique'
            );
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
            $table->foreign('menu_item_id')->references('id')->on('menu_items')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('menu_item_reviews', function (Blueprint $table) {
            $table->dropForeign(['user_id']);
            $table->dropForeign(['menu_item_id']);
            $table->dropUnique('menu_item_reviews_user_item_order_unique');
            $table->unique(['user_id', 'menu_item_id'], 'menu_item_reviews_user_item_unique');
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
            $table->foreign('menu_item_id')->references('id')->on('menu_items')->cascadeOnDelete();
        });
    }
};