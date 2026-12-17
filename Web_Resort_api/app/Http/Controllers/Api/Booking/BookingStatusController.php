<?php

namespace App\Http\Controllers\Api\Booking;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\Booking;
use App\Services\BookingService;
use App\Services\FolioService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class BookingStatusController extends Controller
{
    public function __construct(protected BookingService $service) {}

    public function index(Request $request, Booking $booking): JsonResponse
    {
        $this->service->assertAccessible($booking, $request->user());

        return response()->json($booking->statusLogs()->latest()->get());
    }

    public function update(Request $request, Booking $booking): JsonResponse
    {
        $this->service->assertAccessible($booking, $request->user());
        $request->validate([
            'status' => 'required|in:pending,confirmed,checked_in,checked_out,cancelled,completed',
            'cancellation_reason' => 'nullable|string|max:500',
            'allow_credit_override' => 'sometimes|boolean',
            'override_reason' => 'nullable|string|max:500',
        ]);

        $actor = $request->user();
        $targetStatus = $request->input('status');
        $balanceAtGate = null;
        $creditOverrideAuthorized = false;
        $overrideReason = null;
        $creditOverrideRequested = $request->boolean('allow_credit_override');

        if (in_array($targetStatus, ['checked_out', 'completed'], true)) {
            $booking->loadMissing(['payments', 'guestFolio.charges']);
            app(FolioService::class)->recalculateAndPersistBalance($booking);
            $booking->refresh();
            $balanceAtGate = (float) $booking->balance_due;

            if ($balanceAtGate > 0.009) {
                $canOverride = $actor->canAuthorizeBalanceOverride();
                if ($creditOverrideRequested && $canOverride) {
                    $creditOverrideAuthorized = true;
                    $overrideReason = $request->input('override_reason', 'Corporate / City Ledger checkout');
                } else {
                    return response()->json([
                        'error' => 'OUTSTANDING_BALANCE',
                        'message' => sprintf(
                            'Unpaid balance of $%.2f must be settled before checkout.',
                            $balanceAtGate
                        ),
                        'balance_due' => $balanceAtGate,
                    ], 422);
                }
            }
        }

        $fromStatus = $booking->status;

        $cancellationReason = $request->input('cancellation_reason');

        $booking = $this->service->transitionStatus(
            $booking,
            $targetStatus,
            $actor,
            $cancellationReason,
            $creditOverrideAuthorized
        );

        if ($targetStatus === 'cancelled') {
            ActivityLog::create([
                'user_id' => $actor->id,
                'action' => 'booking.cancelled',
                'model_type' => Booking::class,
                'model_id' => $booking->id,
                'description' => sprintf(
                    '%s cancelled booking %s (was %s)',
                    $actor->name,
                    $booking->booking_code,
                    $fromStatus
                ),
                'changes' => [
                    'from_status' => $fromStatus,
                    'to_status' => 'cancelled',
                    'cancellation_reason' => $cancellationReason,
                    'cancelled_by' => $actor->id,
                ],
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
            ]);
        }

        if (in_array($targetStatus, ['checked_out', 'completed'], true)) {
            $finalBalance = (float) $booking->balance_due;
            $description = $creditOverrideAuthorized
                ? sprintf(
                    '%s authorized %s for booking %s with manager credit override (balance $%.2f): %s',
                    $actor->name,
                    $targetStatus,
                    $booking->booking_code,
                    $balanceAtGate,
                    $overrideReason
                )
                : sprintf(
                    '%s authorized %s for booking %s (folio settled, balance $%.2f)',
                    $actor->name,
                    $targetStatus,
                    $booking->booking_code,
                    $finalBalance
                );

            ActivityLog::create([
                'user_id' => $actor->id,
                'action' => $creditOverrideAuthorized ? 'booking.departure_credit_override' : 'booking.departure_authorized',
                'model_type' => Booking::class,
                'model_id' => $booking->id,
                'description' => $description,
                'changes' => [
                    'from_status' => $fromStatus,
                    'to_status' => $targetStatus,
                    'balance_at_gate' => $balanceAtGate,
                    'balance_due_final' => $finalBalance,
                    'credit_override' => $creditOverrideAuthorized,
                    'override_reason' => $overrideReason,
                    'authorized_by' => $creditOverrideAuthorized ? $actor->id : null,
                    'unpaid_balance' => $creditOverrideAuthorized ? $balanceAtGate : null,
                ],
                'ip_address' => $request->ip(),
                'user_agent' => $request->userAgent(),
            ]);
        }

        return response()->json(['data' => $booking->load(['user', 'rooms.roomType', 'resort', 'payment', 'payments', 'invoice'])]);
    }
}