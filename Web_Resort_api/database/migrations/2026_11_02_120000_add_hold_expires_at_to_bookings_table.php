<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Checkout hold: website pending bookings block inventory only until hold_expires_at.
 *
 * Existing pending rows keep hold_expires_at NULL — they continue to block (legacy/staff
 * behaviour) until cancelled or confirmed; no automatic mass-expiry on migrate.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('bookings', function (Blueprint $table) {
            $table->timestamp('hold_expires_at')->nullable()->after('confirmed_at');
            $table->index(['status', 'hold_expires_at'], 'bookings_status_hold_expires_idx');
        });
    }

    public function down(): void
    {
        Schema::table('bookings', function (Blueprint $table) {
            $table->dropIndex('bookings_status_hold_expires_idx');
            $table->dropColumn('hold_expires_at');
        });
    }
};
