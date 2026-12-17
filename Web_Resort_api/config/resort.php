<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Resort business timezone
    |--------------------------------------------------------------------------
    |
    | Stay dates (check-in "today", daily arrival/departure lists) are business
    | calendar days in Indochina Time, independent of the server's APP_TIMEZONE
    | (UTC). Use this instead of today()/now() when deciding which calendar day
    | it currently is at the resort.
    |
    */
    'timezone' => env('RESORT_TIMEZONE', 'Asia/Phnom_Penh'),

];
