<?php

/*
 * The dashboard (Vite) and the guest website are separate origins, so both must
 * be listed here for the browser to reach the API. Override per environment with
 * a comma-separated CORS_ALLOWED_ORIGINS.
 */
$origins = array_values(array_filter(array_map(
    'trim',
    explode(',', (string) env('CORS_ALLOWED_ORIGINS', ''))
)));

$isProduction = env('APP_ENV', 'production') === 'production';

return [
    'paths'                    => ['api/*', 'sanctum/csrf-cookie'],
    'allowed_methods'          => ['*'],
    'allowed_origins'          => $origins ?: ($isProduction ? [] : [
        // XAMPP / Apache (Resort Website under http://localhost/...)
        'http://localhost',
        'http://127.0.0.1',
        // file:// pages send Origin: null (local HTML only — prefer http:// above)
        'null',
        // Dashboard (Vite dev server)
        'http://localhost:5173',
        'http://localhost:5174',
        'http://localhost:3000',
        'http://localhost:3001',
        // Guest website (static host / Live Server)
        'http://localhost:5500',
        'http://127.0.0.1:5500',
        'http://localhost:8080',
        'http://127.0.0.1:8080',
    ]),
    'allowed_origins_patterns' => $isProduction ? [] : [
        '#^https://[\w-]+\.vercel\.app$#',
        '#^https://([\w-]+\.)?solarawellnessresort\.com$#',
        // Loopback + RFC1918 LAN (guest :3000, dashboard :5173, mobile on Wi‑Fi)
        '#^http://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$#',
        '#^https://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$#',
        '#^http://172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}(:\d+)?$#',
        '#^https://172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}(:\d+)?$#',
    ],
    'allowed_headers'          => ['*'],
    'exposed_headers'          => ['Content-Type', 'X-Accel-Buffering'],
    'max_age'                  => 0,
    'supports_credentials'     => true,
];