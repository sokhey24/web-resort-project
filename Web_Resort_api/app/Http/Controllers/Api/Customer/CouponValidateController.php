<?php

namespace App\Http\Controllers\Api\Customer;

use App\Http\Controllers\Controller;
use App\Services\CouponService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CouponValidateController extends Controller
{
    public function __construct(protected CouponService $coupons) {}

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'code' => 'required|string|max:50',
            'scope' => 'required|in:rooms,restaurant',
            'branch_id' => 'nullable|integer|exists:branches,id',
            'amount' => 'required|numeric|min:0',
        ]);

        $netCents = (int) round(((float) $validated['amount']) * 100);
        $coupon = $this->coupons->resolve(
            $validated['code'],
            $netCents,
            $validated['scope'],
            isset($validated['branch_id']) ? (int) $validated['branch_id'] : null,
            $request->user()?->id
        );

        $discountCents = $this->coupons->discountCentsFor($coupon, $netCents);
        $discountAmount = round($discountCents / 100, 2);
        $finalAmount = round(max(0, $netCents - $discountCents) / 100, 2);

        return response()->json([
            'valid' => true,
            'coupon_id' => (int) $coupon->id,
            'discount_amount' => $discountAmount,
            'final_amount' => $finalAmount,
            'description' => $this->coupons->describe($coupon),
            'code' => $coupon->code,
        ]);
    }
}
