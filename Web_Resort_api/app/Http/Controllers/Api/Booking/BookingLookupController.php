<?php

namespace App\Http\Controllers\Api\Booking;

use App\Http\Controllers\Controller;
use App\Models\Booking;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * Public (unauthenticated) reservation lookup for the guest website.
 * Requires booking reference + email or phone that matches the reservation owner.
 */
class BookingLookupController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'booking_code' => 'required|string|max:64',
            'contact' => 'required|string|max:255',
        ]);

        $code = strtoupper(ltrim(trim($data['booking_code']), '#'));
        $contact = trim($data['contact']);

        $booking = Booking::query()
            ->with([
                'user:id,name,email,phone',
                'branch:id,name,city,province',
                'rooms:id,room_number,room_type_id',
                'rooms.roomType:id,name',
            ])
            ->whereRaw('UPPER(booking_code) = ?', [$code])
            ->first();

        if (! $booking || ! $this->contactMatches($booking, $contact)) {
            throw ValidationException::withMessages([
                'booking_code' => ['We could not find a reservation matching those details.'],
            ]);
        }

        return response()->json(['data' => $this->publicPayload($booking)]);
    }

    protected function contactMatches(Booking $booking, string $contact): bool
    {
        $user = $booking->user;
        if (! $user) {
            return false;
        }

        if (str_contains($contact, '@')) {
            return strcasecmp((string) $user->email, $contact) === 0;
        }

        $needle = preg_replace('/\D+/', '', $contact) ?: '';
        $haystack = preg_replace('/\D+/', '', (string) $user->phone) ?: '';

        if ($needle === '' || $haystack === '') {
            return false;
        }

        // Accept exact match, trailing local number, or KH local "0…" vs "+855…".
        if ($haystack === $needle
            || str_ends_with($haystack, $needle)
            || str_ends_with($needle, $haystack)) {
            return true;
        }

        $normalizeLocal = static function (string $digits): string {
            if (str_starts_with($digits, '855')) {
                return substr($digits, 3);
            }
            if (str_starts_with($digits, '0')) {
                return ltrim($digits, '0');
            }

            return $digits;
        };

        $localNeedle = $normalizeLocal($needle);
        $localHaystack = $normalizeLocal($haystack);

        return $localNeedle !== ''
            && $localHaystack !== ''
            && ($localNeedle === $localHaystack
                || str_ends_with($localHaystack, $localNeedle)
                || str_ends_with($localNeedle, $localHaystack));
    }

    /**
     * @return array<string, mixed>
     */
    protected function publicPayload(Booking $booking): array
    {
        $rooms = $booking->rooms->map(function ($room) {
            return [
                'room_number' => $room->room_number,
                'room_type' => $room->roomType?->name,
            ];
        })->values()->all();

        return [
            'booking_code' => $booking->booking_code,
            'status' => $booking->status,
            'payment_status' => $booking->payment_status,
            'check_in' => $booking->check_in?->toDateString(),
            'check_out' => $booking->check_out?->toDateString(),
            'nights' => (int) ($booking->nights ?? 0),
            'adults' => (int) ($booking->adults ?? 0),
            'children' => (int) ($booking->children ?? 0),
            'branch' => [
                'id' => $booking->branch_id,
                'name' => $booking->branch?->name,
                'city' => $booking->branch?->city,
                'province' => $booking->branch?->province,
            ],
            'rooms' => $rooms,
            'guest_name' => $booking->user?->name,
            'total_amount' => (float) $booking->total_amount,
            'balance_due' => (float) $booking->balance_due,
            'hold_expires_at' => $booking->hold_expires_at?->toIso8601String(),
            'checkout_hold_expired' => (bool) $booking->checkout_hold_expired,
        ];
    }
}
