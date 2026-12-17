<?php

namespace App\Http\Resources;

use App\Support\MediaDisk;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class MenuItemReviewResource extends JsonResource
{
    protected function exposeReviewerEmail(Request $request): bool
    {
        return $request->is('api/admin/*');
    }

    /** Public dish review listing — no moderation or PII beyond display name. */
    protected function isPublicMenuItemReviewList(Request $request): bool
    {
        if ($request->is('api/admin/*')) {
            return false;
        }

        return $request->isMethod('GET')
            && (bool) preg_match('#api/customer/menu-items/\d+/reviews$#', trim($request->path(), '/'));
    }

    public function toArray(Request $request): array
    {
        $publicList = $this->isPublicMenuItemReviewList($request);

        $data = [
            'id' => $this->id,
            'rating' => $this->rating !== null ? (int) $this->rating : null,
            'title' => $this->title,
            'comment' => $this->comment,
            'verified_diner' => (bool) $this->verified_diner,
            'is_verified' => (bool) $this->verified_diner,
            'created_at' => optional($this->created_at)?->toIso8601String(),
            'user' => $this->whenLoaded('user', function () use ($request, $publicList) {
                $payload = [
                    'name' => $this->user?->name,
                    'profile_image_url' => MediaDisk::url($this->user?->profile_image),
                ];

                if (! $publicList) {
                    $payload['profile_image'] = $this->user?->profile_image;
                    $payload['id'] = $this->user?->id;
                }

                if ($this->exposeReviewerEmail($request)) {
                    $payload['email'] = $this->user?->email;
                }

                return $payload;
            }),
        ];

        if (! $publicList) {
            $data['status'] = $this->status;
            $data['updated_at'] = optional($this->updated_at)?->toIso8601String();
            $data['moderated_at'] = optional($this->moderated_at)?->toIso8601String();
            $data['menu_item'] = $this->whenLoaded('menuItem', fn () => $this->menuItem ? [
                'id' => $this->menuItem->id,
                'name' => $this->menuItem->name,
                'name_km' => $this->menuItem->name_km,
                'image_url' => $this->menuItem->image_url,
            ] : null);
            $data['branch'] = $this->whenLoaded('branch', fn () => $this->branch ? [
                'id' => $this->branch->id,
                'name' => $this->branch->name,
            ] : null);
            $data['food_order'] = $this->whenLoaded('foodOrder', fn () => $this->foodOrder ? [
                'id' => $this->foodOrder->id,
                'order_code' => $this->foodOrder->order_code,
            ] : null);
        }

        return $data;
    }
}