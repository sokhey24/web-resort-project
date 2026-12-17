<?php

namespace App\Http\Controllers\Api\Restaurant;

use App\Http\Controllers\Controller;
use App\Http\Requests\Restaurant\StoreGuestFoodOrderRequest;
use App\Http\Resources\FoodOrderResource;
use App\Models\FoodOrder;
use App\Models\RestaurantTable;
use App\Rules\SameBranchAs;
use App\Services\BranchAccessService;
use App\Services\PaymentService;
use App\Services\RestaurantService;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class FoodOrderController extends Controller
{
    public function __construct(
        protected RestaurantService $service,
        protected BranchAccessService $branchAccess,
        protected PaymentService $payments,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $query = FoodOrder::query()->with([
            'user:id,name,email,phone',
            'orderItems.menuItem:id,name,price,image',
            'restaurantTable:id,table_number,branch_id',
            'booking.rooms:id,room_number',
            'branch:id,name',
        ]);

        $user = $request->user();

        if ($user && (method_exists($user, 'isGuestAccount') ? $user->isGuestAccount() : true)) {
            $query->where('user_id', $user->id);
        }

        $this->branchAccess->applyFoodOrderBranchScope(
            $query,
            $user,
            $request->input('branch_id')
        );

        if ($request->filled('status')) {
            $status = $request->string('status');
            if ($status !== 'all') {
                $query->where('status', $status);
            }
        }

        $search = trim((string) $request->input('search', ''));
        if ($search !== '') {
            $like = '%'.$search.'%';
            $query->where(function ($q) use ($like, $search) {
                $q->where('order_code', 'like', $like)
                    ->orWhereHas('user', function ($u) use ($like) {
                        $u->where('name', 'like', $like)
                            ->orWhere('email', 'like', $like)
                            ->orWhere('phone', 'like', $like);
                    })
                    ->orWhereHas('restaurantTable', fn ($t) => $t->where('table_number', 'like', $like));
                if (ctype_digit($search)) {
                    $q->orWhere('id', (int) $search);
                }
            });
        }

        $perPage = min(100, max(1, (int) $request->input('per_page', 20)));
        $page = max(1, (int) $request->input('page', 1));

        $paginated = $query->orderByDesc('created_at')->paginate($perPage, ['*'], 'page', $page);

        return response()->json([
            'success' => true,
            'data' => $paginated->items(),
            'meta' => [
                'current_page' => $paginated->currentPage(),
                'last_page' => $paginated->lastPage(),
                'per_page' => $paginated->perPage(),
                'total' => $paginated->total(),
                'from' => $paginated->firstItem(),
                'to' => $paginated->lastItem(),
            ],
        ]);
    }

    public function show(Request $request, FoodOrder $foodOrder): JsonResponse
    {
        $this->authorize('view', $foodOrder);
        $this->assertOrderAccessible($request, $foodOrder);

        return response()->json($foodOrder->load(['orderItems', 'restaurantTable']));
    }

    /**
     * Guest website / customer API checkout (dine-in, room delivery) — no table required.
     * Any authenticated account (guest, staff, admin) ordering through the customer channel lands here.
     */
    public function storeGuest(StoreGuestFoodOrderRequest $request): JsonResponse
    {
        $user = $request->user();
        $validated = $request->validated();

        try {
            $result = $this->service->createGuestOrder($user, $validated);
        } catch (ValidationException|HttpExceptionInterface|ModelNotFoundException|AuthorizationException $e) {
            throw $e;
        } catch (QueryException $e) {
            return $this->guestOrderQueryFailure($e, $user, $validated);
        } catch (\Throwable $e) {
            Log::error('Guest food order checkout failed', [
                'user_id' => $user?->id,
                'payment_method' => $validated['payment_method'] ?? null,
                'exception' => $e::class,
                'error' => $e->getMessage(),
                'file' => $e->getFile().':'.$e->getLine(),
            ]);

            return response()->json([
                'message' => 'We could not place your order right now. Please try again shortly.',
                'errors' => ['order' => ['We could not place your order right now. Please try again shortly.']],
            ], 503);
        }

        return response()->json([
            'success' => true,
            'data' => new FoodOrderResource($result['order']),
            'khqr' => $result['khqr'] ?? null,
        ], 201);
    }

    /**
     * Staff / POS order against a physical restaurant table (admin API).
     */
    public function store(Request $request): JsonResponse
    {
        $user = $request->user();

        if ($request->filled('restaurant_table_id') && ! $request->filled('table_id')) {
            $request->merge(['table_id' => $request->input('restaurant_table_id')]);
        }

        $branchId = $this->resolveStaffOrderBranchId($request, $user);

        $request->validate([
            'table_id' => array_values(array_filter([
                'required',
                'exists:restaurant_tables,id',
                $branchId ? new SameBranchAs('restaurant_tables', $branchId) : null,
            ])),
            'restaurant_table_id' => array_values(array_filter([
                'sometimes',
                'exists:restaurant_tables,id',
                $branchId ? new SameBranchAs('restaurant_tables', $branchId) : null,
            ])),
            'items' => 'required|array|min:1',
            'items.*.menu_item_id' => 'required|exists:menu_items,id',
            'items.*.quantity' => 'required|integer|min:1',
        ]);

        $table = RestaurantTable::findOrFail($request->input('table_id'));
        if ($table->branch_id) {
            $this->branchAccess->assertBranchAccessible($user, (int) $table->branch_id);
        }

        $order = $this->service->createOrder($request->all());

        return response()->json(new FoodOrderResource($order), 201);
    }

    public function storeKhqr(Request $request, FoodOrder $foodOrder): JsonResponse
    {
        $this->assertCustomerOrderOwnership($request, $foodOrder);

        if ($foodOrder->payment_method !== 'khqr') {
            return response()->json(['message' => 'This order does not use KHQR payment.'], 422);
        }

        $validated = $request->validate([
            'gateway' => 'nullable|in:aba-khqr,acleda-khqr',
        ]);

        $payment = $this->payments->initiateFoodOrderKhqr(
            $foodOrder,
            $request->user(),
            $validated['gateway'] ?? 'aba-khqr'
        );

        $seconds = $payment->expires_at
            ? max(0, (int) $payment->expires_at->diffInSeconds(now()))
            : (int) config('services.bakong.qr_ttl_seconds', 300);

        $qrPayload = (string) $payment->qr_payload;

        return response()->json([
            'data' => [
                'payment_id' => $payment->payment_id,
                'id' => $payment->id,
                'amount' => (float) $payment->amount,
                'currency' => $payment->currency,
                'status' => $payment->status,
                'khqr_md5' => $payment->khqr_md5,
                'qr_payload' => $qrPayload,
                'qr_svg' => $qrPayload !== '' ? app(\App\Services\KhqrQrImageService::class)->svg($qrPayload) : '',
                'expires_at' => $payment->expires_at?->toIso8601String(),
                'seconds_remaining' => $seconds,
            ],
        ], 201);
    }

    public function update(Request $request, FoodOrder $foodOrder): JsonResponse
    {
        $this->authorize('update', $foodOrder);
        $this->assertOrderAccessible($request, $foodOrder);

        $data = $request->validate([
            'status' => 'sometimes|in:pending,preparing,served,cancelled,completed',
            'note' => 'nullable|string|max:2000',
        ]);

        if ($request->user()?->isGuestAccount()) {
            $this->assertCustomerChannelOrderMutations($foodOrder, $data);
        }

        $order = $this->service->updateOrder($foodOrder, $data);

        return response()->json($order);
    }

    public function destroy(Request $request, FoodOrder $foodOrder): JsonResponse
    {
        $this->authorize('delete', $foodOrder);
        $this->assertOrderAccessible($request, $foodOrder);
        $foodOrder->delete();

        return response()->json(null, 204);
    }

    /** Customer channel: the caller's own orders only, regardless of staff permissions. */
    public function customerIndex(Request $request): JsonResponse
    {
        $perPage = min(100, max(1, (int) $request->input('per_page', 20)));
        $page = max(1, (int) $request->input('page', 1));

        $query = FoodOrder::query()
            ->with(['orderItems.menuItem:id,name,price,image', 'branch:id,name'])
            ->where('user_id', $request->user()->id);

        if ($request->filled('status') && $request->input('status') !== 'all') {
            $query->where('status', (string) $request->input('status'));
        }

        $paginated = $query->orderByDesc('created_at')->paginate($perPage, ['*'], 'page', $page);

        return response()->json([
            'success' => true,
            'data' => $paginated->items(),
            'meta' => [
                'current_page' => $paginated->currentPage(),
                'last_page' => $paginated->lastPage(),
                'per_page' => $paginated->perPage(),
                'total' => $paginated->total(),
                'from' => $paginated->firstItem(),
                'to' => $paginated->lastItem(),
            ],
        ]);
    }

    public function customerShow(Request $request, FoodOrder $foodOrder): JsonResponse
    {
        $this->assertCustomerOrderOwnership($request, $foodOrder);

        return response()->json($foodOrder->load(['orderItems', 'branch:id,name']));
    }

    public function customerUpdate(Request $request, FoodOrder $foodOrder): JsonResponse
    {
        $this->assertCustomerOrderOwnership($request, $foodOrder);
        $this->assertCustomerOrderMutable($foodOrder);

        $data = $request->validate([
            'status' => 'sometimes|in:pending,preparing,served,cancelled,completed',
            'note' => 'nullable|string|max:2000',
        ]);

        $this->assertCustomerChannelOrderMutations($foodOrder, $data);

        $order = $this->service->updateOrder(
            $foodOrder,
            array_intersect_key($data, array_flip(['note', 'status']))
        );

        return response()->json($order);
    }

    /** Customers never hard-delete: an unpaid pending order is cancelled instead. */
    public function customerDestroy(Request $request, FoodOrder $foodOrder): JsonResponse
    {
        $this->assertCustomerOrderOwnership($request, $foodOrder);
        $this->assertCustomerOrderMutable($foodOrder);

        $this->service->updateOrder($foodOrder, ['status' => 'cancelled']);

        return response()->json(null, 204);
    }

    /**
     * `client_request_id` is globally unique: a double-submit race replays the caller's own order,
     * while a key already owned by another account is a conflict — neither should surface as a 500.
     *
     * @param  array<string, mixed>  $validated
     */
    protected function guestOrderQueryFailure(QueryException $e, $user, array $validated): JsonResponse
    {
        $isUniqueViolation = in_array((string) ($e->errorInfo[0] ?? $e->getCode()), ['23000', '23505'], true);
        $requestId = $validated['client_request_id'] ?? null;

        if ($isUniqueViolation && $requestId) {
            $existing = FoodOrder::query()
                ->where('client_request_id', $requestId)
                ->where('user_id', $user->id)
                ->first();

            if ($existing) {
                $result = $this->service->createGuestOrder($user, $validated);

                return response()->json([
                    'success' => true,
                    'data' => new FoodOrderResource($result['order']),
                    'khqr' => $result['khqr'] ?? null,
                ], 201);
            }

            return response()->json([
                'message' => 'This checkout request was already used. Please refresh and try again.',
                'errors' => ['client_request_id' => ['This checkout request was already used. Please refresh and try again.']],
            ], 409);
        }

        Log::error('Guest food order checkout: database error', [
            'user_id' => $user?->id,
            'error' => $e->getMessage(),
        ]);

        return response()->json([
            'message' => 'Could not save your order. Please try again shortly.',
            'errors' => ['order' => ['Could not save your order. Please try again shortly.']],
        ], 503);
    }

    /**
     * Branch the staff order is being written against. Single-branch staff default
     * to that assignment so a table from another branch fails SameBranchAs (422).
     */
    protected function resolveStaffOrderBranchId(Request $request, $user): ?int
    {
        if ($request->filled('branch_id')) {
            return (int) $request->input('branch_id');
        }
        if (! $user || $this->branchAccess->bypassesBranchScope($user)) {
            return null;
        }
        $assigned = $this->branchAccess->assignedBranchIds($user);

        return count($assigned) === 1 ? $assigned[0] : null;
    }

    protected function assertOrderAccessible(Request $request, FoodOrder $foodOrder): void
    {
        $user = $request->user();

        if ($user?->isGuestAccount()) {
            $this->assertCustomerOrderOwnership($request, $foodOrder);

            return;
        }

        $scoped = FoodOrder::query()->whereKey($foodOrder->id);
        $this->branchAccess->applyFoodOrderBranchScope(
            $scoped,
            $user,
            null
        );

        if (! $scoped->exists()) {
            abort(403, 'You cannot access data for this branch.');
        }
    }

    protected function assertCustomerOrderOwnership(Request $request, FoodOrder $foodOrder): void
    {
        $user = $request->user();
        if (! $user || (int) $foodOrder->user_id !== (int) $user->id) {
            abort(403, 'You cannot access this order.');
        }
    }

    /** Mirrors FoodOrderPolicy::guestMayMutate for every account using the customer channel. */
    protected function assertCustomerOrderMutable(FoodOrder $foodOrder): void
    {
        if ($foodOrder->status !== 'pending' || $foodOrder->paid_at !== null) {
            abort(403, 'Only unpaid pending orders can be changed.');
        }
    }

    /**
     * @param  array<string, mixed>  $data
     */
    protected function assertCustomerChannelOrderMutations(FoodOrder $foodOrder, array $data): void
    {
        if (isset($data['status']) && in_array($data['status'], ['preparing', 'served', 'completed'], true)) {
            throw ValidationException::withMessages([
                'status' => ['Guests cannot advance kitchen status. Complete payment or cancel if the order is still pending.'],
            ]);
        }

        if (isset($data['status']) && $data['status'] !== 'cancelled') {
            throw ValidationException::withMessages([
                'status' => ['Guests may only cancel an unpaid pending order.'],
            ]);
        }

        if (($data['status'] ?? null) === 'cancelled'
            && ($foodOrder->status !== 'pending' || $foodOrder->paid_at !== null)) {
            throw ValidationException::withMessages([
                'status' => ['Only unpaid pending orders can be cancelled.'],
            ]);
        }
    }
}
