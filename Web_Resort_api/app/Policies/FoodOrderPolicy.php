<?php

namespace App\Policies;

use App\Models\FoodOrder;
use App\Models\User;
use App\Services\BranchAccessService;

class FoodOrderPolicy
{
    public function view(User $user, FoodOrder $foodOrder): bool
    {
        return $this->allows($user, $foodOrder);
    }

    public function update(User $user, FoodOrder $foodOrder): bool
    {
        return $this->allows($user, $foodOrder) && $this->guestMayMutate($user, $foodOrder);
    }

    public function delete(User $user, FoodOrder $foodOrder): bool
    {
        return $this->allows($user, $foodOrder) && $this->guestMayMutate($user, $foodOrder);
    }

    /**
     * Guests may only mutate their own unpaid pending orders (note / cancel).
     * Kitchen status transitions remain staff-only even when this returns true —
     * FoodOrderController::update() whitelists the allowed fields.
     * Staff are already constrained by branch scope in allows().
     */
    protected function guestMayMutate(User $user, FoodOrder $foodOrder): bool
    {
        if (! $user->isGuestAccount()) {
            return true;
        }

        return (int) $foodOrder->user_id === (int) $user->id
            && $foodOrder->status === 'pending'
            && $foodOrder->paid_at === null;
    }

    protected function allows(User $user, FoodOrder $foodOrder): bool
    {
        if ($user->isGuestAccount()) {
            return (int) $foodOrder->user_id === (int) $user->id;
        }

        $scoped = FoodOrder::query()->whereKey($foodOrder->id);
        app(BranchAccessService::class)->applyFoodOrderBranchScope($scoped, $user, null);

        return $scoped->exists();
    }
}
