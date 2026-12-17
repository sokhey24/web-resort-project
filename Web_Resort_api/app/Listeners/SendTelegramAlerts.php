<?php

namespace App\Listeners;

use App\Events\BookingPaid;
use App\Events\BookingReconciliationRequiredEvent;
use App\Events\BookingStatusChanged;
use App\Models\Booking;
use App\Models\Payment;
use App\Services\DomainTaskGate;
use App\Services\TelegramAlertService;
use Illuminate\Support\Facades\Log;

/**
 * Domain events → Telegram. These run inline with the event, so every handler is
 * fail-safe: a problem here is logged and never reaches checkout or payment settlement.
 */
class SendTelegramAlerts
{
    public function __construct(
        protected TelegramAlertService $telegram,
        protected DomainTaskGate $gate,
    ) {}

    public function onBookingPaid(BookingPaid $event): void
    {
        $this->safely('booking_paid', function () use ($event) {
            if (! $this->telegram->enabled() || ! $this->gate->claim("telegram:booking_paid:{$event->paymentId}")) {
                return;
            }

            $booking = Booking::find($event->bookingId);
            $payment = Payment::find($event->paymentId);
            if ($booking && $payment) {
                $this->telegram->bookingPaid($booking, $payment);
            }
        });
    }

    /**
     * Payment-driven confirmations are already covered by the payment alert; this catches
     * the rest (staff confirmation, pay-at-hotel, zero-total stays).
     */
    public function onBookingStatusChanged(BookingStatusChanged $event): void
    {
        if ($event->to === 'cancelled') {
            $this->onBookingCancelled($event);

            return;
        }

        $this->safely('booking_confirmed', function () use ($event) {
            if ($event->to !== 'confirmed' || $event->from === 'confirmed' || ! $this->telegram->enabled()) {
                return;
            }

            $booking = Booking::find($event->bookingId);
            if (! $booking || $booking->payments()->where('status', 'paid')->exists()) {
                return;
            }

            if ($this->gate->claim("telegram:booking_confirmed:{$booking->id}")) {
                $this->telegram->bookingConfirmed($booking);
            }
        });
    }

    /**
     * Unpaid pending bookings are cancelled constantly by checkout-hold expiry and abandoned
     * checkouts; only cancellations of a real stay or of captured money are worth a ping.
     */
    protected function onBookingCancelled(BookingStatusChanged $event): void
    {
        $this->safely('booking_cancelled', function () use ($event) {
            if ($event->from === 'cancelled' || ! $this->telegram->enabled()) {
                return;
            }

            $booking = Booking::find($event->bookingId);
            if (! $booking) {
                return;
            }

            $moneyTaken = $booking->payments()->whereIn('status', ['paid', 'refunded'])->exists();
            if ($event->from === 'pending' && ! $moneyTaken) {
                return;
            }

            if ($this->gate->claim("telegram:booking_cancelled:{$booking->id}")) {
                $this->telegram->bookingCancelled($booking);
            }
        });
    }

    public function onReconciliationRequired(BookingReconciliationRequiredEvent $event): void
    {
        $this->safely('reconciliation', function () use ($event) {
            if (! $this->telegram->enabled()) {
                return;
            }

            $booking = Booking::find($event->bookingId);
            if (! $booking) {
                return;
            }

            $payment = $event->paymentId ? Payment::find($event->paymentId) : null;
            $this->telegram->reconciliationRequired($booking, $payment, $event->reason);
        });
    }

    protected function safely(string $alert, callable $fn): void
    {
        try {
            $fn();
        } catch (\Throwable $e) {
            Log::warning('Telegram alert listener failed', [
                'alert' => $alert,
                'exception' => $e::class,
                'error' => $e->getMessage(),
            ]);
        }
    }
}
