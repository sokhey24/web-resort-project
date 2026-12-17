<?php

use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\Website\WebsiteContentController;
use App\Http\Controllers\Api\Payment\StripeWebhookController;
use App\Http\Controllers\Api\Resort\SettingController;

// Public — database readiness (no host, credentials, or exception details in responses)
Route::get('health/db', function () {
    try {
        DB::select('SELECT 1');

        return response()->json(['status' => 'ok'], 200);
    } catch (\PDOException|QueryException) {
        return response()->json(['status' => 'unavailable'], 503);
    }
})->middleware('throttle:30,1');

// Public — resort website reads CMS content without auth
Route::get('website-content', [WebsiteContentController::class, 'index']);
Route::get('settings/general', [SettingController::class, 'general']);

Route::post('stripe/webhook', [StripeWebhookController::class, 'handle']);

require __DIR__.'/cardpayway.php';

require __DIR__ . '/auth.php';
require __DIR__ . '/admin.php';
require __DIR__ . '/customer.php';
