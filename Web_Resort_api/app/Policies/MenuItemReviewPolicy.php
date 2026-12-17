<?php

namespace App\Policies;

use App\Models\MenuItemReview;
use App\Models\User;
use App\Services\MenuItemReviewService;

class MenuItemReviewPolicy
{
    public function view(User $user, MenuItemReview $review): bool
    {
        return $this->allows($user, $review);
    }

    public function update(User $user, MenuItemReview $review): bool
    {
        if ($user->isGuestAccount()) {
            return (int) $review->user_id === (int) $user->id;
        }

        return $this->allows($user, $review);
    }

    public function delete(User $user, MenuItemReview $review): bool
    {
        if ($user->isGuestAccount()) {
            return (int) $review->user_id === (int) $user->id;
        }

        return $this->allows($user, $review);
    }

    protected function allows(User $user, MenuItemReview $review): bool
    {
        try {
            app(MenuItemReviewService::class)->assertAccessible($review, $user);

            return true;
        } catch (\Symfony\Component\HttpKernel\Exception\HttpException $e) {
            return $e->getStatusCode() === 403 ? false : throw $e;
        }
    }
}