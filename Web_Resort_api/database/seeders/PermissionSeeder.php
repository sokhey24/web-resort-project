<?php

namespace Database\Seeders;

use App\Models\Permission;
use Illuminate\Database\Seeder;

class PermissionSeeder extends Seeder
{
    public function run(): void
    {
        $permissions = [
            // ── Admin ──────────────────────────────────────────────────
            'admin.dashboard.view'           => 'View admin dashboard',
            'admin.users.view'               => 'View users',
            'admin.users.create'             => 'Create users',
            'admin.users.update'             => 'Update users',
            'admin.users.delete'             => 'Delete users',
            'admin.roles.view'               => 'View roles',
            'admin.roles.create'             => 'Create roles',
            'admin.roles.update'             => 'Update roles',
            'admin.roles.delete'             => 'Delete roles',
            'admin.permissions.view'         => 'View permissions',
            'admin.permissions.create'       => 'Create permissions',
            'admin.permissions.update'       => 'Update permissions',
            'admin.permissions.delete'       => 'Delete permissions',
            'admin.resorts.view'             => 'View resorts',
            'admin.resorts.create'           => 'Create resorts',
            'admin.resorts.update'           => 'Update resorts',
            'admin.resorts.delete'           => 'Delete resorts',
            'admin.restaurant.view'          => 'View manage restaurant',
            'admin.restaurant.create'        => 'Create restaurant',
            'admin.restaurant.update'        => 'Update restaurant',
            'admin.restaurant.delete'        => 'Delete restaurant',
            'admin.restaurand.view'          => 'View manage restaurant (legacy alias)',
            'admin.restaurand.create'        => 'Create restaurant (legacy alias)',
            'admin.restaurand.update'        => 'Update restaurant (legacy alias)',
            'admin.restaurand.delete'        => 'Delete restaurant (legacy alias)',
            'admin.coupons.delete'           => 'Delete promotional coupons',
            'admin.reports.view'             => 'View reports',
            'resort.reports.view'          => 'View resort financial reports',
            'admin.activity_logs.view'       => 'View activity logs',
            'admin.activity_logs'            => 'Access staff audit log',
            'admin.settings.view'            => 'View resort settings and legal policies',
            'admin.settings.manage'          => 'Manage resort settings and legal policies',
            'settings.update'                => 'Update legal policies and resort settings',

            // ── Payments (cross-domain) ────────────────────────────────
            'payments.view'                  => 'View payment details and receipts',
            'payments.print'                 => 'Print payment receipt',
            'payments.pdf'                   => 'Generate and download payment PDF',
            'payments.refund'                => 'Process payment refunds',
            'payments.reconcile'             => 'Resolve flagged payment reconciliations',
            'payments.create'                => 'Create payments',
            'payments.update'                => 'Update payments',
            'payments.delete'                => 'Delete payments',
            'invoices.delete'                => 'Delete invoices',

            // ── Resort ─────────────────────────────────────────────────
            'resort.dashboard.view'          => 'View resort dashboard',
            'resort.staff.view'              => 'View resort staff',
            'resort.staff.create'            => 'Create resort staff',
            'resort.staff.update'            => 'Update resort staff',
            'resort.staff.delete'            => 'Delete resort staff',
            'resort.rooms.view'              => 'View rooms',
            'resort.rooms.create'            => 'Create rooms',
            'resort.rooms.update'            => 'Update rooms',
            'resort.rooms.delete'            => 'Delete rooms',
            'resort.bookings.view'           => 'View bookings',
            'resort.bookings.create'         => 'Create bookings',
            'resort.bookings.update'         => 'Update bookings',
            'resort.bookings.delete'         => 'Delete bookings',
            'bookings.delete'                => 'Delete bookings (dashboard)',
            'resort.guests.view'             => 'View registered website guests',
            'resort.guests.create'           => 'Create guests',
            'resort.guests.update'           => 'Update guests',
            'resort.guests.activity_log.view' => 'View guest activity log (User Guests only, not staff audit)',
            'resort.checkin.manage'          => 'Manage check-in',
            'resort.checkout.manage'         => 'Manage check-out',
            'resort.payments.view'           => 'View resort payments',
            'resort.payments.create'         => 'Create resort payments',
            'resort.invoices.view'           => 'View resort invoices',
            'resort.facilities.view'         => 'View facilities',
            'resort.facilities.manage'       => 'Manage facilities',
            'resort.gallery.view'            => 'View resort gallery',
            'resort.gallery.manage'          => 'Manage resort gallery',
            'resort.branches.view'           => 'View branches',
            'resort.branches.manage'         => 'Manage branches',

            // ── Restaurant ─────────────────────────────────────────────
            'restaurant.dashboard.view'      => 'View restaurant dashboard',
            'restaurant.staff.view'          => 'View restaurant staff',
            'restaurant.staff.create'        => 'Create restaurant staff',
            'restaurant.staff.update'        => 'Update restaurant staff',
            'restaurant.staff.delete'        => 'Delete restaurant staff',
            'restaurant.menu.view'           => 'View menu',
            'restaurant.menu.manage'         => 'Manage menu',
            'restaurant.categories.view'     => 'View food categories',
            'restaurant.categories.manage'   => 'Manage food categories',
            'restaurant.tables.view'         => 'View tables',
            'restaurant.tables.update'       => 'Update table / reservation status',
            'restaurant.tables.manage'       => 'Manage tables',
            'restaurant.reservations.view'   => 'View table reservations',
            'restaurant.reservations.manage' => 'Manage table reservations',
            'restaurant.orders.view'         => 'View food orders',
            'restaurant.orders.create'       => 'Create food orders',
            'restaurant.orders.update'       => 'Update food orders',
            'restaurant.orders.delete'       => 'Delete food orders',
            'restaurant.orders.override'     => 'Override kitchen order state (e.g. cancel in-prep tickets)',
            'restaurant.billing.view'        => 'View restaurant billing',
            'restaurant.billing.manage'      => 'Manage restaurant billing',
            'restaurant.payments.view'       => 'View restaurant payments',
        ];

        foreach ($permissions as $name => $description) {
            Permission::firstOrCreate(['name' => $name], ['description' => $description]);
        }
    }
}
