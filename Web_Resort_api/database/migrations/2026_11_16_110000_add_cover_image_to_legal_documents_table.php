<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('legal_documents', function (Blueprint $table) {
            if (! Schema::hasColumn('legal_documents', 'cover_image')) {
                $table->string('cover_image', 1000)->nullable()->after('summary_km');
            }
        });
    }

    public function down(): void
    {
        Schema::table('legal_documents', function (Blueprint $table) {
            if (Schema::hasColumn('legal_documents', 'cover_image')) {
                $table->dropColumn('cover_image');
            }
        });
    }
};