<?php

use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Ciphertext is far longer than varchar(255)-sized plaintext identifiers.
        Schema::table('guests', function (Blueprint $table) {
            $table->text('passport_number')->nullable()->change();
            $table->text('id_number')->nullable()->change();
        });

        // The model now uses the `encrypted` cast; encrypt any existing plaintext values in place
        // (values that already decrypt are left untouched so the migration is re-runnable).
        DB::table('guests')->orderBy('id')->chunkById(200, function ($rows) {
            foreach ($rows as $row) {
                $updates = [];
                foreach (['passport_number', 'id_number'] as $column) {
                    $value = $row->{$column};
                    if ($value === null || $value === '') {
                        continue;
                    }
                    try {
                        Crypt::decryptString($value);
                    } catch (DecryptException) {
                        $updates[$column] = Crypt::encryptString($value);
                    }
                }
                if ($updates !== []) {
                    DB::table('guests')->where('id', $row->id)->update($updates);
                }
            }
        });
    }

    public function down(): void
    {
        // Restore plaintext before narrowing the columns back.
        DB::table('guests')->orderBy('id')->chunkById(200, function ($rows) {
            foreach ($rows as $row) {
                $updates = [];
                foreach (['passport_number', 'id_number'] as $column) {
                    $value = $row->{$column};
                    if ($value === null || $value === '') {
                        continue;
                    }
                    try {
                        $updates[$column] = mb_substr(Crypt::decryptString($value), 0, 255);
                    } catch (DecryptException) {
                        // already plaintext
                    }
                }
                if ($updates !== []) {
                    DB::table('guests')->where('id', $row->id)->update($updates);
                }
            }
        });

        Schema::table('guests', function (Blueprint $table) {
            $table->string('passport_number')->nullable()->change();
            $table->string('id_number')->nullable()->change();
        });
    }
};
