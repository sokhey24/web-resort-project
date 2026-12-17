<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    private const INDEX = 'branches_slug_unique';

    public function up(): void
    {
        if (! Schema::hasTable('branches') || ! Schema::hasColumn('branches', 'slug')) {
            return;
        }

        // Walk branches in id order so the oldest row keeps the clean slug on collisions.
        $taken = [];
        $rows = DB::table('branches')->orderBy('id')->get(['id', 'name', 'slug']);

        foreach ($rows as $row) {
            $current = is_string($row->slug) ? trim($row->slug) : '';

            if ($current !== '' && ! isset($taken[$current])) {
                $taken[$current] = true;

                continue;
            }

            // Blank or duplicate slug: derive a unique one from the name (or the id as a last resort).
            $base = Str::slug((string) $row->name) ?: 'branch';
            $slug = $base;
            $i = 2;
            while (isset($taken[$slug])) {
                $slug = "{$base}-{$i}";
                $i++;
            }

            $taken[$slug] = true;
            DB::table('branches')->where('id', $row->id)->update(['slug' => $slug]);
        }

        if (! Schema::hasIndex('branches', self::INDEX)) {
            Schema::table('branches', fn (Blueprint $table) => $table->unique('slug', self::INDEX));
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('branches') && Schema::hasIndex('branches', self::INDEX)) {
            Schema::table('branches', fn (Blueprint $table) => $table->dropUnique(self::INDEX));
        }
    }
};
