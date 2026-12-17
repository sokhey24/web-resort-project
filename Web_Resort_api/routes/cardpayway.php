<?php

use App\Http\Controllers\Api\Payment\CardPayWayPaymentController;
use App\Http\Controllers\Api\Payment\CardPayWayWebhookController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Card PayWay (ABA / local card gateway)
|--------------------------------------------------------------------------
|
| Loaded from routes/api.php so all paths are under /api/...
|
| Public (no Sanctum):
|   POST /api/cardpayway/callback     — server-to-server IPN (verify hash)
|   GET|POST /api/cardpayway/return   — browser return after hosted checkout
|
| Guest (auth:sanctum + token.version), same prefix as other customer payments:
|   POST /api/customer/bookings/{booking}/cardpayway/checkout
|   POST /api/customer/food-orders/{food_order}/cardpayway/checkout
|   POST /api/customer/payments/{payment}/cardpayway/sync
|
| Frontend flow (mirror Stripe on PaymentPage):
|   1. Guest completes booking → /payment?channel=cardpayway (your choice)
|   2. POST checkout → receive redirect_url or form fields + payment id
|   3. Poll sync or wait for callback → settle via PaymentService
|
*/

Route::prefix('cardpayway')->name('cardpayway.')->group(function () {
    Route::post('callback', [CardPayWayWebhookController::class, 'callback'])
        ->middleware('throttle:120,1');

    Route::match(['get', 'post'], 'return', [CardPayWayWebhookController::class, 'return'])
        ->middleware('throttle:60,1');
});

Route::middleware(['auth:sanctum', 'token.version'])
    ->prefix('customer')
    ->group(function () {
        Route::post('bookings/{booking}/cardpayway/checkout', [CardPayWayPaymentController::class, 'storeBookingCheckout'])
            ->middleware('throttle:30,1');

        Route::post('food-orders/{food_order}/cardpayway/checkout', [CardPayWayPaymentController::class, 'storeFoodCheckout'])
            ->middleware('throttle:30,1');

        Route::post('payments/{payment}/cardpayway/sync', [CardPayWayPaymentController::class, 'sync'])
            ->middleware('throttle:60,1');
    });