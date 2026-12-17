<?php

namespace App\Notifications;

class FoodOrderStaffNotification extends RmsDatabaseNotification
{
    /**
     * @param  array<string, mixed>  $payload
     */
    public function __construct(protected array $payload) {}

    public function preferenceCategory(): string
    {
        return 'food_order';
    }

    public function toDatabase(object $notifiable): array
    {
        return array_merge([
            'category' => 'dining',
            'entity_type' => 'food_order',
            'entity_id' => $this->payload['order_id'] ?? null,
            'url' => '/restaurant/order',
        ], $this->payload);
    }
}
