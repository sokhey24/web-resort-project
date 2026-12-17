<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Checkout hold (website Step 3 → payment)
    |--------------------------------------------------------------------------
    |
    | Pending website KHQR checkout holds block overlapping rooms only while
    | hold_expires_at is in the future. Confirmed/checked-in always block.
    |
    | Default production hold: 900 seconds (15 minutes). A hold that is never paid
    | simply stops blocking inventory at hold_expires_at, and the scheduled
    | bookings:expire-checkout-holds command cancels the stale row. Use
    | BOOKING_CHECKOUT_HOLD_SECONDS=30 for demos.
    |
    */
    'checkout_hold_seconds' => (int) env('BOOKING_CHECKOUT_HOLD_SECONDS', 900),

    /** Extra seconds after QR/hold expiry to accept late Bakong settlement before failing verify. */
    'grace_period_seconds' => (int) env('BOOKING_HOLD_GRACE_PERIOD_SECONDS', 30),

    'reschedule' => [
        'enabled' => (bool) env('BOOKING_RESCHEDULE_ENABLED', true),
        'eligible_statuses' => ['pending', 'confirmed'],
        'min_days_before_check_in' => (int) env('BOOKING_RESCHEDULE_MIN_DAYS_BEFORE', 0),
    ],

];
