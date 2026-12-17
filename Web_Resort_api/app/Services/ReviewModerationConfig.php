<?php

namespace App\Services;

use App\Models\GeneralSetting;

class ReviewModerationConfig
{
    public const MODE_AUTO_PUBLISH = 'auto_publish';

    public const MODE_STAFF_APPROVAL = 'staff_approval';

    public function roomMode(): string
    {
        $mode = GeneralSetting::current()->room_review_moderation;

        return $this->normalizeMode($mode);
    }

    public function dishMode(): string
    {
        $mode = GeneralSetting::current()->dish_review_moderation;

        return $this->normalizeMode($mode);
    }

    public function initialRoomReviewStatus(): string
    {
        return $this->roomMode() === self::MODE_AUTO_PUBLISH ? 'approved' : 'pending';
    }

    public function initialDishReviewStatus(): string
    {
        return $this->dishMode() === self::MODE_AUTO_PUBLISH ? 'approved' : 'pending';
    }

    protected function normalizeMode(?string $mode): string
    {
        if ($mode === self::MODE_AUTO_PUBLISH) {
            return self::MODE_AUTO_PUBLISH;
        }

        return self::MODE_STAFF_APPROVAL;
    }
}