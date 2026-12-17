<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('rooms', function (Blueprint $table) {
            $table->decimal('tax_rate', 5, 4)->nullable()->after('price_per_night')
                ->comment('Custom tax rate override (e.g. 0.1000 for 10%). Null inherits global setting.');
            $table->decimal('service_charge_rate', 5, 4)->nullable()->after('tax_rate')
                ->comment('Custom service charge rate override (e.g. 0.0500 for 5%). Null inherits global setting.');
        });
    }

    public function down(): void
    {
        Schema::table('rooms', function (Blueprint $table) {
            $table->dropColumn(['tax_rate', 'service_charge_rate']);
        });
    }
};
