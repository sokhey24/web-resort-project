<?php

namespace App\Http\Controllers\Api\Booking;

use App\Http\Controllers\Controller;
use App\Http\Requests\Booking\BookingQuoteRequest;
use App\Models\Room;
use App\Services\BookingService;
use App\Services\CouponService;
use App\Services\PricingService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Validation\ValidationException;

/**
 * Authoritative pricing pre-check. The guest site calls this before showing a
 * total and again is re-priced on booking creation, so a tampered quote can
 * never become a booking.
 */
class BookingQuoteController extends Controller
{
    public function __construct(
        protected BookingService $bookings,
        protected PricingService $pricing,
        protected CouponService $coupons,
    ) {}

    public function store(BookingQuoteRequest $request): JsonResponse
    {
        $data = $request->validated();

        $checkIn = Carbon::parse($data['check_in'])->startOfDay();
        $checkOut = Carbon::parse($data['check_out'])->startOfDay();
        $nights = max(1, (int) $checkIn->diffInDays($checkOut));

        $roomIds = array_values(array_unique(array_map('intval', $data['room_ids'])));
        $selection = $this->bookings->resolveBookingRoomSelection(
            $roomIds,
            null,
            ! empty($data['branch_id']) ? (int) $data['branch_id'] : null,
        );
        $rooms = $selection['rooms'];
        $branchId = $selection['branch_id'];

        $this->assertOccupancyFits($rooms, (int) ($data['adults'] ?? 1), (int) ($data['children'] ?? 0));

        $ignoreBookingId = isset($data['exclude_booking_id']) ? (int) $data['exclude_booking_id'] : null;

        // Same availability rules the booking itself will enforce.
        $this->bookings->assertRoomsAvailable($roomIds, $checkIn, $checkOut, $ignoreBookingId);

        $coupon = null;
        if (! empty($data['coupon_code'])) {
            $netCents = 0;
            foreach ($rooms as $room) {
                $netCents += (int) round(((float) $this->pricing->roomLine($room, $nights)['net_subtotal']) * 100);
            }
            $coupon = $this->coupons->resolve(
                $data['coupon_code'],
                $netCents,
                'rooms',
                $branchId,
                $request->user()?->id
            );
        }

        $quoteOptions = ['coupon' => $coupon] + $this->staffChargeOverrides($data, $request->user());

        $quote = $this->pricing->quoteStay($rooms, $nights, $quoteOptions);

        return response()->json([
            'data' => $quote + [
                'resort_id' => $selection['resort_id'],
                'branch_id' => $branchId,
                'check_in' => $checkIn->toDateString(),
                'check_out' => $checkOut->toDateString(),
                'adults' => (int) ($data['adults'] ?? 1),
                'children' => (int) ($data['children'] ?? 0),
                'currency' => 'USD',
                'tax_rate' => $quote['effective_tax_rate'] ?? $this->pricing->taxRate(),
                'service_charge_rate' => $quote['effective_service_charge_rate'] ?? $this->pricing->serviceChargeRate(),
            ],
        ]);
    }

    /**
     * @return array{tax_amount?: mixed, service_charge_amount?: mixed}
     */
    protected function staffChargeOverrides(array $data, $user): array
    {
        if (! $user || $user->isGuestAccount()) {
            return [];
        }
        if (! $user->isAdmin()) {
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

    protected function assertOccupancyFits($rooms, int $adults, int $children): void
    {
        $capacity = $rooms->sum(fn (Room $room) => (int) ($room->roomType->max_occupancy ?? 0));

        if ($capacity > 0 && ($adults + $children) > $capacity) {
            throw ValidationException::withMessages([
                'adults' => ["The selected room(s) sleep up to {$capacity} guest(s)."],
            ]);
        }
    }
}
