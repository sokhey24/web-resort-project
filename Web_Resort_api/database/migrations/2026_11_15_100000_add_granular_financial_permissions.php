<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /** @var array<string, string> */
    private const PERMISSIONS = [
        'payments.create' => 'Create payments',
        'payments.update' => 'Update payments',
        'payments.delete' => 'Delete payments',
        'invoices.delete' => 'Delete invoices',
    ];

    public function up(): void
    {
        $now = now();

        foreach (self::PERMISSIONS as $name => $description) {
            DB::table('permissions')->updateOrInsert(
                ['name' => $name],
                ['description' => $description, 'created_at' => $now, 'updated_at' => $now]
            );
        }

        // Keep existing behaviour for roles that could already create payments;
        // update/delete/invoice-delete are NOT auto-granted (admin bypasses permission checks).
        $createId = DB::table('permissions')->where('name', 'payments.create')->value('id');
        $legacyId = DB::table('permissions')->where('name', 'resort.payments.create')->value('id');

        if ($createId && $legacyId) {
            $roleIds = DB::table('permission_role')->where('permission_id', $legacyId)->pluck('role_id');
            foreach ($roleIds as $roleId) {
                DB::table('permission_role')->updateOrInsert(
                    ['role_id' => $roleId, 'permission_id' => $createId],
                    []
                );
            }
        }
    }

    public function down(): void
    {
        $ids = DB::table('permissions')->whereIn('name', array_keys(self::PERMISSIONS))->pluck('id');
        DB::table('permission_role')->whereIn('permission_id', $ids)->delete();
        DB::table('permissions')->whereIn('id', $ids)->delete();
    }
};
