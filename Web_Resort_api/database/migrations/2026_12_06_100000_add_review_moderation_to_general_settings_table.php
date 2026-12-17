<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('general_settings', function (Blueprint $table) {
            if (! Schema::hasColumn('general_settings', 'room_review_moderation')) {
                $table->string('room_review_moderation', 32)
                    ->default('staff_approval')
                    ->after('session_timeout_minutes');
            }

            if (! Schema::hasColumn('general_settings', 'dish_review_moderation')) {
                $table->string('dish_review_moderation', 32)
                    ->default('staff_approval')
                    ->after('room_review_moderation');
            }
        });
    }

    public function down(): void
    {
        Schema::table('general_settings', function (Blueprint $table) {
            foreach (['dish_review_moderation', 'room_review_moderation'] as $column) {
                if (Schema::hasColumn('general_settings', $column)) {
                    $table->dropColumn($column);
                }
            }
        });
    }
};