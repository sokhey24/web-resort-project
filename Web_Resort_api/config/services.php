<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'google' => [
        'client_id'     => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
        'redirect'      => env('GOOGLE_REDIRECT'),
    ],

    'facebook' => [
        'client_id'     => env('FACEBOOK_CLIENT_ID'),
        'client_secret' => env('FACEBOOK_CLIENT_SECRET'),
        'redirect'      => env('FACEBOOK_REDIRECT', env('APP_URL') . '/auth/facebook/callback'),
    ],

    'resort' => [
        'staff_inbox' => env('RESORT_STAFF_INBOX', env('MAIL_FROM_ADDRESS', '')),
    ],

    'stripe' => [
        'key' => env('STRIPE_KEY', env('STRIPE_PUBLISHABLE_KEY')),
        'secret' => env('STRIPE_SECRET', env('STRIPE_SECRET_KEY')),
        'webhook_secret' => env('STRIPE_WEBHOOK_SECRET'),
        'currency' => strtoupper((string) env('STRIPE_CURRENCY', 'USD')),
    ],

    'gemini' => [
        'api_key' => env('GEMINI_API_KEY'),
        'model' => env('GEMINI_MODEL', 'gemini-flash-latest'),
        'fallback_model' => env('GEMINI_FALLBACK_MODEL', 'gemini-3.1-flash-lite'),
    ],

    'bakong' => [
        'token' => env('BAKONG_TOKEN'),
        'account_id' => env('BAKONG_ACCOUNT_ID', 'sokhey_van@bkrt'),
        'merchant_name' => env('BAKONG_MERCHANT_NAME', 'Solara Resort'),
        'merchant_city' => env('BAKONG_MERCHANT_CITY', 'Phnom Penh'),
        'currency' => env('BAKONG_CURRENCY', 'USD'),
        'use_sandbox' => (bool) env('BAKONG_USE_SANDBOX', false),
        'qr_ttl_seconds' => (int) env('BAKONG_QR_TTL_SECONDS', 300),
        // Keep polling Bakong after the QR TTL so late settlements are not marked expired too soon.
        'verify_grace_seconds' => (int) env('BAKONG_VERIFY_GRACE_SECONDS', 180),
    ],

    /*
    | ABA Card PayWay (hosted card checkout). Register callback URL in PayWay dashboard:
    | POST {APP_URL}/api/cardpayway/callback
    */
    'payway' => [
        'merchant_id' => env('PAYWAY_MERCHANT_ID'),
        'api_key' => env('PAYWAY_API_KEY'),
        'api_url' => env('PAYWAY_API_URL', 'https://checkout.payway.com.kh/api/payment-gateway/v1/payments/purchase'),
        'currency' => strtoupper((string) env('PAYWAY_CURRENCY', 'USD')),
        'use_sandbox' => (bool) env('PAYWAY_USE_SANDBOX', true),
        'callback_url' => env('PAYWAY_CALLBACK_URL'),
        'return_url' => env('PAYWAY_RETURN_URL'),
    ],

    /*
    | Telegram operations alerts (bookings paid/confirmed, reconciliation, guest food orders).
    | Alerts are queued and best-effort: a Telegram outage never affects guest checkout.
    | `php artisan telegram:test` verifies the token and chat id.
    */
    'telegram' => [
        'enabled' => (bool) env('TELEGRAM_ALERTS_ENABLED', false),
        'bot_token' => env('TELEGRAM_BOT_TOKEN'),
        'chat_id' => env('TELEGRAM_CHAT_ID'),
        'timeout' => (int) env('TELEGRAM_TIMEOUT', 5),
        'queue' => env('TELEGRAM_QUEUE', 'default'),
        'api_base' => env('TELEGRAM_API_BASE', 'https://api.telegram.org'),
    ],

];
