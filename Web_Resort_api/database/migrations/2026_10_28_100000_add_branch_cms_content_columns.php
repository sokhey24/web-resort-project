<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('branches', function (Blueprint $table) {
            if (! Schema::hasColumn('branches', 'name_km')) {
                $table->string('name_km')->nullable()->after('name');
            }
            if (! Schema::hasColumn('branches', 'tagline')) {
                $table->string('tagline')->nullable()->after('description_km');
            }
            if (! Schema::hasColumn('branches', 'tagline_km')) {
                $table->string('tagline_km')->nullable()->after('tagline');
            }
            if (! Schema::hasColumn('branches', 'background_image')) {
                $table->string('background_image')->nullable()->after('cover_image');
            }
            if (! Schema::hasColumn('branches', 'hero_video_url')) {
                $table->string('hero_video_url', 2048)->nullable()->after('background_image');
            }
            if (! Schema::hasColumn('branches', 'hero_video_path')) {
                $table->string('hero_video_path')->nullable()->after('hero_video_url');
            }
            if (! Schema::hasColumn('branches', 'gallery_images')) {
                $table->json('gallery_images')->nullable()->after('hero_video_path');
            }
        });
    }

    public function down(): void
    {
        Schema::table('branches', function (Blueprint $table) {
            foreach (['name_km', 'tagline', 'tagline_km', 'background_image', 'hero_video_url', 'hero_video_path', 'gallery_images'] as $col) {
                if (Schema::hasColumn('branches', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};
