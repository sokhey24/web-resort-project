<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Single-row settings table controlling the post-purchase "bounce-back"
     * voucher embedded in booking/dining confirmation emails.
     */
    public function up(): void
    {
        Schema::create('email_campaign_settings', function (Blueprint $table) {
            $table->id();
            $table->boolean('promo_invoice_enabled')->default(false);
            $table->enum('promo_invoice_trigger', ['first_booking_only', 'all_bookings', 'all_orders'])
                ->default('first_booking_only');
            $table->foreignId('promo_invoice_coupon_id')->nullable()->constrained('coupons')->nullOnDelete();
            $table->boolean('festival_mode_enabled')->default(false);
            $table->string('festival_campaign_name', 100)->nullable();
            $table->foreignId('festival_coupon_id')->nullable()->constrained('coupons')->nullOnDelete();
            $table->timestamps();
        });

        DB::table('email_campaign_settings')->insert([
            'promo_invoice_enabled' => false,
            'promo_invoice_trigger' => 'first_booking_only',
            'festival_mode_enabled' => false,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function down(): void
    {
        Schema::dropIfExists('email_campaign_settings');
    }
};
