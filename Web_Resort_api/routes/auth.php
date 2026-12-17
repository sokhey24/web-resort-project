<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\Auth\AuthController;
use App\Http\Controllers\Api\Auth\PasswordController;
use App\Http\Controllers\Api\Auth\ForgotPasswordController;
use App\Http\Controllers\Api\Profile\ProfileController;
use App\Http\Controllers\SocialAuthController;

// Public routes
Route::prefix('auth')->group(function () {
    Route::get('/social-providers', fn () => response()->json(SocialAuthController::providersStatus()));

    Route::post('/register', [AuthController::class, 'store'])->middleware('throttle:5,1');
    Route::post('/verify-registration-otp', [AuthController::class, 'verifyRegistrationOtp'])->middleware('throttle:10,1');
    Route::post('/resend-registration-otp', [AuthController::class, 'resendRegistrationOtp'])->middleware('throttle:5,1');
    Route::post('/login',    [AuthController::class, 'login'])->middleware('throttle:10,1');
    Route::post('/login/verify-otp', [AuthController::class, 'verifyLoginOtp'])->middleware('throttle:10,1');
    Route::post('/login/resend-otp', [AuthController::class, 'resendLoginOtp'])->middleware('throttle:5,1');
    Route::post('/two-factor/challenge', [AuthController::class, 'twoFactorChallenge'])->middleware('throttle:5,1');

    Route::post('/forgot-password/send-otp',   [ForgotPasswordController::class, 'sendOtp'])->middleware('throttle:5,1');
    Route::post('/forgot-password/verify-otp', [ForgotPasswordController::class, 'verifyOtp'])->middleware('throttle:10,1');
    Route::post('/forgot-password/resend-otp', [ForgotPasswordController::class, 'resendOtp'])->middleware('throttle:5,1');
    Route::post('/forgot-password/reset',      [ForgotPasswordController::class, 'resetPassword'])->middleware('throttle:5,1');
});

// Protected routes
Route::middleware(['auth:sanctum', 'token.version'])->prefix('auth')->group(function () {
    Route::post('/logout',          [AuthController::class, 'logout']);
    Route::get('/me',               [AuthController::class, 'me']);
    Route::post('/profile',         [AuthController::class, 'update']);
    Route::post('/change-password', [PasswordController::class, 'change']);
});

// ── Notification preferences (any authenticated user) ────────────────────────
Route::middleware(['auth:sanctum', 'token.version'])->prefix('user')->group(function () {
    Route::get('/notification-preferences', [\App\Http\Controllers\Api\Notification\UserNotificationController::class, 'showPreferences'])
        ->name('user.notification_preferences.show');
    Route::put('/notification-preferences', [\App\Http\Controllers\Api\Notification\UserNotificationController::class, 'updatePreferences'])
        ->name('user.notification_preferences.update');
});

// ── Profile Management Routes (Enhanced) ──────────────────────────────────────
Route::middleware(['auth:sanctum', 'token.version'])->prefix('profile')->group(function () {
    // Profile Information
    Route::get('/',              [ProfileController::class, 'show']);
    Route::put('/',              [ProfileController::class, 'update']);
    Route::post('/update',       [ProfileController::class, 'update']); // For FormData support
    
    // Avatar Management
    Route::post('/avatar',       [ProfileController::class, 'uploadAvatar']);
    Route::delete('/avatar',     [ProfileController::class, 'deleteAvatar']);
    
    // Security
    Route::post('/change-password', [ProfileController::class, 'changePassword'])->middleware('throttle:5,1');
    Route::get('/two-factor',            [ProfileController::class, 'twoFactorStatus']);
    Route::post('/two-factor/setup',     [ProfileController::class, 'twoFactorSetup'])->middleware('throttle:5,1');
    Route::post('/two-factor/confirm',   [ProfileController::class, 'twoFactorConfirm'])->middleware('throttle:5,1');
    Route::post('/two-factor/disable',   [ProfileController::class, 'twoFactorDisable'])->middleware('throttle:5,1');
    
    // Session Management
    Route::get('/sessions',                      [ProfileController::class, 'sessions']);
    Route::delete('/sessions/{tokenId}',         [ProfileController::class, 'revokeSession']);
    Route::post('/sessions/revoke-all-others',   [ProfileController::class, 'revokeAllOtherSessions']);
    
    // Activity & History
    Route::get('/activity',      [ProfileController::class, 'activityHistory']);
    Route::get('/statistics',    [ProfileController::class, 'statistics']);
    
    // Preferences
    Route::get('/preferences',   [ProfileController::class, 'getPreferences']);
    Route::put('/preferences',   [ProfileController::class, 'updatePreferences']);
});
