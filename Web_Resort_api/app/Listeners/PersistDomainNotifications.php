<?php

namespace App\Listeners;

use App\Events\ActivityBookingCreated;
use App\Events\BookingCreated;
use App\Events\BookingPaid;
use App\Events\ContactInquiryCreated;
use App\Services\NotificationService;

class PersistDomainNotifications
{
    public function __construct(protected NotificationService $notifications) {}

    public function onBookingCreated(BookingCreated $event): void
    {
        $this->notifications->onBookingCreated($event->bookingId);
    }

    public function onBookingPaid(BookingPaid $event): void
    {
        $this->notifications->onBookingPaid($event->bookingId, $event->paymentId);
    }

    public function onBookingReconciliationRequired(\App\Events\BookingReconciliationRequiredEvent $event): void
    {
        $this->notifications->onBookingReconciliationRequired($event->bookingId, $event->paymentId, $event->reason);
    }

    public function onBookingStatusChanged(\App\Events\BookingStatusChanged $event): void
    {
        if ($event->to === 'confirmed' && $event->from !== 'confirmed') {
            $this->notifications->onBookingConfirmed($event->bookingId);
        }

        if ($event->to === 'cancelled' && $event->from !== 'cancelled') {
            $this->notifications->onBookingCancelled($event->bookingId);
        }
    }

    public function onContactInquiryCreated(ContactInquiryCreated $event): void
    {
        $this->notifications->onContactInquiryCreated($event->inquiryId);
    }

    public function onActivityBookingCreated(ActivityBookingCreated $event): void
    {
        $this->notifications->onActivityBookingCreated($event->activityBookingId);
    }
}
