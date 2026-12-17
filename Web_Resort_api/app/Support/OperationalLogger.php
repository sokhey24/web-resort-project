<?php

namespace App\Support;

use App\Exceptions\RoomUnavailableException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Structured operational logs for booking and payment flows (Phase 9).
 * Never pass tokens, passwords, or full payment credentials into $details.
 */
class OperationalLogger
{
    public const DOMAIN_BOOKING = 'booking';

    public const DOMAIN_PAYMENT = 'payment';

    public static function correlationId(?Request $request = null): ?string
    {
        $request ??= request();
        if (! $request) {
            return null;
        }

        $id = $request->attributes->get('correlation_id');

        return is_string($id) && $id !== '' ? $id : null;
    }

    public static function isBookingOperationalRoute(Request $request): bool
    {
        if (! ($request->is('api/*') || $request->expectsJson())) {
            return false;
        }

        $path = '/'.trim($request->path(), '/');

        if (! str_starts_with($path, '/api/')) {
            return false;
        }

        if (preg_match('#/bookings/\d+/(khqr|stripe|folio|release-hold|status)#', $path)) {
            return false;
        }

        return str_contains($path, '/bookings')
            || str_contains($path, '/booking/quote')
            || str_contains($path, '/booking-quote');
    }

    /**
     * @param  array<string, array<int, string>>  $errors
     */
    public static function categorizeBookingValidationErrors(array $errors): string
    {
        $fields = array_keys($errors);

        foreach (['availability', 'room_ids'] as $field) {
            if (in_array($field, $fields, true)) {
                return $field === 'availability' ? 'availability_conflict' : 'room_inventory';
            }
        }

        $map = [
            'resort_id' => 'resort_scope',
            'branch_id' => 'branch_scope',
            'check_in' => 'stay_dates',
            'check_out' => 'stay_dates',
            'adults' => 'guest_capacity',
            'children' => 'guest_capacity',
            'coupon_code' => 'coupon',
            'coupon_id' => 'coupon',
            'payment_channel' => 'payment_channel',
            'user_id' => 'business_rule',
            'status' => 'business_rule',
            'booking_id' => 'business_rule',
        ];

        foreach ($fields as $field) {
            if (isset($map[$field])) {
                return $map[$field];
            }
        }

        return 'form_validation';
    }

    /**
     * @return array<string, mixed>
     */
    public static function safeBookingPayloadFromRequest(Request $request): array
    {
        $payload = [];
        $input = $request->all();

        if (isset($input['resort_id']) && is_numeric($input['resort_id'])) {
            $payload['resort_id'] = (int) $input['resort_id'];
        }
        if (isset($input['branch_id']) && is_numeric($input['branch_id'])) {
            $payload['branch_id'] = (int) $input['branch_id'];
        }
        if (isset($input['room_ids']) && is_array($input['room_ids'])) {
            $payload['room_ids'] = array_values(array_map('intval', array_filter($input['room_ids'], 'is_numeric')));
        }
        foreach (['check_in', 'check_out', 'source', 'payment_channel'] as $key) {
            if (! empty($input[$key]) && is_string($input[$key])) {
                $payload[$key] = mb_substr($input[$key], 0, 64);
            }
        }
        foreach (['adults', 'children'] as $key) {
            if (isset($input[$key]) && is_numeric($input[$key])) {
                $payload[$key] = (int) $input[$key];
            }
        }
        if (! empty($input['coupon_code']) && is_string($input['coupon_code'])) {
            $payload['coupon_code'] = mb_substr($input['coupon_code'], 0, 50);
        }

        $routeBooking = $request->route('booking');
        if ($routeBooking !== null) {
            $payload['booking_id'] = is_object($routeBooking) ? (int) $routeBooking->id : (int) $routeBooking;
        }

        $user = $request->user();
        if ($user) {
            $payload['user_id'] = (int) $user->id;
        }

        return $payload;
    }

    /**
     * @param  array<string, mixed>  $context
     */
    public static function log(string $level, string $message, string $domain, string $event, array $context = []): void
    {
        $envelope = array_filter([
            'domain' => $domain,
            'event' => $event,
            'correlation_id' => self::correlationId(),
        ] + $context);

        Log::log($level, $message, $envelope);
    }

    public static function logBookingValidationFailure(Request $request, ValidationException $exception): void
    {
        if (! self::isBookingOperationalRoute($request)) {
            return;
        }

        $errors = $exception->errors();
        $fields = array_keys($errors);

        self::log('info', 'Booking validation rejected', self::DOMAIN_BOOKING, 'validation_failed', [
            'failure_category' => self::categorizeBookingValidationErrors($errors),
            'http_status' => $exception->status,
            'validation_fields' => $fields,
            'route' => $request->path(),
            'method' => $request->method(),
        ] + self::safeBookingPayloadFromRequest($request));
    }

    public static function logBookingAvailabilityConflict(Request $request, RoomUnavailableException $exception): void
    {
        if (! self::isBookingOperationalRoute($request)) {
            return;
        }

        $failureCategory = $exception->status === 409 ? 'concurrent_booking' : 'availability_conflict';
        $unavailableIds = array_values(array_map(
            static fn (array $row) => (int) ($row['room_id'] ?? $row['id'] ?? 0),
            $exception->unavailableRooms
        ));
        $unavailableIds = array_values(array_filter($unavailableIds, static fn (int $id) => $id > 0));

        self::log(
            $exception->status === 409 ? 'warning' : 'info',
            'Booking availability conflict',
            self::DOMAIN_BOOKING,
            'availability_conflict',
            [
                'failure_category' => $failureCategory,
                'http_status' => $exception->status,
                'unavailable_room_ids' => $unavailableIds,
                'route' => $request->path(),
                'method' => $request->method(),
            ] + self::safeBookingPayloadFromRequest($request)
        );
    }

    /**
     * @param  array<string, mixed>  $context
     * @return array<string, mixed>
     */
    public static function paymentContext(array $context): array
    {
        return array_filter([
            'domain' => self::DOMAIN_PAYMENT,
            'correlation_id' => self::correlationId(),
        ] + $context);
    }
}