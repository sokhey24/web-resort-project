<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\Coupon;
use App\Services\BranchAccessService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class CouponController extends Controller
{
    public function __construct(protected BranchAccessService $branchAccess) {}

    public function index(Request $request): JsonResponse
    {
        $query = Coupon::query()->with('branch:id,name')->orderByDesc('id');

        if ($request->filled('status')) {
            $query->where('status', $request->string('status'));
        }

        if ($request->filled('applicable_to')) {
            $query->where('applicable_to', $request->string('applicable_to'));
        }

        if ($request->filled('branch_id')) {
            $branchId = (int) $request->input('branch_id');
            $this->branchAccess->assertBranchAccessible($request->user(), $branchId);
            $query->where(function ($q) use ($branchId) {
                $q->whereNull('branch_id')->orWhere('branch_id', $branchId);
            });
        }

        $data = $query->get()->map(fn (Coupon $coupon) => $this->formatCoupon($coupon));

        return response()->json(['data' => $data]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $this->validatePayload($request);
        $this->assertBranch($request, $validated);

        $coupon = Coupon::create($validated);

        return response()->json(['data' => $this->formatCoupon($coupon->load('branch:id,name'))], 201);
    }

    public function update(Request $request, Coupon $coupon): JsonResponse
    {
        $validated = $this->validatePayload($request, $coupon);
        $this->assertBranch($request, $validated);

        $coupon->update($validated);

        return response()->json(['data' => $this->formatCoupon($coupon->fresh()->load('branch:id,name'))]);
    }

    public function destroy(Request $request, Coupon $coupon): JsonResponse
    {
        $user = $request->user();
        if (! $user?->hasAnyPermission(['admin.coupons.delete', 'admin.resorts.delete'])) {
            return response()->json(['message' => 'Unauthorized to delete promotional coupons.'], 403);
        }

        $coupon->delete();

        return response()->json(null, 204);
    }

    protected function couponTimezone(): string
    {
        return (string) config('night_audit.timezone', 'Asia/Phnom_Penh');
    }

    protected function parseResortDateTime(?string $value): ?Carbon
    {
        if ($value === null || trim((string) $value) === '') {
            return null;
        }

        return Carbon::parse($value, $this->couponTimezone())->utc();
    }

    protected function formatCoupon(Coupon $coupon): array
    {
        $data = $coupon->toArray();
        $data['start_date'] = $coupon->start_date?->toIso8601String();
        $data['expires_at'] = $coupon->expires_at?->toIso8601String();
        $data['timezone'] = $this->couponTimezone();

        return $data;
    }

    protected function validatePayload(Request $request, ?Coupon $coupon = null): array
    {
        $validated = $request->validate([
            'code' => [
                'required',
                'string',
                'max:50',
                Rule::unique('coupons', 'code')->ignore($coupon?->id),
            ],
            'type' => ['required', Rule::in(['percent', 'fixed'])],
            'value' => 'required|numeric|min:0',
            'min_order' => 'nullable|numeric|min:0',
            'max_discount_amount' => 'nullable|numeric|min:0',
            'usage_limit' => 'nullable|integer|min:1',
            'usage_per_user_limit' => 'nullable|integer|min:1',
            'applicable_to' => ['nullable', Rule::in(['rooms', 'restaurant', 'all'])],
            'branch_id' => 'nullable|integer|exists:branches,id',
            'start_date' => ['nullable', 'date'],
            'expires_at' => ['nullable', 'date', 'after:start_date'],
            'status' => ['nullable', Rule::in(['active', 'inactive'])],
        ]);

        $validated['code'] = strtoupper(trim($validated['code']));
        $validated['min_order'] = $validated['min_order'] ?? 0;
        $validated['applicable_to'] = $validated['applicable_to'] ?? 'all';
        $validated['status'] = $validated['status'] ?? 'active';
        $validated['usage_per_user_limit'] = $validated['usage_per_user_limit'] ?? 1;

        if ($validated['type'] === 'percent' && (float) $validated['value'] > 100) {
            throw ValidationException::withMessages(['value' => ['Percentage cannot exceed 100.']]);
        }

        if (array_key_exists('start_date', $validated)) {
            $validated['start_date'] = $this->parseResortDateTime($validated['start_date'] ?? null);
        }

        if (array_key_exists('expires_at', $validated)) {
            $validated['expires_at'] = $this->parseResortDateTime($validated['expires_at'] ?? null);
        }

        return $validated;
    }

    protected function assertBranch(Request $request, array $validated): void
    {
        if (empty($validated['branch_id'])) {
            return;
        }

        $branch = Branch::find($validated['branch_id']);
        if (! $branch) {
            throw ValidationException::withMessages(['branch_id' => ['Branch not found.']]);
        }

        $this->branchAccess->assertBranchAccessible($request->user(), (int) $branch->id);
    }
}
