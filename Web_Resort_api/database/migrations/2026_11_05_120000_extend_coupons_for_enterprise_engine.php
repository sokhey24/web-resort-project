<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('coupons', function (Blueprint $table) {
            $table->enum('applicable_to', ['rooms', 'restaurant', 'all'])->default('all')->after('status');
            $table->foreignId('branch_id')->nullable()->after('applicable_to')->constrained('branches')->nullOnDelete();
            $table->decimal('max_discount_amount', 10, 2)->nullable()->after('min_order');
            $table->integer('usage_per_user_limit')->default(1)->after('usage_limit');
            $table->timestamp('start_date')->nullable()->after('usage_per_user_limit');
        });

        Schema::table('food_orders', function (Blueprint $table) {
            $table->foreignId('coupon_id')->nullable()->after('branch_id')->constrained('coupons')->nullOnDelete();
            $table->decimal('discount_amount', 10, 2)->default(0)->after('subtotal');
        });

        Schema::create('coupon_usages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('coupon_id')->constrained('coupons')->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('booking_id')->nullable()->constrained('bookings')->nullOnDelete();
            $table->foreignId('food_order_id')->nullable()->constrained('food_orders')->nullOnDelete();
            $table->decimal('discount_amount', 10, 2)->default(0);
            $table->timestamps();

            $table->index(['coupon_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('coupon_usages');

        Schema::table('food_orders', function (Blueprint $table) {
            $table->dropConstrainedForeignId('coupon_id');
            $table->dropColumn('discount_amount');
        });

        Schema::table('coupons', function (Blueprint $table) {
            $table->dropConstrainedForeignId('branch_id');
            $table->dropColumn([
                'applicable_to',
                'max_discount_amount',
                'usage_per_user_limit',
                'start_date',
            ]);
        });
    }
};
