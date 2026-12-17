<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * table => [index name => columns]
     *
     * @var array<string, array<string, list<string>>>
     */
    private const INDEXES = [
        // Availability / overlap queries: status filter + stay-window range.
        'bookings' => ['bookings_status_stay_idx' => ['status', 'check_in', 'check_out']],
        // Room -> bookings lookups when resolving busy rooms.
        'booking_rooms' => ['booking_rooms_room_booking_idx' => ['room_id', 'booking_id']],
        // Branch room listings filtered by status.
        'rooms' => ['rooms_branch_status_idx' => ['branch_id', 'status']],
    ];

    public function up(): void
    {
        foreach (self::INDEXES as $table => $indexes) {
            if (! Schema::hasTable($table)) {
                continue;
            }

            foreach ($indexes as $name => $columns) {
                if (! Schema::hasColumns($table, $columns) || Schema::hasIndex($table, $name)) {
                    continue;
                }

                Schema::table($table, fn (Blueprint $t) => $t->index($columns, $name));
            }
        }
    }

    public function down(): void
    {
        foreach (self::INDEXES as $table => $indexes) {
            if (! Schema::hasTable($table)) {
                continue;
            }

            foreach (array_keys($indexes) as $name) {
                if (Schema::hasIndex($table, $name)) {
                    Schema::table($table, fn (Blueprint $t) => $t->dropIndex($name));
                }
            }
        }
    }
};
