<?php

namespace Database\Seeders;

use App\Models\DashboardTranslation;
use Illuminate\Database\Seeder;

class DashboardTranslationsSeeder extends Seeder
{
    public function run(): void
    {
        $entries = [
            'sidebar' => [
                'dashboard' => 'Dashboard',
                'rooms' => 'Rooms',
                'bookings' => 'Bookings',
                'restaurant' => 'Restaurant',
                'customers' => 'Customers',
                'reports' => 'Reports',
                'settings' => 'Settings',
                'staff' => 'Staff',
            ],
            'common' => [
                'save' => 'Save',
                'cancel' => 'Cancel',
                'edit' => 'Edit',
                'delete' => 'Delete',
                'search' => 'Search',
                'filter' => 'Filter',
                'actions' => 'Actions',
                'loading' => 'Loading…',
                'success' => 'Success',
                'error' => 'Error',
            ],
            'rooms' => [
                'title' => 'Rooms',
                'add_room' => 'Add room',
                'room_number' => 'Room number',
                'room_type' => 'Room type',
                'price' => 'Price',
                'status' => 'Status',
                'available' => 'Available',
                'occupied' => 'Occupied',
            ],
            'bookings' => [
                'title' => 'Bookings',
                'new_booking' => 'New booking',
                'guest_name' => 'Guest name',
                'check_in' => 'Check-in',
                'check_out' => 'Check-out',
                'total_amount' => 'Total amount',
                'paid' => 'Paid',
            ],
        ];

        foreach ($entries as $group => $items) {
            foreach ($items as $slug => $defaultText) {
                $key = "{$group}.{$slug}";

                DashboardTranslation::updateOrCreate(
                    ['key' => $key],
                    [
                        'group' => $group,
                        'default_text_en' => $defaultText,
                    ]
                );
            }
        }
    }
}