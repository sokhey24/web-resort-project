<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Carbon\Carbon;

return new class extends Migration
{
    private const RESORT_TZ = 'Asia/Phnom_Penh';

    public function up(): void
    {
        Schema::table('coupons', function (Blueprint $table) {
            $table->timestamp('expires_at')->nullable()->change();
        });

        $this->backfillExpirationEndOfDayInResortTz();

        if (Schema::hasColumn('coupons', 'start_date')) {
            Schema::table('coupons', function (Blueprint $table) {
                $table->timestamp('start_date')->nullable()->change();
            });
        }
    }

    public function down(): void
    {
        Schema::table('coupons', function (Blueprint $table) {
            $table->date('expires_at')->nullable()->change();
        });
    }

    protected function backfillExpirationEndOfDayInResortTz(): void
    {
        $rows = DB::table('coupons')->whereNotNull('expires_at')->get(['id', 'expires_at']);

        foreach ($rows as $row) {
            $stored = Carbon::parse($row->expires_at, 'UTC');

            // Legacy date-only rows land at 00:00:00 UTC — extend to end of that calendar day in Cambodia.
            if ($stored->format('H:i:s') !== '00:00:00') {
                continue;
            }

            $calendarDate = $stored->format('Y-m-d');
            $endUtc = Carbon::createFromFormat(
                'Y-m-d H:i:s',
                $calendarDate.' 23:59:59',
                self::RESORT_TZ
            )->utc();

            DB::table('coupons')->where('id', $row->id)->update([
                'expires_at' => $endUtc,
            ]);
        }
    }
};
