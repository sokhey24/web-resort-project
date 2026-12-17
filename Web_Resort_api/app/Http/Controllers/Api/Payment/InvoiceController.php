<?php

namespace App\Http\Controllers\Api\Payment;

use App\Http\Controllers\Controller;
use App\Models\Invoice;
use App\Services\PaymentReceiptService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class InvoiceController extends Controller
{
    public function __construct(protected PaymentReceiptService $receiptService) {}

    public function index(Request $request): JsonResponse
    {
        $q = Invoice::with([
            'booking.user',
            'booking.resort',
            'booking.coupon',
            'booking.rooms.roomType',
            'booking.rooms.branch',
        ]);
        $user = $request->user();
        if ($user && ! $user->canViewAllResortData()) {
            $assigned = $user->assignedResortIds();
            if ($assigned === []) {
                $q->whereRaw('1 = 0');
            } else {
                $q->whereHas('booking', fn ($b) => $b->whereIn('resort_id', $assigned));
            }
        }

        if ($branchId = $request->query('branch_id')) {
            $q->whereHas('booking.rooms', fn ($r) => $r->where('branch_id', (int) $branchId));
        }

        $date = $request->query('date');
        $month = $request->query('month');
        $year = $request->query('year');
        if ($date) {
            $q->whereDate('issued_at', $date);
        } elseif ($month) {
            $q->whereMonth('issued_at', (int) $month)
                ->whereYear('issued_at', (int) ($year ?? now()->year));
        } elseif ($year) {
            $q->whereYear('issued_at', (int) $year);
        }

        $search = trim((string) $request->query('search', ''));
        if ($search !== '') {
            $like = '%'.$search.'%';
            $q->where(function ($outer) use ($like) {
                $outer->where('invoice_number', 'like', $like)
                    ->orWhereHas('booking', function ($b) use ($like) {
                        $b->where('booking_code', 'like', $like)
                            ->orWhereHas('user', fn ($u) => $u->where('name', 'like', $like)->orWhere('email', 'like', $like));
                    });
            });
        }

        $perPage = min(50, max(1, (int) $request->query('per_page', 10)));
        $paginator = $q->latest()->paginate($perPage);

        return response()->json([
            'data' => $paginator->items(),
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
                'from' => $paginator->firstItem(),
                'to' => $paginator->lastItem(),
            ],
        ]);
    }

    public function show(Request $request, Invoice $invoice): JsonResponse
    {
        $invoice->load([
            'booking.user',
            'booking.resort',
            'booking.coupon',
            'booking.rooms.roomType',
            'booking.rooms.branch',
            'booking.payments',
        ]);
        $user = $request->user();
        $booking = $invoice->booking;
        if ($booking && $user && ! $user->canViewAllResortData()) {
            app(\App\Services\ResortAccessService::class)->assertResortAccessible($user, (int) $booking->resort_id);
        }

        return response()->json([
            'data' => $invoice,
            'document' => $this->receiptService->buildInvoiceData($invoice),
        ]);
    }

    public function store(): JsonResponse
    {
        return response()->json(['errors' => ['message' => 'Invoices are generated automatically when a booking payment is recorded.']], 422);
    }

    public function update(): JsonResponse
    {
        return response()->json(['errors' => ['message' => 'Invoices are updated automatically with payments.']], 422);
    }

    public function destroy(): JsonResponse
    {
        return response()->json(['errors' => ['message' => 'Invoices cannot be deleted.']], 422);
    }

    public function downloadPdf(Request $request, Invoice $invoice): StreamedResponse|JsonResponse
    {
        $invoice->load('booking');
        $user = $request->user();
        $booking = $invoice->booking;
        if ($booking && $user && ! $user->canViewAllResortData()) {
            app(\App\Services\ResortAccessService::class)->assertResortAccessible($user, (int) $booking->resort_id);
        }

        if (! $invoice->pdf_path) {
            return response()->json(['errors' => ['message' => 'Invoice PDF is not available yet.']], 404);
        }

        $disk = $invoice->pdf_disk ?: 'local';
        if (! Storage::disk($disk)->exists($invoice->pdf_path)) {
            return response()->json(['errors' => ['message' => 'Invoice PDF file is missing.']], 404);
        }

        $filename = basename($invoice->pdf_path);

        return Storage::disk($disk)->download($invoice->pdf_path, $filename);
    }
}
