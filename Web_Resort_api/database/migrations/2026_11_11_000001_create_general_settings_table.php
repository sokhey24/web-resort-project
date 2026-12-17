<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('general_settings', function (Blueprint $table) {
            $table->id();
            $table->string('resort_name')->nullable();
            $table->string('resort_email')->nullable();
            $table->string('resort_phone')->nullable();
            $table->text('resort_address')->nullable();
            $table->string('currency', 8)->default('USD');
            $table->string('timezone')->default('Asia/Phnom_Penh');
            $table->string('language', 8)->default('en');
            $table->string('date_format', 32)->default('YYYY-MM-DD');
            $table->string('check_in_time', 8)->default('14:00');
            $table->string('check_out_time', 8)->default('12:00');
            $table->decimal('tax_rate_percent', 8, 2)->default(10);
            $table->decimal('service_charge_rate_percent', 8, 2)->default(10);
            $table->unsignedInteger('khr_rate')->default(4100);
            $table->unsignedSmallInteger('session_timeout_minutes')->default(60);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('general_settings');
    }
};
