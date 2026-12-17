<?php

namespace App\Http\Controllers\Api\Payment;

use App\Http\Controllers\Controller;
use App\Models\Booking;
use App\Models\FoodOrder;
use App\Models\Payment;
use App\Services\BookingService;
use App\Services\CardPayWayPaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CardPayWayPaymentController extends Controller
{
    public function __construct(
        protected CardPayWayPaymentService $payway,
        protected BookingService $bookings,
    ) {}

    public function storeBookingCheckout(Request $request, Booking $booking): JsonResponse
    {
        $this->bookings->assertAccessible($booking, $request->user());

        $validated = $request->validate([
            'client_request_id' => 'nullable|string|max:128',
            'return_url' => 'nullable|url|max:500',
            'cancel_url' => 'nullable|url|max:500',
        ]);

        $payload = $this->payway->createBookingCheckout(
            $booking,
            $request->user(),
            $validated['client_request_id'] ?? null,
            $validated['return_url'] ?? null,
            $validated['cancel_url'] ?? null,
        );

        return response()->json(['data' => $payload], 201);
    }

    public function storeFoodCheckout(Request $request, FoodOrder $foodOrder): JsonResponse
    {
        $this->authorize('view', $foodOrder);

        if ((int) $foodOrder->user_id !== (int) $request->user()->id) {
            abort(403, 'You cannot pay for this order.');
        }

        $validated = $request->validate([
            'client_request_id' => 'nullable|string|max:128',
            'return_url' => 'nullable|url|max:500',
            'cancel_url' => 'nullable|url|max:500',
        ]);

        $payload = $this->payway->createFoodCheckout(
            $foodOrder,
            $request->user(),
            $validated['client_request_id'] ?? null,
            $validated['return_url'] ?? null,
            $validated['cancel_url'] ?? null,
        );

        return response()->json(['data' => $payload], 201);
    }

    public function sync(Request $request, Payment $payment): JsonResponse
    {
        $result = $this->payway->syncTransaction($payment, $request->user());

        return response()->json([
            'status' => $result['status'],
            'paid' => $result['paid'],
            'message' => $result['message'],
            'data' => $result['payment'] ?? null,
        ]);
    }
}