<?php

namespace App\Jobs;

use App\Mail\StaffBookingAlertMail;
use App\Models\Booking;
use App\Models\User;
use App\Services\DomainTaskGate;
use App\Services\NotificationService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Mail;

class NotifyStaffNewBookingJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function __construct(public readonly int $bookingId) {}

    public function handle(DomainTaskGate $gate, NotificationService $notifications): void
    {
        if (! $gate->claim("staff_new_booking:{$this->bookingId}")) {
            return;
        }

        $booking = Booking::with(['user', 'resort'])->find($this->bookingId);
        if (! $booking) {
            return;
        }

        $inbox = (string) config('services.resort.staff_inbox');
        if ($inbox === '') {
            return;
        }

        $staffUser = User::query()->where('email', $inbox)->first();
        if ($staffUser) {
            $userPrefs = is_array($staffUser->preferences) ? ($staffUser->preferences['notifications'] ?? []) : [];
            if (isset($userPrefs['email']) && ! $userPrefs['email']) {
                return;
            }
            if (isset($userPrefs['categories']['bookings']) && ! $userPrefs['categories']['bookings']) {
                return;
            }
        } elseif (! $notifications->staffInboxAcceptsEmail($inbox, 'bookings')) {
            return;
        }

        Mail::to($inbox)->send(new StaffBookingAlertMail($booking, 'created'));
    }
}
