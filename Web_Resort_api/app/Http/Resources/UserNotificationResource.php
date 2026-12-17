<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Notifications\DatabaseNotification;

/** @mixin DatabaseNotification */
class UserNotificationResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $data = is_array($this->data) ? $this->data : [];

        return [
            'id' => $this->id,
            'type' => $data['type'] ?? $data['category'] ?? class_basename($this->type),
            'category' => $data['category'] ?? $data['type'] ?? null,
            'action' => $data['action'] ?? 'system',
            'title' => $data['title'] ?? null,
            'message' => $data['message'] ?? null,
            'booking_code' => $data['booking_code'] ?? null,
            'user_name' => $data['user_name'] ?? null,
            'booking_id' => $data['booking_id'] ?? null,
            'branch_id' => $data['branch_id'] ?? null,
            'branch_name' => $data['branch_name'] ?? null,
            'guest_id' => $data['guest_id'] ?? null,
            'guest_name' => $data['guest_name'] ?? ($data['user_name'] ?? null),
            'guest_avatar' => $data['guest_avatar'] ?? null,
            'amount' => isset($data['amount']) ? (float) $data['amount'] : null,
            'currency' => $data['currency'] ?? 'USD',
            'order_id' => $data['order_id'] ?? null,
            'order_number' => $data['order_number'] ?? null,
            'table_number' => $data['table_number'] ?? null,
            'status' => $data['status'] ?? null,
            'entity_type' => $data['entity_type'] ?? null,
            'entity_id' => $data['entity_id'] ?? null,
            'url' => $data['url'] ?? null,
            'read' => $this->read_at !== null,
            'read_at' => $this->read_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
