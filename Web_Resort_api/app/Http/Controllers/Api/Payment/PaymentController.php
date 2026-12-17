<?php

namespace App\Http\Controllers\Api\Payment;

use App\Http\Controllers\Controller;
use App\Models\FoodOrder;
use App\Models\Payment;
use App\Services\KhqrQrImageService;
use App\Services\PaymentReceiptService;
use App\Services\PaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class PaymentController extends Controller
{
    public function __construct(
        protected PaymentReceiptService $receiptService,
        protected PaymentService $payments,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'page' => 'sometimes|integer|min:1',
            'per_page' => 'sometimes|integer|min:1|max:50',
            'search' => 'nullable|string|max:255',
            'status' => 'nullable|in:all,pending,paid,failed,refunded,reconciliation_needed',
            'source' => 'nullable|in:resort,restaurant,all',
            'payment_method' => 'nullable|string|max:50',
            'resort_id' => 'nullable|integer|exists:resorts,id',
            'branch_id' => 'nullable|integer|exists:branches,id',
            'booking_id' => 'nullable|integer|exists:bookings,id',
            'date' => 'nullable|date',
            'month' => 'nullable|integer|min:1|max:12',
            'year' => 'nullable|integer|min:2000',
            'date_from' => 'nullable|date',
            'date_to' => 'nullable|date',
            'sort_by' => 'nullable|in:amount,paid_at,created_at,status',
            'sort_dir' => 'nullable|in:asc,desc',
        ]);

        $filters = $request->only([
            'page', 'per_page', 'search', 'status', 'payment_method',
            'source', 'resort_id', 'branch_id', 'booking_id', 'date', 'month', 'year', 'date_from', 'date_to',
            'sort_by', 'sort_dir',
        ]);
        $filters['source'] = $request->input('source', 'resort');

        $paginator = $this->payments->paginate($filters, $request->user());
        $payload = $paginator->toArray();
        $payload['data'] = collect($paginator->items())
            ->map(fn (Payment $p) => $this->receiptService->buildReceiptData($p))
            ->values();
        $payload['stats'] = $this->payments->stats($filters, $request->user());

        return response()->json($payload);
    }

    public function show(Request $request, Payment $payment): JsonResponse
    {
        $this->authorize('view', $payment);
        $this->payments->assertAccessible($payment, $request->user());

        $data = $this->receiptService->buildReceiptData($payment, $request->user()->name);
        if ($payment->qr_payload) {
            $data['qr_payload'] = (string) $payment->qr_payload;
            $data['khqr_md5'] = $payment->khqr_md5;
            $data['expires_at'] = $payment->expires_at?->toIso8601String();
            $data['qr_svg'] = app(KhqrQrImageService::class)->svg($data['qr_payload']);
            $data['seconds_remaining'] = $payment->expires_at
                ? max(0, (int) $payment->expires_at->diffInSeconds(now()))
                : (int) config('services.bakong.qr_ttl_seconds', 300);
        }
        $this->receiptService->auditLog($request->user()->id, 'viewed payment', $payment, $request->ip());

        return response()->json(['data' => $data]);
    }

    public function receipt(Request $request, Payment $payment): JsonResponse
    {
        $this->payments->assertAccessible($payment, $request->user());

        return response()->json([
            'data' => $this->receiptService->buildReceiptData($payment, $request->user()->name),
        ]);
    }

    public function receiptPdf(Request $request, Payment $payment): JsonResponse
    {
        $this->payments->assertAccessible($payment, $request->user());

        try {
            $result = $this->receiptService->generatePdf($payment, $request->user()->name);
            $this->receiptService->auditLog($request->user()->id, 'generated PDF', $payment, $request->ip());

            return response()->json([
                'success' => true,
                'filename' => $result['filename'],
                'url' => $result['url'],
            ]);
        } catch (\Throwable $e) {
            report($e);

            return response()->json(['errors' => ['message' => 'Unable to generate payment receipt.']], 500);
        }
    }

    public function printReceipt(Request $request, Payment $payment): JsonResponse
    {
        $this->payments->assertAccessible($payment, $request->user());
        $this->receiptService->auditLog($request->user()->id, 'printed receipt', $payment, $request->ip());

        return response()->json(['success' => true]);
    }

    public function reconcile(Request $request, Payment $payment): JsonResponse
    {
        $this->payments->assertAccessible($payment, $request->user());

        $validated = $request->validate([
            'action' => ['required', 'in:reassign,refund,force'],
            'booking_id' => ['required_if:action,reassign', 'nullable', 'integer', 'exists:bookings,id'],
            'reason' => ['nullable', 'string', 'max:500'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $updated = $this->payments->reconcilePayment($payment, $request->user(), $validated);
        $this->receiptService->auditLog($request->user()->id, 'reconciled payment', $updated, $request->ip());

        return response()->json([
            'success' => true,
            'data' => $this->receiptService->buildReceiptData($updated),
        ]);
    }

    public function refund(Request $request, Payment $payment): JsonResponse
    {
        $this->payments->assertAccessible($payment, $request->user());

        $request->validate([
            'refund_amount' => ['required', 'numeric', 'min:0.01'],
            'reason' => ['nullable', 'string', 'max:500'],
        ]);

        $updated = $this->payments->refund(
            $payment,
            (float) $request->refund_amount,
            $request->user(),
            $request->reason
        );

        $this->receiptService->auditLog($request->user()->id, 'processed refund', $updated, $request->ip());

        return response()->json([
            'success' => true,
            'data' => $this->receiptService->buildReceiptData($updated),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $source = $request->input('source', 'resort');

        if ($source === 'restaurant') {
            return $this->storeLegacy($request);
        }

        $validated = $request->validate([
            'booking_id' => 'required_without:reference_id|integer|exists:bookings,id',
            'reference_id' => 'required_without:booking_id|integer|exists:bookings,id',
            'payment_method' => 'required|string|max:50',
            'method' => 'nullable|string|max:50',
            'gateway' => 'nullable|string|max:50',
            'payment_reference' => 'nullable|string|max:100',
            'currency' => 'nullable|string|max:10',
            'status' => 'nullable|in:pending,paid,failed,refunded',
            'amount' => 'nullable|numeric|min:0.01',
            'note' => 'nullable|string|max:1000',
        ]);

        $validated['status'] = $validated['status'] ?? 'pending';

        $payment = $this->payments->createResortPayment($validated, $request->user());
        $this->receiptService->auditLog($request->user()->id, 'created payment', $payment, $request->ip());

        return response()->json([
            'data' => $this->receiptService->buildReceiptData($payment),
        ], 201);
    }

    public function update(Request $request, Payment $payment): JsonResponse
    {
        $this->authorize('update', $payment);
        $this->payments->assertAccessible($payment, $request->user());

        $validated = $request->validate([
            'status' => ['sometimes', 'in:pending,paid,failed,refunded'],
            'paid_at' => ['nullable', 'date'],
            'note' => ['nullable', 'string', 'max:1000'],
        ]);
        $validated['updated_by'] = $request->user()->id;
        $payment->update($validated);

        return response()->json(['data' => $this->receiptService->buildReceiptData($payment)]);
    }

    public function destroy(Request $request, Payment $payment): JsonResponse
    {
        $this->authorize('delete', $payment);
        $this->payments->assertAccessible($payment, $request->user());

        $payment->delete();

        return response()->json(['success' => true]);
    }

    /** Existing restaurant payment create path — unchanged food/order tables. */
    private function storeLegacy(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'source' => ['required', 'in:restaurant'],
            'reference_id' => ['required', 'integer'],
            'user_id' => ['nullable', 'exists:users,id'],
            'currency' => ['nullable', 'string', 'max:10'],
            'payment_method' => ['required', 'string', 'max:50'],
            'gateway' => ['nullable', 'string', 'max:50'],
            'payment_reference' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', 'in:pending,paid,failed,refunded'],
            'paid_at' => ['nullable', 'date'],
            'subtotal' => ['nullable', 'numeric', 'min:0'],
            'discount' => ['nullable', 'numeric', 'min:0'],
            'tax' => ['nullable', 'numeric', 'min:0'],
            'service_charge' => ['nullable', 'numeric', 'min:0'],
        ]);

        $actor = $request->user();
        $isStaff = ! $actor->isGuestAccount()
            && ($actor->hasPermission('restaurant.billing.manage') || $actor->hasPermission('payments.create'));

        $validated['status'] = $validated['status'] ?? 'pending';

        if (! $isStaff) {
            // Non-staff callers can never assign a payment to another user or mark it settled.
            if (isset($validated['user_id']) && (int) $validated['user_id'] !== (int) $actor->id) {
                abort(403, 'You are not allowed to create payments for another user.');
            }
            if ($validated['status'] !== 'pending') {
                abort(403, 'You are not allowed to set the payment status.');
            }
            $validated['user_id'] = $actor->id;
        } elseif (empty($validated['user_id'])) {
            throw ValidationException::withMessages(['user_id' => ['The user id field is required.']]);
        }

        $validated['reference_type'] = FoodOrder::class;
        $validated['created_by'] = $request->user()->id;
        $subtotal = (float) ($validated['subtotal'] ?? 0);
        $discount = (float) ($validated['discount'] ?? 0);
        $tax = (float) ($validated['tax'] ?? 0);
        $serviceCharge = (float) ($validated['service_charge'] ?? 0);
        $validated['amount'] = $subtotal - $discount + $tax + $serviceCharge;
        $validated['paid_amount'] = $validated['status'] === 'paid' ? $validated['amount'] : 0;
        $validated['balance'] = $validated['amount'] - $validated['paid_amount'];

        $payment = Payment::create($validated);

        return response()->json([
            'data' => $this->receiptService->buildReceiptData($payment),
        ], 201);
    }
}
