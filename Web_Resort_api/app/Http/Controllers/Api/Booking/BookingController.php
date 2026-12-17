<?php

namespace App\Http\Controllers\Api\Booking;

use App\Http\Controllers\Controller;
use App\Http\Requests\Booking\BookingQuoteRequest;
use App\Http\Requests\Booking\StoreBookingRequest;
use App\Models\Booking;
use App\Services\BookingService;
use App\Services\ReviewService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class BookingController extends Controller
{
    public function __construct(protected BookingService $service) {}

    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'page' => 'sometimes|integer|min:1',
            'per_page' => 'sometimes|integer|min:1|max:200',
            'search' => 'nullable|string|max:255',
            'sort_by' => 'nullable|in:total_amount,check_in,check_out,status,created_at',
            'sort_dir' => 'nullable|in:asc,desc',
            'stay_from' => 'nullable|date',
            'stay_to' => 'nullable|date|after_or_equal:stay_from',
            'created_on' => 'nullable|date',
            'checkin_on' => 'nullable|date',
            'checkin_month' => 'nullable|integer|min:1|max:12',
            'checkin_year' => 'nullable|integer|min:2000|max:2100',
            'checkout_on' => 'nullable|date',
            'checkout_month' => 'nullable|integer|min:1|max:12',
            'checkout_year' => 'nullable|integer|min:2000|max:2100',
            'date_from' => 'nullable|date',
            'date_to' => 'nullable|date|after_or_equal:date_from',
            'resort_id' => 'nullable|integer|exists:resorts,id',
        ]);

        $resortTz = (string) config('resort.timezone', 'Asia/Phnom_Penh');
        $resortToday = Carbon::now($resortTz)->toDateString();

        $q = Booking::with(['user', 'branch', 'rooms.roomType', 'rooms.branch', 'rooms.images', 'resort', 'coupon', 'payment', 'payments', 'invoice']);
        $this->service->applyResortScope($q, $request->user());

        // Audit: when the reservation row was created (not stay dates).
        if ($request->filled('created_on')) {
            $q->whereDate('created_at', $request->query('created_on'));
        } elseif ($date = $request->query('date')) {
            $q->whereDate('created_at', $date);
        } elseif ($month = $request->query('month')) {
            $q->whereMonth('created_at', $month)
                ->whereYear('created_at', $request->query('year', Carbon::now($resortTz)->year));
        } elseif ($year = $request->query('year')) {
            $q->whereYear('created_at', $year);
        }

        if ($request->filled('date_from')) {
            $q->whereDate('created_at', '>=', $request->query('date_from'));
        }
        if ($request->filled('date_to')) {
            $q->whereDate('created_at', '<=', $request->query('date_to'));
        }
        if ($request->filled('resort_id')) {
            $q->where('resort_id', (int) $request->query('resort_id'));
        }

        if ($status = $request->query('status')) {
            $q->where('status', $status);
        }

        if ($request->boolean('has_balance')) {
            $q->where('balance_due', '>', 0.009);
        }

        if ($request->filled('payment_status')) {
            $tokens = array_filter(array_map(
                static fn ($s) => strtolower(trim($s)),
                explode(',', (string) $request->query('payment_status'))
            ));
            $wantUnpaid = in_array('unpaid', $tokens, true);
            $wantPartial = in_array('partial', $tokens, true)
                || in_array('partially_paid', $tokens, true);

            if ($wantUnpaid || $wantPartial) {
                $q->where(function ($q) use ($wantUnpaid, $wantPartial) {
                    if ($wantUnpaid) {
                        $q->orWhere(function ($q) {
                            $q->where('balance_due', '>', 0.009)
                                ->where('deposit_amount', '<=', 0.009);
                        });
                    }
                    if ($wantPartial) {
                        $q->orWhere(function ($q) {
                            $q->where('balance_due', '>', 0.009)
                                ->where('deposit_amount', '>', 0.009);
                        });
                    }
                });
            }
        }

        if ($request->filled('stay_from') && $request->filled('stay_to')) {
            $stayFromUtc = Carbon::parse($request->query('stay_from'), $resortTz)->startOfDay()->setTimezone('UTC');
            $stayToUtc = Carbon::parse($request->query('stay_to'), $resortTz)->endOfDay()->setTimezone('UTC');
            $q->whereNotIn('status', ['cancelled'])
                ->where(function ($sub) use ($stayFromUtc, $stayToUtc) {
                    $sub->where('check_in', '<=', $stayToUtc)
                        ->where('check_out', '>=', $stayFromUtc);
                });
        }

        app(\App\Services\BranchAccessService::class)->applyBookingBranchScope(
            $q,
            $request->user(),
            $request->filled('branch_id') ? (int) $request->query('branch_id') : null
        );

        $filter = $request->query('filter');

        $applyCheckinDesk = $filter === 'checkin_today'
            || $request->filled('checkin_on')
            || $request->filled('checkin_month')
            || $request->filled('checkin_year');

        if ($applyCheckinDesk) {
            if ($request->filled('checkin_month')) {
                $targetYear = (int) $request->input('checkin_year', Carbon::now($resortTz)->year);
                $month = (int) $request->input('checkin_month');
                $startUtc = Carbon::create($targetYear, $month, 1, 0, 0, 0, $resortTz)->startOfMonth()->setTimezone('UTC');
                $endUtc = Carbon::create($targetYear, $month, 1, 0, 0, 0, $resortTz)->endOfMonth()->setTimezone('UTC');
                $q->whereBetween('check_in', [$startUtc, $endUtc]);
            } elseif ($request->filled('checkin_year')) {
                $targetYear = (int) $request->input('checkin_year');
                $startUtc = Carbon::create($targetYear, 1, 1, 0, 0, 0, $resortTz)->startOfYear()->setTimezone('UTC');
                $endUtc = Carbon::create($targetYear, 1, 1, 0, 0, 0, $resortTz)->endOfYear()->setTimezone('UTC');
                $q->whereBetween('check_in', [$startUtc, $endUtc]);
            } else {
                $targetDate = $request->input('checkin_on', $resortToday);
                $startUtc = Carbon::parse($targetDate, $resortTz)->startOfDay()->setTimezone('UTC');
                $endUtc = Carbon::parse($targetDate, $resortTz)->endOfDay()->setTimezone('UTC');
                $q->whereBetween('check_in', [$startUtc, $endUtc]);
            }
            $q->whereIn('status', ['pending', 'confirmed', 'checked_in']);
        }

        $applyCheckoutDesk = $filter === 'checkout_today'
            || $request->filled('checkout_on')
            || $request->filled('checkout_month')
            || $request->filled('checkout_year');

        if ($applyCheckoutDesk) {
            if ($request->filled('checkout_month')) {
                $targetYear = (int) $request->input('checkout_year', Carbon::now($resortTz)->year);
                $month = (int) $request->input('checkout_month');
                $startUtc = Carbon::create($targetYear, $month, 1, 0, 0, 0, $resortTz)->startOfMonth()->setTimezone('UTC');
                $endUtc = Carbon::create($targetYear, $month, 1, 0, 0, 0, $resortTz)->endOfMonth()->setTimezone('UTC');
            } elseif ($request->filled('checkout_year')) {
                $targetYear = (int) $request->input('checkout_year');
                $startUtc = Carbon::create($targetYear, 1, 1, 0, 0, 0, $resortTz)->startOfYear()->setTimezone('UTC');
                $endUtc = Carbon::create($targetYear, 1, 1, 0, 0, 0, $resortTz)->endOfYear()->setTimezone('UTC');
            } else {
                $targetDate = $request->input('checkout_on', $resortToday);
                $startUtc = Carbon::parse($targetDate, $resortTz)->startOfDay()->setTimezone('UTC');
                $endUtc = Carbon::parse($targetDate, $resortTz)->endOfDay()->setTimezone('UTC');
            }

            $q->where(function ($outer) use ($startUtc, $endUtc) {
                $outer->where(function ($q) use ($startUtc, $endUtc) {
                    $q->where('status', 'checked_in')
                        ->whereBetween('check_out', [$startUtc, $endUtc]);
                })->orWhere(function ($q) use ($startUtc, $endUtc) {
                    $q->whereIn('status', ['checked_out', 'completed'])
                        ->where(function ($sub) use ($startUtc, $endUtc) {
                            $sub->whereBetween('checked_out_at', [$startUtc, $endUtc])
                                ->orWhereBetween('completed_at', [$startUtc, $endUtc])
                                ->orWhereBetween('check_out', [$startUtc, $endUtc]);
                        });
                });
            });
        } elseif ($filter === 'in_house') {
            $endOfTodayUtc = Carbon::parse($resortToday, $resortTz)->endOfDay()->setTimezone('UTC');
            $q->where('status', 'checked_in')
                ->where('check_out', '>', $endOfTodayUtc);
        }

        $search = trim((string) $request->input('search', ''));
        if ($search !== '') {
            $like = '%'.$search.'%';
            $q->where(function ($q) use ($like) {
                $q->where('booking_code', 'like', $like)
                    ->orWhereHas('user', function ($u) use ($like) {
                        $u->where('name', 'like', $like)->orWhere('email', 'like', $like);
                    });
            });
        }

        $defaultPerPage = $request->query('filter') ? 100 : 15;
        $perPage = min(100, max(1, (int) $request->input('per_page', $defaultPerPage)));
        $sortBy = $request->query('sort_by');
        $sortDir = strtolower((string) $request->query('sort_dir', 'desc')) === 'asc' ? 'asc' : 'desc';
        $sortable = ['total_amount', 'check_in', 'check_out', 'status', 'created_at'];
        if ($sortBy && in_array($sortBy, $sortable, true)) {
            $q->orderBy($sortBy, $sortDir);
        } else {
            $q->latest();
        }
        $paginator = $q->paginate($perPage);
        $this->attachReviewEligibility($paginator->getCollection(), $request->user());

        return response()->json($paginator->toArray());
    }

    public function quote(BookingQuoteRequest $request, BookingQuoteController $quotes): JsonResponse
    {
        return $quotes->store($request);
    }

    public function show(Request $request, Booking $booking): JsonResponse
    {
        $this->authorize('view', $booking);
        $this->service->assertAccessible($booking, $request->user());

        $booking->load([
            'user', 'branch', 'rooms.roomType', 'rooms.branch', 'rooms.images', 'resort', 'coupon',
            'payment', 'payments', 'invoice', 'statusLogs', 'dateChanges.changedBy',
        ]);
        $this->attachReviewEligibility(collect([$booking]), $request->user());

        return response()->json($booking);
    }

    public function indexPendingCheckout(Request $request): JsonResponse
    {
        $user = $request->user();
        if (! $user?->isGuestAccount()) {
            return response()->json(['data' => []]);
        }

        $rows = $this->service->pendingWebsiteCheckoutsForUser($user);

        return response()->json([
            'data' => $this->service->serializePendingCheckoutRows($rows),
        ]);
    }

    public function abandonPendingCheckout(Request $request): JsonResponse
    {
        $user = $request->user();
        if (! $user?->isGuestAccount()) {
            abort(403, 'Only guest accounts can abandon website checkout holds.');
        }

        $validated = $request->validate([
            'booking_id' => 'nullable|integer|exists:bookings,id',
            'except_booking_id' => 'nullable|integer|exists:bookings,id',
            'cancellation_reason' => 'nullable|string|max:500',
        ]);

        $reason = $validated['cancellation_reason']
            ?? 'Guest released checkout hold to change selection or payment method.';

        $released = [];

        if (! empty($validated['booking_id'])) {
            $booking = Booking::findOrFail((int) $validated['booking_id']);
            $this->authorize('update', $booking);
            $this->service->abandonGuestWebsiteCheckout($booking, $user, $reason);
            $released[] = (int) $booking->id;

            return response()->json(['data' => ['released_booking_ids' => $released]]);
        }

        $exceptId = isset($validated['except_booking_id']) ? (int) $validated['except_booking_id'] : null;
        foreach ($this->service->pendingWebsiteCheckoutsForUser($user) as $booking) {
            if ($exceptId !== null && (int) $booking->id === $exceptId) {
                continue;
            }
            $this->service->abandonGuestWebsiteCheckout($booking, $user, $reason);
            $released[] = (int) $booking->id;
        }

        return response()->json(['data' => ['released_booking_ids' => $released]]);
    }

    public function store(StoreBookingRequest $request): JsonResponse
    {
        $data = $request->validated();

        $resortTz = config('resort.timezone', 'Asia/Phnom_Penh');
        if (isset($data['check_in'])) {
            $data['check_in'] = Carbon::parse($data['check_in'], $resortTz)->setTimezone('UTC');
        }
        if (isset($data['check_out'])) {
            $data['check_out'] = Carbon::parse($data['check_out'], $resortTz)->setTimezone('UTC');
        }

        $user = $request->user();
        if ($user?->isGuestAccount()) {
            unset($data['user_id'], $data['tax_amount'], $data['service_charge_amount']);
        }

        $this->assertResortAccess((int) $data['resort_id'], $request->user());

        $booking = $this->service->createBooking($data, $request->user());

        return response()->json(['data' => $booking->load(['user', 'branch', 'rooms.roomType', 'rooms.branch', 'rooms.images', 'resort', 'coupon', 'payment', 'payments', 'invoice'])], 201);
    }

    public function update(Request $request, Booking $booking): JsonResponse
    {
        $this->authorize('update', $booking);
        $this->service->assertAccessible($booking, $request->user());

        $data = $request->validate([
            'user_id' => 'sometimes|exists:users,id',
            'resort_id' => 'sometimes|exists:resorts,id',
            'coupon_id' => 'nullable|exists:coupons,id',
            'adults' => 'nullable|integer|min:1',
            'children' => 'nullable|integer|min:0',
            'coupon_code' => 'nullable|string|max:50',
            'tax_amount' => 'nullable|numeric|min:0',
            'service_charge_amount' => 'nullable|numeric|min:0',
            'check_in' => 'sometimes|date',
            'check_out' => 'sometimes|date',
            'status' => 'sometimes|in:pending,confirmed,checked_in,checked_out,cancelled,completed',
            'cancellation_reason' => 'nullable|string|max:500',
            'special_requests' => 'nullable|string',
            'room_ids' => 'nullable|array',
            'room_ids.*' => 'exists:rooms,id',
        ]);

        $user = $request->user();
        if ($user?->isGuestAccount()) {
            // Stay dates, rooms and party size change price and inventory, so guests must go through
            // the quoted, eligibility-checked reschedule flow instead of a free-form update.
            $restricted = array_values(array_filter(
                ['check_in', 'check_out', 'room_ids', 'adults', 'children'],
                fn (string $field) => array_key_exists($field, $data)
            ));
            if ($restricted !== []) {
                $errors = [];
                foreach ($restricted as $field) {
                    $errors[$field] = ['Guests cannot change this directly. Use POST /customer/bookings/{booking}/reschedule to change stay dates, or contact the resort.'];
                }
                throw ValidationException::withMessages($errors);
            }

            if (isset($data['status']) && $data['status'] !== 'cancelled') {
                throw ValidationException::withMessages([
                    'status' => ['Guests may only cancel their own reservations.'],
                ]);
            }

            // Whitelist: guests may only edit special requests or cancel.
            $data = array_intersect_key($data, array_flip(['special_requests', 'status', 'cancellation_reason']));
        }

        if (isset($data['resort_id'])) {
            $this->assertResortAccess((int) $data['resort_id'], $request->user());
        }

        $booking = $this->service->updateBooking($booking, $data, $request->user());

        return response()->json(['data' => $booking->load(['user', 'rooms.roomType', 'rooms.branch', 'rooms.images', 'resort', 'coupon', 'payment', 'payments', 'invoice'])]);
    }

    public function destroy(Request $request, Booking $booking): JsonResponse
    {
        $this->authorize('delete', $booking);
        $this->service->assertAccessible($booking, $request->user());
        $this->service->deleteBooking($booking);

        return response()->json(null, 204);
    }

    public function releaseHold(Request $request, Booking $booking): JsonResponse
    {
        $this->authorize('update', $booking);
        $this->service->assertAccessible($booking, $request->user());
        $booking = $this->service->releaseCheckoutHold($booking, $request->user());

        return response()->json(['data' => $booking]);
    }

    protected function attachReviewEligibility($bookings, $user): void
    {
        if (! $user?->isGuestAccount()) {
            return;
        }

        $reviews = app(ReviewService::class);
        foreach ($bookings as $booking) {
            $booking->setAttribute(
                'review_eligibility',
                $reviews->bookingReviewEligibility($booking, $user)
            );
        }
    }

    protected function assertResortAccess(int $resortId, $user): void
    {
        if (! $user) {
            return;
        }
        // Website customers have no resort_staff assignment; they may book any public resort.
        if ($user->isGuestAccount()) {
            return;
        }
        try {
            app(\App\Services\ResortAccessService::class)->assertResortAccessible($user, $resortId);
        } catch (\Symfony\Component\HttpKernel\Exception\HttpException $e) {
            throw ValidationException::withMessages(['resort_id' => ['This resort is not assigned to you.']]);
        }
    }
}
