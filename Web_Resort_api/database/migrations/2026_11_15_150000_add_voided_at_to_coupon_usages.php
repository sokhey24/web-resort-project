<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('coupon_usages') || Schema::hasColumn('coupon_usages', 'voided_at')) {
            return;
        }

        Schema::table('coupon_usages', function (Blueprint $table) {
            // Set when the booking is cancelled / its hold expires; the row stays for audit.
            $table->timestamp('voided_at')->nullable()->after('discount_amount');
        });
    }

    public function down(): void
    {
        if (Schema::hasTable('coupon_usages') && Schema::hasColumn('coupon_usages', 'voided_at')) {
            Schema::table('coupon_usages', function (Blueprint $table) {
                $table->dropColumn('voided_at');
            });
        }
    }
};
