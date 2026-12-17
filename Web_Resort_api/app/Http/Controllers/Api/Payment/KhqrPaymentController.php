<?php

namespace App\Http\Controllers\Api\Payment;

use App\Http\Controllers\Controller;
use App\Models\Booking;
use App\Models\Payment;
use App\Services\BookingService;
use App\Services\KhqrQrImageService;
use App\Services\PaymentReceiptService;
use App\Services\PaymentService;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class KhqrPaymentController extends Controller
{
    public function __construct(
        protected PaymentService $payments,
        protected BookingService $bookings,
        protected PaymentReceiptService $receipts,
        protected KhqrQrImageService $khqrImages,
    ) {}

    public function store(Request $request, Booking $booking): JsonResponse
    {
        $this->bookings->assertAccessible($booking, $request->user());

        $validated = $request->validate([
            'gateway' => 'nullable|in:aba-khqr,acleda-khqr',
        ]);

        try {
            $payment = $this->payments->initiateKhqr(
                $booking,
                $request->user(),
                $validated['gateway'] ?? 'aba-khqr'
            );

            $booking->refresh();

            $seconds = $booking->hold_expires_at
                ? max(0, (int) now()->diffInSeconds($booking->hold_expires_at, false))
                : ($payment->expires_at
                    ? max(0, (int) now()->diffInSeconds($payment->expires_at, false))
                    : $this->bookings->checkoutHoldSeconds());

            $qrPayload = (string) $payment->qr_payload;
            $qrSvg = $qrPayload !== '' ? $this->khqrImages->svg($qrPayload) : '';
        } catch (ValidationException|HttpExceptionInterface|ModelNotFoundException|AuthorizationException $e) {
            // Expected, already-descriptive failures keep their own 4xx handling.
            throw $e;
        } catch (QueryException $e) {
            Log::error('KHQR initiate: database error', [
                'booking_id' => $booking->id,
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'message' => 'Could not save the payment. Please try again shortly.',
                'errors' => ['payment' => ['Could not save the payment. Please try again shortly.']],
            ], 422);
        } catch (\Throwable $e) {
            Log::error('KHQR initiate failed', [
                'booking_id' => $booking->id,
                'exception' => $e::class,
                'error' => $e->getMessage(),
                'file' => $e->getFile().':'.$e->getLine(),
            ]);

            return response()->json([
                'message' => 'The KHQR payment service is temporarily unavailable. Please try again shortly.',
                'errors' => ['payment' => ['The KHQR payment service is temporarily unavailable. Please try again shortly.']],
            ], 503);
        }

        return response()->json([
            'data' => [
                'payment_id' => $payment->payment_id,
                'id' => $payment->id,
                'amount' => (float) $payment->amount,
                'currency' => $payment->currency,
                'status' => $payment->status,
                'khqr_md5' => $payment->khqr_md5,
                'qr_payload' => $qrPayload,
                'qr_svg' => $qrSvg,
                'expires_at' => $payment->expires_at?->toIso8601String(),
                'hold_expires_at' => $booking->hold_expires_at?->toIso8601String(),
                'checkout_hold_seconds' => $this->bookings->checkoutHoldSeconds(),
                'seconds_remaining' => $seconds,
                'booking_id' => $payment->booking_id,
            ],
        ], 201);
    }

    /** Same contract as Payment_process/bakong-ecom verify (md5 poll). */
    public function verifyByMd5(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'md5' => ['required', 'string', 'regex:/^[a-f0-9]{32}$/i'],
        ]);

        $payment = Payment::where('khqr_md5', strtolower($validated['md5']))->first();
        if (! $payment) {
            return response()->json([
                'status' => 'invalid',
                'message' => 'This payment reference is not recognised.',
                'paid' => false,
            ], 404);
        }

        return $this->verifyResponse($payment, $request);
    }

    public function verify(Request $request, Payment $payment): JsonResponse
    {
        return $this->verifyResponse($payment, $request);
    }

    protected function verifyResponse(Payment $payment, Request $request): JsonResponse
    {
        $result = $this->payments->verifyKhqr($payment, $request->user());

        $payload = [
            'status' => $result['status'],
            'message' => $result['message'],
            'paid' => $result['paid'],
            'redirect' => null,
        ];

        if (! empty($result['payment'])) {
            $payload['data'] = $this->receipts->buildReceiptData($result['payment']);
            if ($payload['data']['needs_reconciliation'] ?? false) {
                $payload['status'] = 'reconciliation_needed';
                $payload['needs_reconciliation'] = true;
            }
        }

        $http = match ($result['status']) {
            'failed' => 409,
            'invalid' => 404,
            'api_error' => 502,
            default => 200,
        };

        return response()->json($payload, $http);
    }
}
