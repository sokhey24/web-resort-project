<?php

namespace App\Services;

use App\Exceptions\RoomUnavailableException;
use App\Models\Booking;
use App\Models\BookingStatusLog;
use App\Models\Coupon;
use App\Models\Payment;
use App\Models\Room;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class BookingService
{
    /**
     * Statuses in which a settled payment is a normal event. Anything else (cancelled,
     * expired, completed) means the money has nowhere to go and needs a human.
     */
    public const PAYMENT_ACCEPTING_STATUSES = ['pending', 'confirmed', 'checked_in', 'checked_out'];

    /** A pending KHQR younger than this keeps its booking alive past the checkout hold. */
    public const KHQR_PENDING_GRACE_MINUTES = 15;

    public function __construct(
        protected PricingService $pricing,
        protected CouponService $coupons,
        protected GuestProfileService $guestProfiles,
        protected ResortAccessService $resortAccess,
        protected BranchAccessService $branchAccess,
    ) {}

    public function applyResortScope($query, ?User $user): void
    {
        if (! $user) {
            return;
        }
        if ($user->isGuestAccount()) {
            $query->where('user_id', $user->id);

            return;
        }
        $this->resortAccess->applyResortColumnScope($query, $user, 'resort_id');
        $branchFilter = request()->query('branch_id');
        $this->branchAccess->applyBookingBranchScope(
            $query,
            $user,
            $branchFilter ? (int) $branchFilter : null
        );
    }

    public function assertAccessible(Booking $booking, ?User $user): void
    {
        if (! $user) {
            return;
        }
        if ($user->isGuestAccount()) {
            if ((int) $booking->user_id !== (int) $user->id) {
                abort(403, 'You cannot access this booking.');
            }

            return;
        }
        $this->resortAccess->assertResortAccessible($user, (int) $booking->resort_id);

        if ($this->branchAccess->bypassesBranchScope($user)) {
            return;
        }

        $assigned = $this->branchAccess->assignedBranchIds($user);
        if ($assigned === []) {
            abort(403, 'You cannot access bookings for this branch.');
        }

        if ($booking->branch_id && ! in_array((int) $booking->branch_id, $assigned, true)) {
            abort(403, 'You cannot access bookings for this branch.');
        }

        $booking->loadMissing(['rooms' => fn ($q) => $q->withoutGlobalScope(\App\Scopes\BranchScope::class)]);
        $branchIds = $booking->rooms
            ->pluck('branch_id')
            ->filter()
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->values()
            ->all();

        if ($branchIds === []) {
            return;
        }

        foreach ($branchIds as $branchId) {
            if (! in_array($branchId, $assigned, true)) {
                abort(403, 'You cannot access bookings for this branch.');
            }
        }
    }

    public function datesOverlap($existingIn, $existingOut, Carbon $newIn, Carbon $newOut): bool
    {
        $tz = (string) config('resort.timezone', 'Asia/Phnom_Penh');
        $aStart = Carbon::parse($existingIn)->timezone($tz)->startOfDay();
        $aEnd = Carbon::parse($existingOut)->timezone($tz)->startOfDay();
        $bStart = $newIn->copy()->timezone($tz)->startOfDay();
        $bEnd = $newOut->copy()->timezone($tz)->startOfDay();

        return $aStart->lt($bEnd) && $aEnd->gt($bStart);
    }

    public function busyRoomIds(Carbon $checkIn, Carbon $checkOut, ?int $ignoreBookingId = null): array
    {
        [$outStartUtc, $inNextDayUtc] = Booking::resortStayOverlapBoundsUtc($checkIn, $checkOut);

        $q = Booking::query()
            ->availabilityBlocking()
            ->whereNotNull('check_in')
            ->whereNotNull('check_out')
            ->where('check_in', '<', $outStartUtc)
            ->where('check_out', '>=', $inNextDayUtc);

        if ($ignoreBookingId) {
            $q->where('id', '!=', $ignoreBookingId);
        }

        $busy = [];
        foreach ($q->with('rooms:id')->get() as $booking) {
            foreach ($booking->rooms as $room) {
                $busy[$room->id] = $room->id;
            }
        }

        return array_values($busy);
    }

    public function overlappingRoomIds(array $roomIds, Carbon $checkIn, Carbon $checkOut, ?int $ignoreBookingId = null): array
    {
        if ($roomIds === []) {
            return [];
        }
        $busy = $this->busyRoomIds($checkIn, $checkOut, $ignoreBookingId);

        return array_values(array_intersect($roomIds, $busy));
    }

    /**
     * Server-side occupancy guard (the quote endpoint checks too, but it is optional for the client).
     * Capacity is summed per selected room, so two rooms of the same type count twice.
     *
     * @param  int[]  $roomIds
     */
    public function assertOccupancyFits(array $roomIds, int $adults, int $children = 0): void
    {
        $capacity = (int) Room::query()
            ->whereIn('id', $roomIds)
            ->with('roomType:id,max_occupancy')
            ->get()
            ->sum(fn (Room $room) => (int) ($room->roomType?->max_occupancy ?? 0));

        if ($capacity > 0 && ($adults + $children) > $capacity) {
            throw ValidationException::withMessages([
                'adults' => ["Selected rooms sleep up to {$capacity} guests."],
            ]);
        }
    }

    /**
     * Shared quote + booking rules: one resort, one branch, rooms match declared resort/branch.
     *
     * @param  array<int, int>  $roomIds
     * @return array{resort_id: int, branch_id: int, rooms: \Illuminate\Database\Eloquent\Collection<int, Room>}
     */
    public function resolveBookingRoomSelection(
        array $roomIds,
        ?int $resortId = null,
        ?int $branchId = null,
    ): array {
        $ids = array_values(array_unique(array_map('intval', $roomIds)));
        if ($ids === []) {
            throw ValidationException::withMessages(['room_ids' => ['Select at least one room.']]);
        }

        $rooms = Room::query()->with('roomType')->whereIn('id', $ids)->get();

        if ($rooms->count() !== count($ids)) {
            throw ValidationException::withMessages(['room_ids' => ['One or more rooms were not found.']]);
        }

        if ($rooms->pluck('resort_id')->filter()->unique()->count() > 1) {
            throw ValidationException::withMessages(['room_ids' => ['All rooms must belong to the same resort.']]);
        }

        if ($rooms->pluck('branch_id')->filter()->unique()->count() > 1) {
            throw ValidationException::withMessages(['room_ids' => ['All rooms must belong to the same branch.']]);
        }

        $inventoryResortId = (int) ($rooms->first()->resort_id ?? 0);
        if ($inventoryResortId <= 0) {
            throw ValidationException::withMessages(['room_ids' => ['One or more rooms are missing resort assignment.']]);
        }

        if ($resortId !== null && $resortId > 0 && $resortId !== $inventoryResortId) {
            throw ValidationException::withMessages([
                'resort_id' => ['The selected rooms do not belong to this resort.'],
            ]);
        }

        if ($branchId === null || $branchId <= 0) {
            $derivedBranchIds = $rooms->pluck('branch_id')->filter()->unique()->values();
            if ($derivedBranchIds->count() === 1) {
                $branchId = (int) $derivedBranchIds->first();
            } else {
                throw ValidationException::withMessages([
                    'branch_id' => ['A valid resort branch is required for this reservation.'],
                ]);
            }
        }

        foreach ($rooms as $room) {
            if ($room->branch_id && (int) $room->branch_id !== $branchId) {
                throw ValidationException::withMessages([
                    'room_ids' => ["Room {$room->room_number} is not located at the selected branch."],
                ]);
            }
        }

        return [
            'resort_id' => $inventoryResortId,
            'branch_id' => $branchId,
            'rooms' => $rooms,
        ];
    }

    public function assertRoomsAvailable(array $roomIds, Carbon $checkIn, Carbon $checkOut, ?int $ignoreBookingId = null): void
    {
        $rooms = Room::whereIn('id', $roomIds)->get();
        if ($rooms->count() !== count(array_unique($roomIds))) {
            throw ValidationException::withMessages(['room_ids' => ['One or more rooms were not found.']]);
        }
        foreach ($rooms as $room) {
            if ($room->status === 'maintenance') {
                throw ValidationException::withMessages([
                    'room_ids' => ["Room {$room->room_number} is under maintenance."],
                ]);
            }
            if ($room->status === 'reserved') {
                throw ValidationException::withMessages([
                    'room_ids' => ["Room {$room->room_number} is reserved and cannot be booked."],
                ]);
            }
        }
        $busy = $this->overlappingRoomIds($roomIds, $checkIn, $checkOut, $ignoreBookingId);
        if ($busy !== []) {
            $numbers = Room::whereIn('id', $busy)->pluck('room_number')->implode(', ');
            $message = "Room(s) {$numbers} are not available for the selected dates.";
            throw new RoomUnavailableException(
                $message,
                $this->buildUnavailableRoomsPayload($busy, $checkIn, $checkOut, $ignoreBookingId)
            );
        }
    }

    /**
     * Take row locks on the rooms being allocated. Must run inside a transaction.
     * Every allocation path locks the same rows in id order, so two requests for the
     * same room queue up instead of both passing the availability check.
     *
     * When $resortId is given, every locked room must belong to that resort, so a mutation
     * can never pull inventory from another property into the booking.
     *
     * @param  array<int, int>  $roomIds
     */
    public function lockRoomsForAllocation(array $roomIds, ?int $resortId = null): void
    {
        $ids = array_values(array_unique(array_map('intval', $roomIds)));
        sort($ids);

        $rooms = Room::query()->whereIn('id', $ids)->orderBy('id')->lockForUpdate()->get(['id', 'resort_id']);

        if ($resortId !== null) {
            $foreign = $rooms->first(fn (Room $room) => $room->resort_id !== null && (int) $room->resort_id !== $resortId);
            if ($foreign) {
                throw ValidationException::withMessages([
                    'room_ids' => ['One or more rooms do not belong to this booking\'s resort.'],
                ]);
            }
        }
    }

    /**
     * Lock and detect inventory-blocking bookings that overlap the stay.
     * Throws a 409 Conflict (never a 500) when another guest got there first.
     *
     * @param  array<int, int>  $roomIds
     */
    public function assertNoBlockingConflict(
        array $roomIds,
        Carbon $checkIn,
        Carbon $checkOut,
        ?int $ignoreBookingId = null,
    ): void {
        $conflicts = Booking::query()
            ->availabilityBlocking()
            ->forRooms($roomIds)
            ->overlappingStay($checkIn, $checkOut)
            ->when($ignoreBookingId, fn ($q) => $q->where('bookings.id', '!=', $ignoreBookingId))
            ->lockForUpdate()
            ->get(['bookings.id']);

        if ($conflicts->isEmpty()) {
            return;
        }

        $busy = $this->overlappingRoomIds($roomIds, $checkIn, $checkOut, $ignoreBookingId);

        throw new RoomUnavailableException(
            'One or more selected rooms have just been reserved by another guest. Please select another room.',
            $this->buildUnavailableRoomsPayload($busy !== [] ? $busy : $roomIds, $checkIn, $checkOut, $ignoreBookingId),
            409,
        );
    }

    /**
     * Blocking reservation windows for a room (dates only — safe for guest-facing APIs).
     *
     * @return array<int, array{check_in: string, check_out: string}>
     */
    public function blockingStayWindowsForRoom(int $roomId, ?int $ignoreBookingId = null): array
    {
        $q = Booking::query()
            ->availabilityBlocking()
            ->whereNotNull('check_in')
            ->whereNotNull('check_out')
            ->whereHas('rooms', function ($query) use ($roomId) {
                $query->where('rooms.id', $roomId);
            })
            ->orderBy('check_in');

        if ($ignoreBookingId) {
            $q->where('id', '!=', $ignoreBookingId);
        }

        $windows = [];
        foreach ($q->get(['check_in', 'check_out']) as $booking) {
            $windows[] = [
                'check_in' => Carbon::parse($booking->check_in)->toDateString(),
                'check_out' => Carbon::parse($booking->check_out)->toDateString(),
            ];
        }

        return $windows;
    }

    /**
     * @param  array<int, array{check_in: string, check_out: string}>  $windows
     * @return array<int, array{check_in: string, check_out: string}>
     */
    public function overlappingStayWindows(array $windows, Carbon $requestedIn, Carbon $requestedOut): array
    {
        $conflicts = [];
        foreach ($windows as $window) {
            if ($this->datesOverlap($window['check_in'], $window['check_out'], $requestedIn, $requestedOut)) {
                $conflicts[] = $window;
            }
        }

        return $conflicts;
    }

    /**
     * First check-in date (on or after $requestedCheckIn) where a stay of $stayNights fits.
     *
     * @param  array<int, array{check_in: string, check_out: string}>  $blockingWindows
     */
    public function nextAvailableCheckInForStayLength(
        array $blockingWindows,
        Carbon $requestedCheckIn,
        int $stayNights,
        int $maxIterations = 366,
    ): ?string {
        $stayNights = max(1, $stayNights);
        $candidate = $requestedCheckIn->copy()->startOfDay();

        for ($i = 0; $i < $maxIterations; $i++) {
            $candidateOut = $candidate->copy()->addDays($stayNights);
            $overlapping = $this->overlappingStayWindows($blockingWindows, $candidate, $candidateOut);
            if ($overlapping === []) {
                return $candidate->toDateString();
            }

            $latestCheckout = null;
            foreach ($overlapping as $window) {
                $checkOut = Carbon::parse($window['check_out'])->startOfDay();
                if ($latestCheckout === null || $checkOut->gt($latestCheckout)) {
                    $latestCheckout = $checkOut;
                }
            }

            if ($latestCheckout === null) {
                break;
            }

            if ($latestCheckout->lte($candidate)) {
                $latestCheckout = $latestCheckout->copy()->addDay();
            }
            $candidate = $latestCheckout->copy()->startOfDay();
        }

        return null;
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function buildUnavailableRoomsPayload(
        array $roomIds,
        Carbon $checkIn,
        Carbon $checkOut,
        ?int $ignoreBookingId = null,
    ): array {
        $stayNights = max(1, (int) $checkIn->copy()->startOfDay()->diffInDays($checkOut->copy()->startOfDay()));
        $rooms = Room::whereIn('id', $roomIds)->get(['id', 'room_number']);
        $payload = [];

        foreach ($rooms as $room) {
            $windows = $this->blockingStayWindowsForRoom((int) $room->id, $ignoreBookingId);
            $conflicts = $this->overlappingStayWindows($windows, $checkIn, $checkOut);
            $payload[] = [
                'room_id' => (int) $room->id,
                'room_number' => $room->room_number,
                'requested_check_in' => $checkIn->toDateString(),
                'requested_check_out' => $checkOut->toDateString(),
                'requested_nights' => $stayNights,
                'conflicts' => $conflicts,
                'next_available_from' => $this->nextAvailableCheckInForStayLength($windows, $checkIn, $stayNights),
            ];
        }

        return $payload;
    }

    public function createBooking(array $data, ?User $actor = null): Booking
    {
        $data['user_id'] = $data['user_id'] ?? $actor?->id ?? auth()->id();
        $guest = $this->guestProfiles->guestForUser($actor ?? auth()->user());
        if ($guest) {
            $data['guest_id'] = $guest->id;
        }
        $data['booking_code'] = $data['booking_code'] ?? 'BK-'.strtoupper(Str::random(8));
        $data['adults'] = $data['adults'] ?? 1;
        $data['children'] = $data['children'] ?? 0;
        $data['created_by'] = $actor?->id ?? auth()->id();
        if ($actor?->isGuestAccount()) {
            $data['source'] = 'website';
            $data['user_id'] = $actor->id;
            $data['status'] = 'pending';
        } else {
            $data['source'] = $data['source'] ?? 'staff';
            if ($actor && empty($data['status'])) {
                $data['status'] = ! empty($data['auto_confirm']) ? 'confirmed' : 'pending';
            }
            $data['status'] = $data['status'] ?? 'pending';
            if ($data['status'] === 'confirmed' && ! in_array($data['source'], ['walk_in', 'desk'], true)) {
                throw ValidationException::withMessages([
                    'status' => ['Confirmed bookings require source walk_in or desk.'],
                ]);
            }
            if (! in_array($data['status'], ['pending', 'confirmed'], true)) {
                throw ValidationException::withMessages(['status' => ['New bookings must start as pending or confirmed.']]);
            }
        }

        $resortTz = config('resort.timezone', 'Asia/Phnom_Penh');
        $checkIn = isset($data['check_in'])
            ? ($data['check_in'] instanceof Carbon
                ? $data['check_in']->copy()
                : Carbon::parse($data['check_in'], $resortTz)->setTimezone('UTC'))
            : now()->startOfDay();
        $checkOut = isset($data['check_out'])
            ? ($data['check_out'] instanceof Carbon
                ? $data['check_out']->copy()
                : Carbon::parse($data['check_out'], $resortTz)->setTimezone('UTC'))
            : $checkIn->copy()->addDay();
        if ($checkOut->lte($checkIn)) {
            throw ValidationException::withMessages(['check_out' => ['Check-out must be after check-in.']]);
        }
        $nights = max(1, (int) $checkIn->copy()->startOfDay()->diffInDays($checkOut->copy()->startOfDay()));

        $data['check_in'] = $checkIn;
        $data['check_out'] = $checkOut;
        $data['nights'] = $nights;

        $roomIds = array_values(array_unique(array_map('intval', $data['room_ids'] ?? [])));
        unset($data['room_ids']);
        if ($roomIds === []) {
            throw ValidationException::withMessages(['room_ids' => ['Select at least one room.']]);
        }

        $resortIdForSelection = isset($data['resort_id']) ? (int) $data['resort_id'] : null;
        $branchIdForSelection = ! empty($data['branch_id']) ? (int) $data['branch_id'] : null;
        $selection = $this->resolveBookingRoomSelection($roomIds, $resortIdForSelection, $branchIdForSelection);
        $data['resort_id'] = $selection['resort_id'];
        $data['branch_id'] = $selection['branch_id'];

        if ($actor?->isGuestAccount()) {
            $resumed = $this->reconcileGuestWebsiteCheckout($actor, $roomIds, $checkIn, $checkOut, $data);
            if ($resumed !== null) {
                return $resumed->load(['user', 'branch', 'rooms.roomType', 'rooms.branch', 'rooms.images', 'resort', 'coupon', 'payment', 'payments', 'invoice']);
            }
        }

        $initialStatus = $data['status'];
        $lockResortId = (int) $data['resort_id'];

        return DB::transaction(function () use ($data, $roomIds, $nights, $checkIn, $checkOut, $actor, $initialStatus, $lockResortId) {
            // Serialise every writer that wants any of these rooms. Locking in id order
            // keeps two multi-room requests from deadlocking each other.
            $this->lockRoomsForAllocation($roomIds, $lockResortId);

            // Anything that committed while we waited for the lock is now visible, so
            // the loser of a race fails here instead of double-booking the room.
            $this->assertNoBlockingConflict($roomIds, $checkIn, $checkOut);
            $this->assertRoomsAvailable($roomIds, $checkIn, $checkOut);
            $this->assertOccupancyFits($roomIds, (int) $data['adults'], (int) ($data['children'] ?? 0));

            // Every money figure below is derived here, under the lock, from the
            // current catalogue; anything the caller sent for discount, subtotal or
            // total is discarded.
            $pivot = $this->buildRoomPivot($roomIds, $nights);
            // Coupon row is locked until commit, so validation and recordUsage() below are atomic
            // and concurrent redemptions cannot both slip under usage_limit.
            $coupon = $this->resolveCoupon($data, $pivot, true);
            $totals = $this->pricing->totalsFromSnapshot(
                $pivot,
                ['coupon' => $coupon] + $this->chargeOverrides($data, $actor)
            );

            unset($data['coupon_code']);
            $data['coupon_id'] = $coupon?->id ?? ($data['coupon_id'] ?? null);
            $data['subtotal'] = $totals['subtotal'];
            $data['room_discount_total'] = $totals['room_discount_total'];
            $data['discount'] = $totals['discount'];
            $data['tax_amount'] = $totals['tax'];
            $data['service_charge_amount'] = $totals['service_charge'];
            $data['total_amount'] = (float) $totals['total'];
            $data['deposit_amount'] = 0.0;
            $data['balance_due'] = (float) $totals['total'];
            $data['status'] = $initialStatus;

            $paymentChannel = $data['payment_channel'] ?? null;
            unset($data['payment_channel']);

            // Nothing to collect (100% coupon / promotion): never create a checkout hold.
            $isComplimentary = (float) $data['total_amount'] <= 0.009;
            if ($isComplimentary) {
                $data['total_amount'] = 0.0;
                $data['balance_due'] = 0.0;
                $data['hold_expires_at'] = null;
            }

            if (! $isComplimentary && ($data['source'] ?? null) === 'website' && $actor?->isGuestAccount()) {
                if ($paymentChannel === 'pay_at_resort') {
                    $data['hold_expires_at'] = null;
                } else {
                    $data['hold_expires_at'] = $this->checkoutHoldExpiresAt();
                }
            }

            $booking = Booking::create($data);
            $booking->rooms()->attach($pivot);
            $this->logStatus($booking, $initialStatus, $data['created_by'] ?? auth()->id(), null);

            if ($coupon) {
                $discountAmount = round(
                    $this->coupons->discountCentsFor($coupon, $this->couponNetCentsFromPivot($pivot)) / 100,
                    2
                );
                $this->coupons->recordUsage(
                    $coupon,
                    $actor?->id ?? auth()->id(),
                    $booking->id,
                    null,
                    $discountAmount
                );
            }

            if ($isComplimentary) {
                // Fires BookingStatusChanged (pending -> confirmed) once the transaction commits.
                $booking = $this->transitionStatus(
                    $booking,
                    'confirmed',
                    $actor,
                    'Booking created with zero total (Complimentary / 100% Discount) - Auto-confirmed'
                );
            } elseif ($paymentChannel === 'pay_at_resort' && $actor?->isGuestAccount()) {
                // Verified guests can auto-confirm (blocks inventory). Unverified guests stay
                // pending for staff approval so anonymous accounts cannot lock rooms for free.
                if ($actor->hasVerifiedContact()) {
                    $booking = $this->transitionStatus($booking, 'confirmed', $actor);
                } else {
                    $this->logStatus(
                        $booking,
                        'pending',
                        $actor->id,
                        'pending',
                        'Pay at resort — awaiting staff confirmation (guest contact not verified).'
                    );
                }
            }

            $bookingId = $booking->id;
            DB::afterCommit(function () use ($bookingId) {
                event(new \App\Events\BookingCreated($bookingId));
            });

            return $booking->fresh();
        });
    }

    public function checkoutHoldSeconds(): int
    {
        return max(15, (int) config('booking.checkout_hold_seconds', 900));
    }

    public function checkoutHoldExpiresAt(?Carbon $from = null): Carbon
    {
        return ($from ?? now())->copy()->addSeconds($this->checkoutHoldSeconds());
    }

    /**
     * Extend checkout hold while the guest is on the payment step (idempotent).
     */
    public function refreshCheckoutHold(Booking $booking, ?User $actor = null): Booking
    {
        if ($booking->status !== 'pending') {
            return $booking;
        }
        if ((float) $booking->balance_due <= 0.009) {
            return $booking;
        }

        $booking->update(['hold_expires_at' => $this->checkoutHoldExpiresAt()]);

        return $booking->fresh();
    }

    /**
     * End inventory hold without cancelling (e.g. verified payment failure, explicit release).
     */
    /**
     * Unpaid website checkouts still owned by the guest (active hold, expired hold, or pay-at-resort pending).
     *
     * @return \Illuminate\Database\Eloquent\Collection<int, Booking>
     */
    public function pendingWebsiteCheckoutsForUser(User $user): \Illuminate\Database\Eloquent\Collection
    {
        return Booking::query()
            ->where('user_id', $user->id)
            ->where('status', 'pending')
            ->where('source', 'website')
            ->where('balance_due', '>', 0.009)
            ->with(['rooms:id,room_number'])
            ->orderByDesc('id')
            ->get();
    }

    public function bookingMatchesStaySelection(Booking $booking, array $roomIds, Carbon $checkIn, Carbon $checkOut): bool
    {
        $booking->loadMissing('rooms:id');
        $bookingRoomIds = $booking->rooms->pluck('id')->map(fn ($id) => (int) $id)->sort()->values()->all();
        $requested = collect($roomIds)->map(fn ($id) => (int) $id)->sort()->values()->all();
        if ($bookingRoomIds !== $requested) {
            return false;
        }

        $resortTz = (string) config('resort.timezone', 'Asia/Phnom_Penh');
        $bIn = Carbon::parse($booking->check_in)->timezone($resortTz)->toDateString();
        $bOut = Carbon::parse($booking->check_out)->timezone($resortTz)->toDateString();
        $rIn = $checkIn->copy()->timezone($resortTz)->toDateString();
        $rOut = $checkOut->copy()->timezone($resortTz)->toDateString();

        return $bIn === $rIn && $bOut === $rOut;
    }

    /**
     * Release inventory and cancel superseded website pendings; resume an identical active checkout when found.
     */
    public function reconcileGuestWebsiteCheckout(
        User $actor,
        array $roomIds,
        Carbon $checkIn,
        Carbon $checkOut,
        array $data,
    ): ?Booking {
        $pendings = $this->pendingWebsiteCheckoutsForUser($actor);
        if ($pendings->isEmpty()) {
            return null;
        }

        $match = null;
        foreach ($pendings as $candidate) {
            if ($this->bookingMatchesStaySelection($candidate, $roomIds, $checkIn, $checkOut)
                && $candidate->hasActiveCheckoutHold()) {
                $match = $candidate;
                break;
            }
        }

        foreach ($pendings as $candidate) {
            if ($match && (int) $candidate->id === (int) $match->id) {
                continue;
            }
            $this->abandonGuestWebsiteCheckout(
                $candidate,
                $actor,
                'Guest updated checkout selection or started a new reservation.'
            );
        }

        if (! $match) {
            return null;
        }

        if (! empty($data['special_requests'])
            && trim((string) $data['special_requests']) !== trim((string) ($match->special_requests ?? ''))) {
            $match->update(['special_requests' => $data['special_requests']]);
        }

        return $this->refreshCheckoutHold($match->fresh(['rooms']), $actor);
    }

    /**
     * Drop inventory hold (when active) and cancel an unpaid website pending booking.
     */
    public function abandonGuestWebsiteCheckout(Booking $booking, User $actor, string $reason): void
    {
        $this->assertAccessible($booking, $actor);

        if ($booking->status !== 'pending' || $booking->source !== 'website') {
            return;
        }
        if ((float) $booking->balance_due <= 0.009) {
            return;
        }

        if ($booking->hasActiveCheckoutHold()) {
            try {
                $this->releaseCheckoutHold($booking, $actor);
                $booking->refresh();
            } catch (ValidationException) {
                // Hold may already have ended.
            }
        }

        if ($booking->status === 'pending') {
            $this->transitionStatus($booking->fresh(), 'cancelled', $actor, $reason);
        }
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function serializePendingCheckoutRows(\Illuminate\Support\Collection $bookings): array
    {
        $resortTz = (string) config('resort.timezone', 'Asia/Phnom_Penh');

        return $bookings->map(function (Booking $booking) use ($resortTz) {
            $booking->loadMissing('rooms:id,room_number');

            return [
                'id' => (int) $booking->id,
                'booking_code' => $booking->booking_code,
                'room_ids' => $booking->rooms->pluck('id')->map(fn ($id) => (int) $id)->values()->all(),
                'check_in' => Carbon::parse($booking->check_in)->timezone($resortTz)->toDateString(),
                'check_out' => Carbon::parse($booking->check_out)->timezone($resortTz)->toDateString(),
                'total_amount' => (float) $booking->total_amount,
                'balance_due' => (float) $booking->balance_due,
                'checkout_hold_active' => $booking->hasActiveCheckoutHold(),
                'checkout_hold_expired' => (bool) $booking->checkout_hold_expired,
                'hold_expires_at' => $booking->hold_expires_at?->toIso8601String(),
                'status' => $booking->status,
            ];
        })->values()->all();
    }

    public function releaseCheckoutHold(Booking $booking, ?User $actor = null): Booking
    {
        $this->assertAccessible($booking, $actor);

        if ($booking->status !== 'pending') {
            throw ValidationException::withMessages([
                'status' => ['Only pending reservations can release a checkout hold.'],
            ]);
        }
        if ((float) $booking->balance_due <= 0.009) {
            throw ValidationException::withMessages([
                'status' => ['Paid reservations cannot release a checkout hold.'],
            ]);
        }

        if ($booking->hold_expires_at && $booking->hold_expires_at->isPast()) {
            return $booking->fresh();
        }

        $booking->update(['hold_expires_at' => now()]);

        return $booking->fresh();
    }

    /**
     * Optional cleanup: cancel website pending rows whose checkout hold has expired.
     */
    public function expireStaleCheckoutHolds(): int
    {
        $count = 0;
        $khqrCutoff = now()->subMinutes(self::KHQR_PENDING_GRACE_MINUTES);

        Booking::query()
            ->where('status', 'pending')
            ->where('source', 'website')
            ->whereNotNull('hold_expires_at')
            ->where('hold_expires_at', '<=', now())
            ->where('balance_due', '>', 0.009)
            // Funds already flagged for audit must not be buried under an auto-cancellation.
            ->where('needs_reconciliation', false)
            // A guest may still be paying: a fresh pending KHQR transaction defers the cancel
            // (the verify poll then settles it, or the next run cancels it once it ages out).
            ->whereDoesntHave('payments', function ($payments) use ($khqrCutoff) {
                $payments->where('status', 'pending')
                    ->whereNotNull('khqr_md5')
                    ->whereHas('transactions', function ($tx) use ($khqrCutoff) {
                        $tx->where('gateway', 'bakong')
                            ->where('status', 'pending')
                            ->where('created_at', '>=', $khqrCutoff);
                    });
            })
            ->orderBy('id')
            ->chunkById(50, function ($bookings) use (&$count, $khqrCutoff) {
                foreach ($bookings as $booking) {
                    try {
                        DB::transaction(function () use ($booking, &$count, $khqrCutoff) {
                            $locked = Booking::query()
                                ->whereKey($booking->id)
                                ->lockForUpdate()
                                ->first();

                            if (! $locked
                                || $locked->status !== 'pending'
                                || $locked->source !== 'website'
                                || (float) $locked->balance_due <= 0.009
                                || $locked->needs_reconciliation
                                || $locked->hold_expires_at === null
                                || $locked->hold_expires_at->isFuture()) {
                                return;
                            }

                            $hasFreshKhqr = $locked->payments()
                                ->where('status', 'pending')
                                ->whereNotNull('khqr_md5')
                                ->whereHas('transactions', function ($tx) use ($khqrCutoff) {
                                    $tx->where('gateway', 'bakong')
                                        ->where('status', 'pending')
                                        ->where('created_at', '>=', $khqrCutoff);
                                })
                                ->exists();

                            if ($hasFreshKhqr) {
                                return;
                            }

                            $this->transitionStatus(
                                $locked,
                                'cancelled',
                                null,
                                'Checkout hold expired'
                            );
                            $count++;
                        });
                    } catch (ValidationException) {
                        // Already moved by another process.
                    }
                }
            });

        return $count;
    }

    public function roomsAvailableForStay(
        array $roomIds,
        Carbon $checkIn,
        Carbon $checkOut,
        ?int $ignoreBookingId = null
    ): bool {
        if ($roomIds === []) {
            return false;
        }

        try {
            $this->assertRoomsAvailable($roomIds, $checkIn, $checkOut, $ignoreBookingId);

            return true;
        } catch (RoomUnavailableException|ValidationException) {
            return false;
        }
    }

    public function confirmIfFullyPaid(Booking $booking, ?User $actor = null, ?Payment $payment = null): Booking
    {
        return DB::transaction(function () use ($booking, $actor, $payment) {
            $booking = Booking::whereKey($booking->id)->lockForUpdate()->firstOrFail();

            // Money landed on a booking that can no longer accept it (cancelled / expired /
            // completed): keep the payment, flag both rows and alert finance.
            if (! in_array($booking->status, self::PAYMENT_ACCEPTING_STATUSES, true)) {
                return $this->flagForReconciliation(
                    $booking,
                    $payment,
                    'Payment settled on non-pending booking',
                    $actor
                ) ?? $booking;
            }

            if ($booking->status !== 'pending') {
                return $booking;
            }
            if ((float) $booking->balance_due > 0.009) {
                return $booking;
            }

            $booking->loadMissing('rooms');
            $roomIds = $booking->rooms->pluck('id')->map(fn ($id) => (int) $id)->all();
            if ($roomIds === []) {
                return $this->markPaidConfirmationBlocked(
                    $booking,
                    $actor,
                    'No rooms linked to this reservation.',
                    $payment
                );
            }

            $checkIn = Carbon::parse($booking->check_in);
            $checkOut = Carbon::parse($booking->check_out);

            Room::whereIn('id', $roomIds)->lockForUpdate()->get();

            try {
                $this->assertRoomsAvailable($roomIds, $checkIn, $checkOut, $booking->id);
            } catch (RoomUnavailableException $e) {
                return $this->markPaidConfirmationBlocked($booking, $actor, $e->getMessage(), $payment);
            }

            $booking->update([
                'balance_due' => 0.00,
                'hold_expires_at' => null,
            ]);

            return $this->transitionStatus(
                $booking->fresh(),
                'confirmed',
                $actor,
                'Successful online settlement.'
            );
        });
    }

    /**
     * Payment settled but inventory no longer available — keep pending for staff reconciliation/refund.
     */
    protected function markPaidConfirmationBlocked(Booking $booking, ?User $actor, string $reason, ?Payment $payment = null): Booking
    {
        $stamp = now()->toIso8601String();
        $line = "[{$stamp}] Paid in full but confirmation blocked: {$reason}";
        $existing = trim((string) ($booking->internal_notes ?? ''));
        $booking->update([
            'internal_notes' => $existing === '' ? $line : "{$existing}\n{$line}",
        ]);

        $this->logStatus(
            $booking,
            'pending',
            $actor?->id ?? $booking->user_id,
            'pending',
            'Payment received; rooms no longer available — manual review required.'
        );

        return $this->flagForReconciliation(
            $booking,
            $payment,
            "Payment settled but confirmation blocked: {$reason}",
            $actor
        ) ?? $booking->fresh();
    }

    /**
     * Flag captured money for finance audit instead of discarding or auto-failing it.
     *
     * Marks the booking (and the payment, when known) as needing reconciliation and, the first
     * time it is flagged, alerts resort admins via BookingReconciliationRequiredEvent.
     * Idempotent: safe to call again from the settlement flow and the BookingPaid listener.
     * Must run inside the caller's transaction when one is open (event fires after commit).
     */
    public function flagForReconciliation(
        ?Booking $booking,
        ?Payment $payment,
        string $reason,
        ?User $actor = null,
    ): ?Booking {
        $reason = Str::limit($reason, 255, '');

        if (! $booking && $payment?->booking_id) {
            $booking = Booking::find($payment->booking_id);
        }

        // Callers like the BookingPaid listener may not know which payment arrived.
        if (! $payment && $booking) {
            $payment = $booking->payments()
                ->where('status', 'paid')
                ->where('needs_reconciliation', false)
                ->latest('id')
                ->first()
                ?? $booking->payments()->where('status', 'paid')->latest('id')->first();
        }

        $existingReason = $payment && $payment->needs_reconciliation ? (string) $payment->reconciliation_reason : '';
        $paymentAlreadyFlagged = ! $payment || ($existingReason !== '' && str_contains($existingReason, $reason));
        $bookingAlreadyFlagged = ! $booking || (bool) $booking->needs_reconciliation;

        if ($payment && ! $paymentAlreadyFlagged) {
            // Keep earlier findings (e.g. overpayment) when a second problem is found on the same payment.
            $payment->update([
                'needs_reconciliation' => true,
                'reconciliation_reason' => Str::limit(
                    $existingReason === '' ? $reason : "{$existingReason} | {$reason}",
                    255,
                    ''
                ),
            ]);
        }

        if ($booking && ! $bookingAlreadyFlagged) {
            $booking->update([
                'needs_reconciliation' => true,
                'reconciliation_reason' => $reason,
            ]);
            $this->logStatus(
                $booking,
                $booking->status,
                $actor?->id ?? $booking->user_id,
                $booking->status,
                "Reconciliation required: {$reason}"
            );
        }

        if ($paymentAlreadyFlagged && $bookingAlreadyFlagged) {
            return $booking?->fresh();
        }

        Log::warning('Payment flagged for reconciliation', [
            'booking_id' => $booking?->id,
            'payment_id' => $payment?->id,
            'reason' => $reason,
        ]);

        if ($booking) {
            $bookingId = (int) $booking->id;
            $paymentId = $payment ? (int) $payment->id : null;
            DB::afterCommit(function () use ($bookingId, $paymentId, $reason) {
                event(new \App\Events\BookingReconciliationRequiredEvent($bookingId, $paymentId, $reason));
            });
        }

        return $booking?->fresh();
    }
    /**
     * Detach one or more rooms, recalculate totals, and release inventory in one transaction.
     *
     * @param  array<int, int>  $roomIdsToRemove
     */
    public function removeRoomsFromBooking(Booking $booking, array $roomIdsToRemove, ?User $actor = null): Booking
    {
        if (! in_array($booking->status, ['pending', 'confirmed'], true)) {
            throw ValidationException::withMessages([
                'room_ids' => ['Rooms can only be removed before check-in.'],
            ]);
        }

        $toRemove = array_values(array_unique(array_map('intval', $roomIdsToRemove)));
        if ($toRemove === []) {
            throw ValidationException::withMessages([
                'room_ids' => ['Select at least one room to remove.'],
            ]);
        }

        $current = $booking->rooms()->pluck('rooms.id')->map(fn ($id) => (int) $id)->all();
        foreach ($toRemove as $roomId) {
            if (! in_array($roomId, $current, true)) {
                throw ValidationException::withMessages([
                    'room_ids' => ['One or more rooms are not on this booking.'],
                ]);
            }
        }

        $remaining = array_values(array_diff($current, $toRemove));
        if ($remaining === []) {
            throw ValidationException::withMessages([
                'room_ids' => ['A booking must keep at least one room. Cancel the booking instead.'],
            ]);
        }

        return $this->updateBooking($booking, ['room_ids' => $remaining], $actor);
    }

    public function updateBooking(Booking $booking, array $data, ?User $actor = null): Booking
    {
        if (isset($data['status'])) {
            return $this->transitionStatus($booking, $data['status'], $actor, $data['cancellation_reason'] ?? null);
        }

        $roomIds = array_key_exists('room_ids', $data) ? $data['room_ids'] : null;
        unset($data['room_ids'], $data['total_amount'], $data['subtotal'], $data['discount'], $data['room_discount_total']);

        if (! in_array($booking->status, ['pending', 'confirmed'], true) && $roomIds !== null) {
            throw ValidationException::withMessages(['room_ids' => ['Rooms can only be changed before check-in.']]);
        }

        // Free-text edits never touch inventory or pricing: skip the re-allocation machinery so a
        // guest adding a note cannot fail (or race) on availability.
        if ($roomIds === null && array_diff(array_keys($data), ['special_requests', 'cancellation_reason']) === []) {
            return DB::transaction(function () use ($booking, $data) {
                $locked = Booking::whereKey($booking->id)->lockForUpdate()->firstOrFail();
                if (array_key_exists('special_requests', $data)) {
                    $locked->update(['special_requests' => $data['special_requests']]);
                }

                return $locked->fresh();
            });
        }

        return DB::transaction(function () use ($booking, $data, $actor, $roomIds) {
            $booking = Booking::whereKey($booking->id)->lockForUpdate()->firstOrFail();

            $previousRoomIds = $booking->rooms()->pluck('rooms.id')->map(fn ($id) => (int) $id)->all();

            $checkIn = isset($data['check_in']) ? Carbon::parse($data['check_in']) : $booking->check_in;
            $checkOut = isset($data['check_out']) ? Carbon::parse($data['check_out']) : $booking->check_out;
            if ($checkOut->lte($checkIn)) {
                throw ValidationException::withMessages(['check_out' => ['Check-out must be after check-in.']]);
            }

            $ids = $roomIds !== null
                ? array_values(array_unique(array_map('intval', $roomIds)))
                : $previousRoomIds;

            // Always lock (dates can collide even when the room set is unchanged). Ids are locked in
            // ascending order inside lockRoomsForAllocation(), the same order every other writer uses.
            $lockIds = array_values(array_unique(array_merge($previousRoomIds, $ids)));
            if ($lockIds !== []) {
                // A staff resort change legitimately moves the booking, so only enforce the
                // resort match when the booking stays where it is.
                $resortChanges = isset($data['resort_id']) && (int) $data['resort_id'] !== (int) $booking->resort_id;
                $this->lockRoomsForAllocation($lockIds, $resortChanges ? null : (int) $booking->resort_id);
            }

            // Re-run the conflict check under the locks: a concurrent date shift that committed while
            // we waited is visible now, so the loser fails with 409 instead of double-booking.
            $this->assertNoBlockingConflict($ids, $checkIn, $checkOut, (int) $booking->id);
            $this->assertRoomsAvailable($ids, $checkIn, $checkOut, $booking->id);

            $adults = (int) ($data['adults'] ?? $booking->adults);
            $children = (int) ($data['children'] ?? $booking->children);
            $roomsChanged = $roomIds !== null
                && (array_diff($ids, $previousRoomIds) !== [] || array_diff($previousRoomIds, $ids) !== []);
            $guestsChanged = $adults !== (int) $booking->adults || $children !== (int) $booking->children;
            if ($roomsChanged || $guestsChanged) {
                $this->assertOccupancyFits($ids, $adults, $children);
            }

            $nights = max(1, (int) $checkIn->copy()->startOfDay()->diffInDays($checkOut->copy()->startOfDay()));

            $pivot = $this->buildRoomPivotForUpdate($ids, $nights, $booking);

            $coupon = array_key_exists('coupon_code', $data) || array_key_exists('coupon_id', $data)
                ? $this->resolveCoupon($data, $pivot, true)
                : ($booking->coupon_id ? Coupon::find($booking->coupon_id) : null);

            $totals = $this->pricing->totalsFromSnapshot(
                $pivot,
                ['coupon' => $coupon] + $this->chargeOverrides($data, $actor)
            );
            $paid = (float) $booking->payments()->where('status', 'paid')->sum('paid_amount');

            $booking->fill([
                'user_id' => $data['user_id'] ?? $booking->user_id,
                'resort_id' => $data['resort_id'] ?? $booking->resort_id,
                'coupon_id' => $coupon?->id,
                'adults' => $data['adults'] ?? $booking->adults,
                'children' => $data['children'] ?? $booking->children,
                'special_requests' => array_key_exists('special_requests', $data) ? $data['special_requests'] : $booking->special_requests,
                'check_in' => $checkIn,
                'check_out' => $checkOut,
                'nights' => $nights,
                'discount' => $totals['discount'],
                'room_discount_total' => $totals['room_discount_total'],
                'tax_amount' => $totals['tax'],
                'service_charge_amount' => $totals['service_charge'],
                'subtotal' => $totals['subtotal'],
                'total_amount' => $totals['total'],
                'balance_due' => max(0, $totals['total'] - $paid),
            ]);
            $booking->save();
            $booking->rooms()->sync($pivot);

            if ($roomIds !== null) {
                $detached = array_values(array_diff($previousRoomIds, $ids));
                $this->releaseDetachedRooms((int) $booking->id, $detached);
            }

            return $booking->fresh();
        });
    }

    public function transitionStatus(
        Booking $booking,
        string $to,
        ?User $actor = null,
        ?string $reason = null,
        bool $allowCreditOverride = false,
    ): Booking
    {
        return DB::transaction(function () use ($booking, $to, $actor, $reason, $allowCreditOverride) {
            $booking = Booking::whereKey($booking->id)->lockForUpdate()->firstOrFail();

            $from = $booking->status;
            $allowed = Booking::TRANSITIONS[$from] ?? [];
            if (! in_array($to, $allowed, true)) {
                throw ValidationException::withMessages([
                    'status' => ["Cannot change booking from {$from} to {$to}."],
                ]);
            }

            $now = now();
            $patch = ['status' => $to];

            if ($to === 'confirmed') {
                // Pending staff reservations do not block inventory, so the room may have
                // been sold since. Re-check under the same lock the creators use.
                if ($from === 'pending' && $booking->check_in && $booking->check_out) {
                    $roomIds = $booking->rooms()->pluck('rooms.id')->map(fn ($id) => (int) $id)->all();
                    if ($roomIds !== []) {
                        $this->lockRoomsForAllocation($roomIds);
                        $this->assertNoBlockingConflict(
                            $roomIds,
                            Carbon::parse($booking->check_in),
                            Carbon::parse($booking->check_out),
                            (int) $booking->id
                        );
                    }
                }
                $patch['confirmed_at'] = $now;
            }

            if ($to === 'checked_in') {
                $patch['confirmed_at'] = $booking->confirmed_at ?? $now;
                $patch['checked_in_at'] = $now;
                $this->setRoomsStatus($booking, 'occupied');
            }

            if ($to === 'checked_out') {
                $booking->loadMissing(['payments', 'guestFolio.charges']);
                $this->syncBalance($booking);
                $booking->refresh();
                $maySkipBalance = $allowCreditOverride && ($actor?->canAuthorizeBalanceOverride() ?? false);
                if ((float) $booking->balance_due > 0.009 && ! $maySkipBalance) {
                    throw ValidationException::withMessages([
                        'status' => ['Cannot check out while a balance is due. Collect payment first.'],
                    ]);
                }
                if ($from !== 'checked_in') {
                    throw ValidationException::withMessages([
                        'status' => ['Only in-house guests can be marked as checked out.'],
                    ]);
                }
                $patch['checked_out_at'] = $now;
                $this->releaseRooms($booking);
            }

            if ($to === 'completed') {
                if ($from !== 'checked_out') {
                    throw ValidationException::withMessages([
                        'status' => ['Complete checkout only after the guest is checked out (departure verified).'],
                    ]);
                }
                $patch['completed_at'] = $now;
            }

            if ($to === 'cancelled') {
                $patch['cancelled_at'] = $now;
                $patch['cancelled_by'] = $actor?->id;
                $patch['cancellation_reason'] = $reason;
                $patch['hold_expires_at'] = null;
                $this->releaseRooms($booking);
                // Also covers expired checkout holds: expireStaleCheckoutHolds() cancels through here.
                $this->releaseCouponUsage($booking, $actor);
            }

            $booking->update($patch);
            $this->logStatus($booking, $to, $actor?->id ?? auth()->id(), $from, $reason);

            $bookingId = $booking->id;
            DB::afterCommit(function () use ($bookingId, $from, $to) {
                event(new \App\Events\BookingStatusChanged($bookingId, $from, $to));
            });

            return $booking->fresh();
        });
    }

    public function deleteBooking(Booking $booking): void
    {
        if (in_array($booking->status, ['checked_in', 'completed'], true)) {
            throw ValidationException::withMessages([
                'booking' => ['Cannot delete a booking that is actively checked in or completed. Please check out or adjust status first.'],
            ]);
        }

        DB::transaction(function () use ($booking) {
            $booking = Booking::whereKey($booking->id)->lockForUpdate()->firstOrFail();

            // Re-checked under the row lock so a payment settling concurrently cannot slip past.
            $hasPaidPayments = $booking->payments()->whereIn('status', ['paid', 'partially_refunded'])->exists();
            if ($hasPaidPayments) {
                throw ValidationException::withMessages([
                    'booking' => ['Cannot delete a booking with settled payments. Process a refund or status cancellation instead.'],
                ]);
            }

            $this->releaseRooms($booking);
            $booking->delete();
        });
    }

    /** Give the coupon redemption back so a dead booking does not eat the usage limit. */
    protected function releaseCouponUsage(Booking $booking, ?User $actor): void
    {
        if (! $booking->coupon_id) {
            return;
        }

        $coupon = Coupon::find($booking->coupon_id);
        if (! $coupon) {
            return;
        }

        $this->coupons->releaseUsage($coupon, $booking->user ?? $actor, $booking);
    }

    protected function setRoomsStatus(Booking $booking, string $status): void
    {
        $booking->loadMissing('rooms');
        foreach ($booking->rooms as $room) {
            if ($room->status === 'maintenance') {
                continue;
            }
            $room->update(['status' => $status]);
        }
    }

    protected function releaseRooms(Booking $booking): void
    {
        $booking->loadMissing('rooms');
        foreach ($booking->rooms as $room) {
            $this->releaseRoomIfUnblocked($room, (int) $booking->id);
        }
    }

    /**
     * @param  array<int, int>  $detachedRoomIds
     */
    protected function releaseDetachedRooms(int $excludingBookingId, array $detachedRoomIds): void
    {
        if ($detachedRoomIds === []) {
            return;
        }

        foreach (Room::whereIn('id', $detachedRoomIds)->get() as $room) {
            $this->releaseRoomIfUnblocked($room, $excludingBookingId);
        }
    }

    protected function releaseRoomIfUnblocked(Room $room, ?int $excludingBookingId = null): void
    {
        if ($room->status === 'maintenance') {
            return;
        }

        // Business calendar day at the resort (ICT), not the app/server UTC clock.
        $today = now(config('resort.timezone'))->startOfDay();
        $tomorrow = $today->copy()->addDay();
        $stillBlocking = false;

        $others = $room->bookings()->availabilityBlocking();
        if ($excludingBookingId) {
            $others->where('bookings.id', '!=', $excludingBookingId);
        }

        foreach ($others->get(['bookings.id', 'check_in', 'check_out']) as $other) {
            if ($this->datesOverlap($other->check_in, $other->check_out, $today, $tomorrow)) {
                $stillBlocking = true;
                break;
            }
        }

        if (! $stillBlocking) {
            // Route through housekeeping; do not release straight to available after checkout.
            $room->update(['status' => 'cleaning']);
        }
    }

    /** Price rooms at current catalogue rates, including their percentage discount. */
    protected function buildRoomPivot(array $roomIds, int $nights): array
    {
        $rooms = Room::with('roomType')->whereIn('id', $roomIds)->get()->keyBy('id');

        $pivot = [];
        foreach ($roomIds as $roomId) {
            $room = $rooms->get($roomId);
            if (! $room) {
                continue;
            }
            $pivot[$roomId] = $this->pricing->snapshotLine(
                $room->price_per_night,
                $this->pricing->resolveDiscountPercent($room),
                $nights
            );
        }

        return $pivot;
    }

    /**
     * Re-spread an existing booking over a (possibly new) night count while
     * honouring the rate and percentage that were agreed when it was created.
     * Only rooms newly added to the booking are priced at today's rates.
     */
    public function roomPivotForDateChange(array $roomIds, int $nights, Booking $booking): array
    {
        return $this->buildRoomPivotForUpdate($roomIds, $nights, $booking);
    }

    protected function buildRoomPivotForUpdate(array $roomIds, int $nights, Booking $booking): array
    {
        $existing = $booking->rooms()->get()->keyBy('id');
        $newIds = array_values(array_diff($roomIds, $existing->keys()->all()));
        $pivot = $newIds === [] ? [] : $this->buildRoomPivot($newIds, $nights);

        foreach ($roomIds as $roomId) {
            $prior = $existing->get($roomId);
            if (! $prior) {
                continue;
            }
            $pivot[$roomId] = $this->pricing->snapshotLine(
                $prior->pivot->price_per_night,
                $prior->pivot->discount_percent,
                $nights
            );
        }

        return $pivot;
    }

    /** Validate a coupon against the discounted room subtotal. */
    protected function resolveCoupon(array $data, array $pivot, bool $lockForUpdate = false): ?Coupon
    {
        $netCents = 0;
        foreach ($pivot as $row) {
            $netCents += (int) round(((float) ($row['net_subtotal'] ?? 0)) * 100);
        }

        if (! empty($data['coupon_code'])) {
            return $this->coupons->resolve(
                $data['coupon_code'],
                $netCents,
                'rooms',
                isset($data['branch_id']) ? (int) $data['branch_id'] : null,
                auth()->id(),
                $lockForUpdate
            );
        }

        if (! empty($data['coupon_id'])) {
            $coupon = $lockForUpdate
                ? $this->coupons->lockForRedemption((int) $data['coupon_id'])
                : Coupon::find($data['coupon_id']);
            if ($coupon) {
                $this->coupons->assertUsableForScope(
                    $coupon,
                    'rooms',
                    $netCents,
                    isset($data['branch_id']) ? (int) $data['branch_id'] : null,
                    auth()->id()
                );
            }

            return $coupon;
        }

        return null;
    }

    protected function couponNetCentsFromPivot(array $pivot): int
    {
        $netCents = 0;
        foreach ($pivot as $row) {
            $netCents += (int) round(((float) ($row['net_subtotal'] ?? 0)) * 100);
        }

        return $netCents;
    }

    /**
     * Only staff may override tax or service charge; guest-supplied zeros are ignored.
     *
     * @return array{tax_amount?: mixed, service_charge_amount?: mixed}
     */
    protected function chargeOverrides(array $data, ?User $actor = null): array
    {
        $user = $actor ?? auth()->user();
        if (! $user?->isAdmin()) {
            return [];
        }

        $overrides = [];
        if (array_key_exists('tax_amount', $data) && $data['tax_amount'] !== null) {
            $overrides['tax_amount'] = $data['tax_amount'];
        }
        if (array_key_exists('service_charge_amount', $data) && $data['service_charge_amount'] !== null) {
            $overrides['service_charge_amount'] = $data['service_charge_amount'];
        }

        return $overrides;
    }

    protected function syncBalance(Booking $booking): void
    {
        app(FolioService::class)->recalculateAndPersistBalance($booking);
    }

    protected function logStatus(Booking $booking, string $newStatus, ?int $userId, ?string $oldStatus = null, ?string $note = null): void
    {
        BookingStatusLog::create([
            'booking_id' => $booking->id,
            'old_status' => $oldStatus,
            'new_status' => $newStatus,
            // System-driven transitions (queue, scheduler, remediation) have no actor;
            // the column is NOT NULL, so attribute them to the booking owner.
            'changed_by' => $userId ?? $booking->user_id,
            'note' => $note,
        ]);
    }
}
