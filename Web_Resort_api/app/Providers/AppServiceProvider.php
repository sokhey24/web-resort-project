<?php

namespace App\Providers;

use App\Models\Booking;
use App\Models\FoodOrder;
use App\Models\Payment;
use App\Models\MenuItemReview;
use App\Models\Review;
use App\Policies\BookingPolicy;
use App\Policies\MenuItemReviewPolicy;
use App\Policies\FoodOrderPolicy;
use App\Policies\PaymentPolicy;
use App\Policies\ReviewPolicy;
use App\Events\ActivityBookingCreated;
use App\Events\BookingCreated;
use App\Events\BookingPaid;
use App\Events\ContactInquiryCreated;
use App\Events\TableReservationRequested;
use App\Listeners\AwardLoyaltyOnBookingPaid;
use App\Listeners\ConfirmBookingWhenFullyPaid;
use App\Listeners\DispatchBookingCreatedSideEffects;
use App\Listeners\DispatchBookingPaidSideEffects;
use App\Listeners\DispatchTableReservationSideEffects;
use App\Listeners\PersistDomainNotifications;
use Illuminate\Foundation\Events\DiagnosingHealth;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    protected $policies = [
        Booking::class => BookingPolicy::class,
        Payment::class => PaymentPolicy::class,
        FoodOrder::class => FoodOrderPolicy::class,
        Review::class => ReviewPolicy::class,
        MenuItemReview::class => MenuItemReviewPolicy::class,
    ];

    public function register(): void {}

    public function boot(): void
    {
        Request::enableHttpMethodParameterOverride();

        $this->syncLocalUrlFromRequest();

        foreach ($this->policies as $model => $policy) {
            Gate::policy($model, $policy);
        }

        Event::listen(BookingCreated::class, DispatchBookingCreatedSideEffects::class);
        Event::listen(BookingCreated::class, [PersistDomainNotifications::class, 'onBookingCreated']);
        Event::listen(BookingPaid::class, DispatchBookingPaidSideEffects::class);
        Event::listen(BookingPaid::class, ConfirmBookingWhenFullyPaid::class);
        Event::listen(BookingPaid::class, AwardLoyaltyOnBookingPaid::class);
        Event::listen(BookingPaid::class, [PersistDomainNotifications::class, 'onBookingPaid']);
        Event::listen(\App\Events\BookingReconciliationRequiredEvent::class, [PersistDomainNotifications::class, 'onBookingReconciliationRequired']);
        Event::listen(\App\Events\BookingStatusChanged::class, [PersistDomainNotifications::class, 'onBookingStatusChanged']);
        Event::listen(ContactInquiryCreated::class, [PersistDomainNotifications::class, 'onContactInquiryCreated']);
        Event::listen(ActivityBookingCreated::class, [PersistDomainNotifications::class, 'onActivityBookingCreated']);
        Event::listen(TableReservationRequested::class, DispatchTableReservationSideEffects::class);
        Event::listen(BookingPaid::class, [\App\Listeners\SendTelegramAlerts::class, 'onBookingPaid']);
        Event::listen(\App\Events\BookingStatusChanged::class, [\App\Listeners\SendTelegramAlerts::class, 'onBookingStatusChanged']);
        Event::listen(\App\Events\BookingReconciliationRequiredEvent::class, [\App\Listeners\SendTelegramAlerts::class, 'onReconciliationRequired']);

        Event::listen(DiagnosingHealth::class, function (): void {
            try {
                DB::connection()->select('select 1');
            } catch (\Throwable) {
                throw new \RuntimeException('Database connection check failed.');
            }
        });
    }

    /**
     * Local HTTP: derive APP_URL and public disk URLs from the incoming Host so LAN
     * clients get reachable /storage links without changing .env on every network.
     */
    private function syncLocalUrlFromRequest(): void
    {
        if (! $this->app->environment('local') || $this->app->runningInConsole()) {
            return;
        }

        $request = $this->app->make('request');
        if (! $request instanceof Request) {
            return;
        }

        $root = rtrim($request->getSchemeAndHttpHost(), '/');
        if ($root === '') {
            return;
        }

        URL::forceRootUrl($root);
        config([
            'app.url' => $root,
            'filesystems.disks.public.url' => $root.'/storage',
        ]);
    }
}
