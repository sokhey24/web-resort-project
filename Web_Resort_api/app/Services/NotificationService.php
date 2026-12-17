<?php

namespace App\Services;

use App\Models\ActivityBooking;
use App\Models\Booking;
use App\Models\ContactInquiry;
use App\Models\Payment;
use App\Models\User;
use App\Notifications\ActivityBookingStaffNotification;
use App\Notifications\BookingCancelledStaffNotification;
use App\Notifications\BookingCreatedGuestNotification;
use App\Notifications\BookingCreatedStaffNotification;
use App\Notifications\BookingPaidGuestNotification;
use App\Notifications\BookingPaidStaffNotification;
use App\Notifications\BookingReconciliationRequiredStaffNotification;
use App\Notifications\ContactInquiryStaffNotification;
use App\Notifications\FoodOrderStaffNotification;
use App\Models\FoodOrder;
use App\Notifications\RmsDatabaseNotification;
use App\Support\MediaDisk;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Schema;

class NotificationService
{
    /** Maps a notification preferenceCategory() to its notification-preferences group. */
    public const CATEGORY_GROUPS = [
        'booking' => 'bookings',
        'payment' => 'bookings',
        'restaurant' => 'dining',
        'food_order' => 'dining',
        'dining' => 'dining',
        'activity' => 'activities',
        'inquiry' => 'inquiries',
        'contact' => 'inquiries',
        'system' => 'system',
    ];

    public function __construct(
        protected DomainTaskGate $dedupe,
        protected BookingService $bookings,
        protected GuestInquiryScopeService $inquiryScope,
    ) {}

    public function notifyUser(User $user, RmsDatabaseNotification $notification, string $dedupeKey): void
    {
        if (! $this->userAcceptsCategory($user, $notification->preferenceCategory())) {
            return;
        }

        if (! $this->dedupe->claim("in_app:{$dedupeKey}:user:{$user->id}")) {
            return;
        }

        $user->notify($notification);
    }

    /**
     * @param  string[]  $permissions  Any one permission grants eligibility.
     */
    public function notifyRole(array $permissions, RmsDatabaseNotification $notification, string $dedupeKey, ?callable $filter = null): void
    {
        foreach ($this->usersWithAnyPermission($permissions) as $user) {
            if ($filter && ! $filter($user)) {
                continue;
            }
            $this->notifyUser($user, $notification, "{$dedupeKey}:role");
        }
    }

    /**
     * Inbox query for a user: excludes dismissed rows and applies branch scoping.
     *
     * - Global users (super admin / multi-branch privileges) see everything and may narrow
     *   with an optional branch filter.
     * - Branch staff only see notifications for their assigned branches plus branch-agnostic ones.
     * - Guest accounts only ever see their own notifications (no branch scoping).
     */
    protected function inboxQuery(User $user, ?int $branchFilter = null): MorphMany
    {
        $query = $user->notifications();

        if ($this->dismissalSupported()) {
            $query->whereNull('dismissed_at');
        }

        if ($user->isGuestAccount()) {
            return $query;
        }

        $branchAccess = app(BranchAccessService::class);

        if ($branchAccess->bypassesBranchScope($user)) {
            if ($branchFilter) {
                $query->where('data->branch_id', $branchFilter);
            }

            return $query;
        }

        $assigned = $branchAccess->assignedBranchIds($user);
        $query->where(function ($q) use ($assigned) {
            $q->whereNull('data->branch_id')
                ->orWhereIn('data->branch_id', $assigned);
        });

        if ($branchFilter && in_array($branchFilter, $assigned, true)) {
            $query->where('data->branch_id', $branchFilter);
        } elseif ($branchFilter) {
            $query->whereRaw('1 = 0');
        }

        return $query;
    }

    public function paginateForUser(User $user, array $filters = []): LengthAwarePaginator
    {
        $perPage = min(50, max(1, (int) ($filters['per_page'] ?? 20)));
        $query = $this->inboxQuery($user, $this->branchFilter($filters))->latest();

        if (! empty($filters['unread_only']) || ($filters['unread'] ?? null) === '1') {
            $query->whereNull('read_at');
        }

        $this->applyCategoryFilter($query, $filters['category'] ?? null);

        return $query->paginate($perPage);
    }

    public function unreadCountForUser(User $user, array $filters = []): int
    {
        return (int) $this->inboxQuery($user, $this->branchFilter($filters))->whereNull('read_at')->count();
    }

    public function markAsRead(User $user, string $notificationId): DatabaseNotification
    {
        $notification = $this->inboxQuery($user)->whereKey($notificationId)->firstOrFail();
        if ($notification->read_at === null) {
            $notification->markAsRead();
        }

        return $notification->fresh();
    }

    public function markAllAsRead(User $user, array $filters = []): int
    {
        return (int) $this->inboxQuery($user, $this->branchFilter($filters))
            ->whereNull('read_at')
            ->update(['read_at' => now()]);
    }

    /**
     * Dismiss every notification currently visible in the user's inbox.
     * Rows are soft-dismissed (dismissed_at) when the column exists, otherwise deleted.
     */
    public function clearAll(User $user, array $filters = []): int
    {
        $query = $this->inboxQuery($user, $this->branchFilter($filters));

        if ($this->dismissalSupported()) {
            return (int) $query->update(['dismissed_at' => now()]);
        }

        return (int) $query->delete();
    }

    /**
     * @return array{email: bool, in_app: bool, sound: bool, categories: array{bookings: bool, dining: bool, activities: bool, inquiries: bool, system: bool}}
     */
    public function defaultNotificationPreferences(): array
    {
        return [
            'email' => true,
            'in_app' => true,
            'sound' => true,
            'categories' => [
                'bookings' => true,
                'dining' => true,
                'activities' => true,
                'inquiries' => true,
                'system' => true,
            ],
        ];
    }

    /**
     * Whether a user wants emails for a preference group (bookings|dining|activities|inquiries|system).
     * Defaults to true when no preference is stored.
     */
    public function userWantsEmail(User $user, string $group = 'system'): bool
    {
        $prefs = $this->getNotificationPreferences($user);

        if (! ($prefs['email'] ?? true)) {
            return false;
        }

        return (bool) ($prefs['categories'][$group] ?? true);
    }

    /**
     * Staff alert emails go to a shared inbox address. When that address belongs to a staff
     * account, honour that account's email opt-out; unknown addresses are always allowed.
     */
    public function staffInboxAcceptsEmail(string $inboxEmail, string $group): bool
    {
        $user = User::query()->where('email', $inboxEmail)->first();

        if ($user && method_exists($user, 'wantsEmailNotification') && ! $user->wantsEmailNotification($group)) {
            return false;
        }

        return true;
    }

    public function getNotificationPreferences(User $user): array
    {
        $prefs = is_array($user->preferences) ? $user->preferences : [];
        $stored = $prefs['notifications'] ?? [];

        return array_replace_recursive(
            $this->defaultNotificationPreferences(),
            is_array($stored) ? $stored : []
        );
    }

    /**
     * Merge a validated payload into users.preferences.notifications and persist it.
     */
    public function updateNotificationPreferences(User $user, array $incoming): array
    {
        $prefs = is_array($user->preferences) ? $user->preferences : [];
        $merged = array_replace_recursive($this->getNotificationPreferences($user), $incoming);
        $prefs['notifications'] = $merged;

        $user->forceFill(['preferences' => $prefs])->save();

        return $merged;
    }

    protected function branchFilter(array $filters): ?int
    {
        $raw = $filters['branch_id'] ?? null;
        if ($raw === null || $raw === '' || $raw === 'all') {
            return null;
        }

        $id = (int) $raw;

        return $id > 0 ? $id : null;
    }

  /**
   * @param  \Illuminate\Database\Eloquent\Builder|\Illuminate\Database\Eloquent\Relations\MorphMany  $query
   */
    protected function applyCategoryFilter($query, mixed $category): void
    {
        if (! is_string($category) || $category === '' || $category === 'all') {
            return;
        }

        $query->where(function ($q) use ($category) {
            switch ($category) {
                case 'bookings':
                    $q->where('data->category', 'bookings')
                        ->orWhere('data->category', 'booking')
                        ->orWhere('data->category', 'payment')
                        ->orWhere('data->type', 'booking');
                    break;
                case 'dining':
                    $q->where('data->category', 'dining')
                        ->orWhere('data->type', 'food_order')
                        ->orWhere('data->category', 'restaurant')
                        ->orWhere('data->type', 'restaurant');
                    break;
                case 'activities':
                    $q->where('data->category', 'activities')
                        ->orWhere('data->category', 'activity')
                        ->orWhere('data->type', 'activity');
                    break;
                case 'inquiries':
                    $q->where('data->category', 'inquiries')
                        ->orWhere('data->category', 'inquiry')
                        ->orWhere('data->category', 'contact');
                    break;
                case 'system':
                    $q->where('data->category', 'system')
                        ->orWhere('data->type', 'system');
                    break;
                default:
                    $q->where('data->category', $category);
            }
        });
    }

    protected function dismissalSupported(): bool
    {
        static $supported = null;

        return $supported ??= Schema::hasColumn('notifications', 'dismissed_at');
    }

    public function onBookingCreated(int $bookingId): void
    {
        $booking = Booking::with(['user', 'resort', 'rooms'])->find($bookingId);
        if (! $booking) {
            return;
        }

        $guest = $booking->user;
        if ($guest) {
            $this->notifyUser(
                $guest,
                new BookingCreatedGuestNotification($booking),
                "booking_created_guest:{$booking->id}"
            );
        }

        if ($this->shouldNotifyStaffForBookingOnCreate($booking)) {
            $this->notifyBookingStaff($booking, 'confirmed', "booking_confirmed:{$booking->id}");
        }
    }

    public function onBookingConfirmed(int $bookingId): void
    {
        $booking = Booking::with(['user', 'resort'])->find($bookingId);
        if (! $booking || $this->isUnpaidPendingCheckout($booking)) {
            return;
        }

        $this->notifyBookingStaff($booking, 'confirmed', "booking_confirmed:{$booking->id}");
    }

    protected function notifyBookingStaff(Booking $booking, string $action, string $dedupeKey): void
    {
        $this->notifyRole(
            ['resort.bookings.view', 'admin.resorts.view'],
            new BookingCreatedStaffNotification($booking, $this->bookingPayload($booking, $action)),
            $dedupeKey,
            fn (User $user) => $this->staffReceivesBookingNotification($user, $booking)
        );
    }

    protected function isUnpaidPendingCheckout(Booking $booking): bool
    {
        return $booking->status === 'pending' && (float) $booking->balance_due > 0.009;
    }

    protected function shouldNotifyStaffForBookingOnCreate(Booking $booking): bool
    {
        if ($this->isUnpaidPendingCheckout($booking)) {
            return false;
        }

        return in_array($booking->status, ['confirmed', 'checked_in'], true)
            || ((float) $booking->balance_due <= 0.009 && $booking->status === 'pending');
    }

    public function onBookingPaid(int $bookingId, int $paymentId): void
    {
        $booking = Booking::with(['user'])->find($bookingId);
        $payment = Payment::find($paymentId);
        if (! $booking || ! $payment) {
            return;
        }

        $staffNotification = new BookingPaidStaffNotification($booking, $payment, $this->bookingPayload($booking, 'paid'));
        $this->notifyRole(
            ['resort.bookings.view', 'resort.payments.view', 'payments.view', 'admin.resorts.view'],
            $staffNotification,
            "booking_paid:{$payment->id}",
            fn (User $user) => $this->staffReceivesBookingNotification($user, $booking)
        );

        $guest = $booking->user;
        if ($guest) {
            $this->notifyUser(
                $guest,
                new BookingPaidGuestNotification($booking, $payment),
                "booking_paid_guest:{$payment->id}"
            );
        }
    }

    public function onBookingReconciliationRequired(int $bookingId, ?int $paymentId, string $reason): void
    {
        $booking = Booking::with(['user', 'resort'])->find($bookingId);
        if (! $booking) {
            return;
        }

        $payment = $paymentId ? Payment::find($paymentId) : null;

        $this->notifyRole(
            ['resort.payments.view', 'payments.view', 'admin.resorts.view'],
            new BookingReconciliationRequiredStaffNotification(
                $booking,
                $payment,
                $reason,
                $this->bookingPayload($booking, 'reconciliation_required')
            ),
            'booking_reconciliation:'.($payment?->id ?? "b{$booking->id}"),
            fn (User $user) => $this->staffReceivesBookingNotification($user, $booking)
        );
    }

    public function onBookingCancelled(int $bookingId): void
    {
        $booking = Booking::with(['user', 'resort'])->find($bookingId);
        if (! $booking) {
            return;
        }

        $this->notifyRole(
            ['resort.bookings.view', 'admin.resorts.view'],
            new BookingCancelledStaffNotification($booking, $this->bookingPayload($booking, 'cancelled')),
            "booking_cancelled:{$booking->id}",
            fn (User $user) => $this->staffReceivesBookingNotification($user, $booking)
        );
    }

    public function onContactInquiryCreated(int $inquiryId): void
    {
        $inquiry = ContactInquiry::find($inquiryId);
        if (! $inquiry) {
            return;
        }

        $notification = new ContactInquiryStaffNotification($inquiry);
        $this->notifyRole(
            ['resort.guests.view', 'admin.resorts.view'],
            $notification,
            "contact_inquiry:{$inquiry->id}",
            function (User $user) use ($inquiry) {
                $allowed = $this->inquiryScope->allowedResortNames($user);
                if ($allowed === null) {
                    return true;
                }
                if ($allowed === []) {
                    return false;
                }

                return in_array((string) $inquiry->resort_name, $allowed, true);
            }
        );
    }

    public function onFoodOrderPlaced(int $orderId): void
    {
        $order = FoodOrder::with(['user', 'restaurantTable', 'branch'])->find($orderId);
        if (! $order) {
            return;
        }

        $payload = $this->foodOrderPayload($order);
        $branchId = $order->branch_id ? (int) $order->branch_id : null;

        $this->notifyRole(
            ['restaurant.orders.view', 'restaurant.dashboard.view', 'admin.restaurant.view', 'admin.restaurand.view', 'resort.guests.view'],
            new FoodOrderStaffNotification($payload),
            "food_order:{$order->id}",
            fn (User $user) => $this->staffReceivesBranchNotification($user, $branchId)
        );
    }

    public function onActivityBookingCreated(int $activityBookingId): void
    {
        $activityBooking = ActivityBooking::find($activityBookingId);
        if (! $activityBooking) {
            return;
        }

        $notification = new ActivityBookingStaffNotification($activityBooking);
        $this->notifyRole(
            ['resort.guests.view', 'admin.resorts.view'],
            $notification,
            "activity_booking:{$activityBooking->id}"
        );
    }

    /**
     * Clean, self-contained booking notification payload (guest profile + branch metadata).
     *
     * @param  string  $action  created|paid|confirmed|cancelled
     * @return array<string, mixed>
     */
    /**
     * @return array<string, mixed>
     */
    public function foodOrderPayload(FoodOrder $order): array
    {
        $order->loadMissing(['user', 'restaurantTable', 'branch' => fn ($q) => $q->withoutGlobalScopes()]);
        $guestUser = $order->user;
        $tableNumber = $order->restaurantTable?->table_number;
        $orderNumber = $order->order_code ?? ('#ORD-'.$order->id);
        $tableLabel = $tableNumber ? "Table {$tableNumber}" : ($order->fulfillment_type === 'room_delivery' ? 'Room Service' : 'Counter');

        $payload = [
            'type' => 'food_order',
            'category' => 'dining',
            'action' => 'order_placed',
            'order_id' => $order->id,
            'order_number' => $orderNumber,
            'branch_id' => $order->branch_id !== null ? (int) $order->branch_id : null,
            'branch_name' => $order->branch?->name ?? 'Resort Dining',
            'guest_id' => $guestUser?->id,
            'guest_name' => $guestUser?->name ?? 'Dine-in Guest',
            'guest_avatar' => $guestUser?->profile_image ? MediaDisk::url($guestUser->profile_image) : null,
            'table_number' => $tableNumber ?? null,
            'amount' => (float) $order->total,
            'currency' => 'USD',
            'title' => 'New Dining Order Received',
            'message' => "Order {$orderNumber} placed for {$tableLabel}",
            'status' => $order->status,
            'created_at' => now()->toISOString(),
        ];

        if ($payload['branch_id'] === null) {
            unset($payload['branch_id']);
        }

        return $payload;
    }

    public function bookingPayload(Booking $booking, string $action): array
    {
        $booking->loadMissing(['user']);
        $booking->loadMissing(['branch' => fn ($q) => $q->withoutGlobalScopes()]);

        $guestUser = $booking->user;
        $guestAvatar = $guestUser?->profile_image ? MediaDisk::url($guestUser->profile_image) : null;
        $guestName = $guestUser?->name
            ?? trim(implode(' ', array_filter([
                $booking->first_name ?? null,
                $booking->last_name ?? null,
            ])))
            ?: 'Guest';
        $branch = $booking->branch;

        $payload = [
            'type' => 'booking',
            'category' => 'bookings',
            'action' => $action,
            'booking_id' => $booking->id,
            'booking_code' => $booking->booking_code ?? $booking->booking_number ?? ('#BK-'.$booking->id),
            'branch_id' => $booking->branch_id !== null ? (int) $booking->branch_id : null,
            'branch_name' => $branch?->name ?? 'Main Resort',
            'guest_id' => $booking->user_id,
            'guest_name' => $guestName,
            'guest_avatar' => $guestAvatar,
            'amount' => (float) $booking->total_amount,
            'currency' => $booking->currency ?? 'USD',
            'status' => $booking->status,
            'created_at' => now()->toISOString(),
        ];

        // Omit (rather than store JSON null) so inbox branch scoping can use a plain NULL path check.
        if ($payload['branch_id'] === null) {
            unset($payload['branch_id']);
        }

        return $payload;
    }

    /**
     * Super admins receive everything. Branch staff/managers only receive notifications for
     * their assigned branch(es), unless they hold multi-branch administrative privileges.
     */
    protected function staffReceivesBookingNotification(User $user, Booking $booking): bool
    {
        if ($user->isGuestAccount()) {
            return false;
        }

        if ($user->isAdmin()) {
            return true;
        }

        $branchAccess = app(BranchAccessService::class);
        if (! $branchAccess->bypassesBranchScope($user)) {
            $assigned = $branchAccess->assignedBranchIds($user);
            if ($booking->branch_id !== null && ! in_array((int) $booking->branch_id, $assigned, true)) {
                return false;
            }
        }

        return $this->staffCanAccessBooking($user, $booking);
    }

    protected function staffReceivesBranchNotification(User $user, ?int $branchId): bool
    {
        if ($user->isGuestAccount()) {
            return false;
        }

        if ($user->isAdmin()) {
            return true;
        }

        $branchAccess = app(BranchAccessService::class);
        if ($branchAccess->bypassesBranchScope($user)) {
            return true;
        }

        if ($branchId === null) {
            return true;
        }

        $assigned = $branchAccess->assignedBranchIds($user);

        return in_array($branchId, $assigned, true);
    }

    protected function staffCanAccessBooking(User $user, Booking $booking): bool
    {
        if ($user->isGuestAccount()) {
            return false;
        }

        try {
            $this->bookings->assertAccessible($booking, $user);

            return true;
        } catch (\Throwable) {
            return false;
        }
    }

    /**
     * @param  string[]  $permissions
     * @return Collection<int, User>
     */
    protected function usersWithAnyPermission(array $permissions): Collection
    {
        return User::query()
            ->whereHas('roles')
            ->get()
            ->filter(function (User $user) use ($permissions) {
                if ($user->isGuestAccount()) {
                    return false;
                }
                foreach ($permissions as $permission) {
                    if ($user->hasPermission($permission)) {
                        return true;
                    }
                }

                return false;
            })
            ->values();
    }

    protected function userAcceptsCategory(User $user, string $category): bool
    {
        $prefs = is_array($user->preferences) ? $user->preferences : [];
        $notifications = $prefs['notifications'] ?? [];

        if (! is_array($notifications)) {
            return true;
        }

        // Master in-app switch (notification-preferences endpoint).
        if (array_key_exists('in_app', $notifications) && ! $notifications['in_app']) {
            return false;
        }

        // Grouped categories (notification-preferences endpoint).
        $group = self::CATEGORY_GROUPS[$category] ?? null;
        $categories = $notifications['categories'] ?? null;
        if ($group && is_array($categories) && array_key_exists($group, $categories) && ! $categories[$group]) {
            return false;
        }

        // Legacy flat per-category flags.
        if (! array_key_exists($category, $notifications)) {
            return true;
        }

        return (bool) $notifications[$category];
    }
}
