<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\Resort\ResortController;
use App\Http\Controllers\Api\Resort\BranchController;
use App\Http\Controllers\Api\Resort\FacilityController;
use App\Http\Controllers\Api\Resort\GalleryController;
use App\Http\Controllers\Api\Room\RoomController;
use App\Http\Controllers\Api\Room\RoomTypeController;
use App\Http\Controllers\Api\Booking\BookingController;
use App\Http\Controllers\Api\Booking\BookingQuoteController;
use App\Http\Controllers\Api\Booking\BookingLookupController;
use App\Http\Controllers\Api\Booking\BookingStatusController;
use App\Http\Controllers\Api\Booking\GuestFolioController;
use App\Http\Controllers\Api\Booking\GuestBookingRescheduleController;
use App\Http\Controllers\Api\Payment\PaymentController;
use App\Http\Controllers\Api\Payment\KhqrPaymentController;
use App\Http\Controllers\Api\Payment\StripePaymentController;
use App\Http\Controllers\Api\Payment\InvoiceController;
use App\Http\Controllers\Api\Customer\CustomerRestaurantController;
use App\Http\Controllers\Api\Restaurant\MenuItemController;
use App\Http\Controllers\Api\Restaurant\FoodCategoryController;
use App\Http\Controllers\Api\Restaurant\RestaurantTableController;
use App\Http\Controllers\Api\Restaurant\TableReservationController;
use App\Http\Controllers\Api\Restaurant\GuestTableReservationController;
use App\Http\Controllers\Api\Restaurant\FoodOrderController;
use App\Http\Controllers\Api\Review\MenuItemReviewController;
use App\Http\Controllers\Api\Review\ReviewController;
use App\Http\Controllers\Api\Activity\ActivityBookingController;
use App\Http\Controllers\Api\Service\ServiceInquiryController;
use App\Http\Controllers\Api\Customer\ContactInquiryController;
use App\Http\Controllers\Api\Customer\GuestMessageController;
use App\Http\Controllers\Api\Customer\AIChatController;
use App\Http\Controllers\Api\Legal\PublicLegalController;
use App\Http\Controllers\Api\Notification\UserNotificationController;

// Public browsing routes (no auth required)
Route::prefix('customer')->group(function () {
    Route::get('/resorts',    [ResortController::class, 'index']);
    Route::get('/resorts/{resort}', [ResortController::class, 'show']);
    Route::get('/branches',   [BranchController::class, 'index']);
    Route::get('/branches/{branch}', [BranchController::class, 'show']);
    Route::get('/branches/{branch}/rooms', [BranchController::class, 'rooms']);
    Route::get('/branches/{branch}/tables', [BranchController::class, 'tables']);
    Route::get('/facilities', [FacilityController::class, 'index']);
    Route::get('/gallery',    [GalleryController::class, 'index']);
    Route::get('/rooms',      [RoomController::class, 'index']);
    Route::get('/rooms/{room}', [RoomController::class, 'show']);
    Route::get('/room-types', [RoomTypeController::class, 'index']);
    // Live popular dishes for the homepage (cached; busted on any menu write).
    Route::get('/menu/popular', [CustomerRestaurantController::class, 'popular'])
        ->middleware('throttle:120,1');
    Route::get('/menu-items', [MenuItemController::class, 'index']);
    Route::get('/menu-items/{menu_item}', [MenuItemController::class, 'show']);
    Route::get('/menu-items/{menu_item}/reviews', [MenuItemReviewController::class, 'publicIndex']);
    Route::get('/food-categories', [FoodCategoryController::class, 'index']);
    Route::get('/food-categories/{food_category}', [FoodCategoryController::class, 'show']);
    Route::get('/reviews',    [ReviewController::class, 'index']);

    // Authoritative price + availability pre-check. Public because the guest site
    // quotes before sign-in; throttled because it is an unauthenticated read.
    Route::post('/booking/quote', [BookingQuoteController::class, 'store'])
        ->middleware('throttle:60,1');
    // Canonical name used by the guest site (`/booking/quote` is kept for older clients).
    Route::post('/booking-quote', [BookingQuoteController::class, 'store'])
        ->middleware('throttle:60,1');

    // Public reservation status lookup (booking code + email/phone). Strictly throttled.
    Route::post('/booking/lookup', [BookingLookupController::class, 'store'])
        ->middleware('throttle:20,1');

    Route::get('/legal/{slug}', [PublicLegalController::class, 'show'])
        ->middleware('throttle:120,1');

    Route::post('/activity-bookings', [ActivityBookingController::class, 'store'])
        ->middleware(['optional.sanctum', 'throttle:30,1']);

    Route::post('/service-inquiries', [ServiceInquiryController::class, 'store'])
        ->middleware(['optional.sanctum', 'throttle:30,1']);

    Route::post('/contact-inquiries', [ContactInquiryController::class, 'store'])
        ->middleware(['optional.sanctum', 'throttle:30,1']);

    Route::post('/table-reservation-requests', [GuestTableReservationController::class, 'store'])
        ->middleware(['optional.sanctum', 'throttle:30,1']);
    Route::post('/table-reservations', [GuestTableReservationController::class, 'store'])
        ->middleware(['optional.sanctum', 'throttle:30,1']);

    Route::post('/coupons/validate', [\App\Http\Controllers\Api\Customer\CouponValidateController::class, 'store'])
        ->middleware(['optional.sanctum', 'throttle:60,1']);

    Route::post('/ai/chat', [AIChatController::class, 'store'])
        ->middleware(['optional.sanctum', 'throttle:20,1']);

    Route::post('/ai/chat/stream', [AIChatController::class, 'stream'])
        ->middleware(['optional.sanctum', 'throttle:20,1']);
});

// Authenticated customer routes
Route::middleware(['auth:sanctum', 'token.version'])->prefix('customer')->group(function () {
    // Route removed for security: Customers must not access administrative aggregate summaries

    Route::get('messages', [GuestMessageController::class, 'index']);

    Route::get('notifications', [UserNotificationController::class, 'index']);
    Route::patch('notifications/{notification}/read', [UserNotificationController::class, 'markRead']);
    Route::post('notifications/read-all', [UserNotificationController::class, 'markAllRead']);
    Route::delete('notifications', [UserNotificationController::class, 'clearAll'])
        ->name('notifications.clear_all');

    // Bookings
    // Guests can never delete a booking; cancellation goes through the status workflow so
    // paid reservations keep their ledger trail (refund / reconciliation).
    // Store is throttled separately to curb scripted room-hold spam.
    Route::post('bookings', [BookingController::class, 'store'])
        ->middleware('throttle:10,1');
    Route::get('bookings/pending-checkout', [BookingController::class, 'indexPendingCheckout']);
    Route::post('bookings/pending-checkout/abandon', [BookingController::class, 'abandonPendingCheckout']);
    Route::apiResource('bookings', BookingController::class)->except(['store', 'destroy']);
    Route::post('bookings/{booking}/release-hold', [BookingController::class, 'releaseHold']);
    Route::get('bookings/{booking}/status', [BookingStatusController::class, 'index']);
    Route::get('bookings/{booking}/folio', [GuestFolioController::class, 'show']);
    Route::get('bookings/{booking}/folio/pdf', [GuestFolioController::class, 'invoicePdf']);
    Route::post('bookings/{booking}/reschedule/quote', [GuestBookingRescheduleController::class, 'quote']);
    Route::post('bookings/{booking}/reschedule', [GuestBookingRescheduleController::class, 'apply']);

    // Payments & Invoices
    // Read-only: guests must pay through KHQR / Stripe checkout, never create or mutate payments directly.
    Route::apiResource('payments', PaymentController::class)->only(['index', 'show']);
    Route::post('bookings/{booking}/khqr', [KhqrPaymentController::class, 'store']);
    Route::post('bookings/{booking}/stripe/payment-intent', [StripePaymentController::class, 'storeIntent']);
    Route::post('payments/{payment}/stripe/sync', [StripePaymentController::class, 'sync']);
    Route::post('khqr/verify', [KhqrPaymentController::class, 'verifyByMd5']);
    Route::post('payments/{payment}/khqr/verify', [KhqrPaymentController::class, 'verify']);
    Route::apiResource('invoices', InvoiceController::class);

    // Restaurant
    Route::apiResource('restaurant-tables',   RestaurantTableController::class);
    Route::apiResource('table-reservations',  TableReservationController::class);
    // Customer channel: checkout never needs a table; staff/POS table orders use the admin API.
    Route::get('food-orders',                    [FoodOrderController::class, 'customerIndex']);
    Route::post('food-orders',                   [FoodOrderController::class, 'storeGuest'])->middleware('throttle:20,1');
    Route::get('food-orders/{food_order}',       [FoodOrderController::class, 'customerShow']);
    Route::match(['put', 'patch'], 'food-orders/{food_order}', [FoodOrderController::class, 'customerUpdate']);
    Route::delete('food-orders/{food_order}',    [FoodOrderController::class, 'customerDestroy']);
    Route::post('food-orders/{food_order}/khqr', [FoodOrderController::class, 'storeKhqr']);
    Route::post('food-orders/{food_order}/stripe/payment-intent', [StripePaymentController::class, 'storeFoodIntent'])->middleware('throttle:20,1');

    // Menu item reviews
    Route::get('/menu-item-reviews/mine', [MenuItemReviewController::class, 'allMine']);
    Route::get('/menu-items/{menu_item}/reviews/mine', [MenuItemReviewController::class, 'mine']);
    Route::get('/menu-items/{menu_item}/review-eligibility', [MenuItemReviewController::class, 'eligibility']);
    Route::post('/menu-items/{menu_item}/reviews', [MenuItemReviewController::class, 'store'])
        ->middleware('throttle:10,1');
    Route::patch('/menu-item-reviews/{menu_item_review}', [MenuItemReviewController::class, 'updateCustomer']);
    Route::delete('/menu-item-reviews/{menu_item_review}', [MenuItemReviewController::class, 'destroyCustomer']);

    // Reviews
    Route::get('/reviews/mine', [ReviewController::class, 'mine']);
    Route::post('/reviews', [ReviewController::class, 'store'])
        ->middleware('throttle:10,1');
    Route::patch('/reviews/{review}', [ReviewController::class, 'updateCustomer']);
    Route::delete('/reviews/{review}', [ReviewController::class, 'destroy']);
});
