<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Require verified order for first dish review
    |--------------------------------------------------------------------------
    |
    | When false (default), a user may submit one unverified review per dish
    | without a paid order; repeat reviews require an unreviewed paid order.
    |
    | When true, every review—including the first—requires an unreviewed paid
    | order that includes the menu item.
    |
    */
    'require_verified_order_for_first_review' => env(
        'RESTAURANT_REQUIRE_VERIFIED_ORDER_FOR_FIRST_REVIEW',
        false
    ),

];