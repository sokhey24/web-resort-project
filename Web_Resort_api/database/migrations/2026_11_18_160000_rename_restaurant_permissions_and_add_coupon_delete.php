<?php

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $renames = [
            'admin.restaurand.view'   => 'admin.restaurant.view',
            'admin.restaurand.create' => 'admin.restaurant.create',
            'admin.restaurand.update' => 'admin.restaurant.update',
            'admin.restaurand.delete' => 'admin.restaurant.delete',
        ];

        foreach ($renames as $from => $to) {
            $existingTarget = DB::table('permissions')->where('name', $to)->exists();
            $existingSource = DB::table('permissions')->where('name', $from)->exists();

            if ($existingSource && ! $existingTarget) {
                DB::table('permissions')->where('name', $from)->update(['name' => $to]);
            } elseif ($existingSource && $existingTarget) {
                $sourceId = DB::table('permissions')->where('name', $from)->value('id');
                $targetId = DB::table('permissions')->where('name', $to)->value('id');

                if ($sourceId && $targetId) {
                    $roleIds = DB::table('permission_role')->where('permission_id', $sourceId)->pluck('role_id');
                    foreach ($roleIds as $roleId) {
                        DB::table('permission_role')->updateOrInsert(
                            ['role_id' => $roleId, 'permission_id' => $targetId],
                            []
                        );
                    }
                    $userRows = DB::table('user_permissions')->where('permission_id', $sourceId)->get();
                    foreach ($userRows as $row) {
                        DB::table('user_permissions')->updateOrInsert(
                            ['user_id' => $row->user_id, 'permission_id' => $targetId],
                            ['effect' => $row->effect, 'updated_at' => now(), 'created_at' => $row->created_at ?? now()]
                        );
                    }
                    DB::table('permission_role')->where('permission_id', $sourceId)->delete();
                    DB::table('user_permissions')->where('permission_id', $sourceId)->delete();
                    DB::table('permissions')->where('id', $sourceId)->delete();
                }
            }
        }

        $couponDelete = Permission::firstOrCreate(
            ['name' => 'admin.coupons.delete'],
            ['description' => 'Delete promotional coupons']
        );

        $admin = Role::where('name', 'admin')->first();
        if ($admin) {
            $admin->permissions()->syncWithoutDetaching([$couponDelete->id]);
        }

        foreach (array_values($renames) as $canonical) {
            if (! Permission::where('name', $canonical)->exists()) {
                Permission::create([
                    'name' => $canonical,
                    'description' => 'Migrated canonical restaurant permission',
                ]);
            }
        }
    }

    public function down(): void
    {
        // No-op: permission renames are not safely reversible without data loss.
    }
};