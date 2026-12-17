<?php

namespace Tests\Feature;

use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use PDOException;
use Tests\TestCase;

class AuthLoginDatabaseFailureTest extends TestCase
{
    public function test_login_returns_safe_503_json_when_database_unavailable_and_debug_disabled(): void
    {
        config(['app.debug' => false]);

        DB::listen(function (): void {
            static $simulated = false;
            if ($simulated) {
                return;
            }
            $simulated = true;

            throw new QueryException(
                config('database.default'),
                'select * from `users` where LOWER(email) = ? limit 1',
                ['probe-user@example.com'],
                new PDOException('SQLSTATE[HY000] [2002] Connection refused (simulated)')
            );
        });

        $probeEmail = 'probe-user@example.com';

        $response = $this->postJson('/api/auth/login', [
            'email' => $probeEmail,
            'password' => 'secret',
        ]);

        $response->assertStatus(503);
        $response->assertJson([
            'message' => 'Service temporarily unavailable. Please try again later.',
        ]);

        $body = (string) $response->getContent();
        $this->assertStringNotContainsString('SQLSTATE', $body);
        $this->assertStringNotContainsString($probeEmail, $body);
    }

    public function test_login_returns_safe_503_json_when_host_not_allowed_1130_and_debug_disabled(): void
    {
        config(['app.debug' => false]);

        DB::listen(function (): void {
            static $simulated = false;
            if ($simulated) {
                return;
            }
            $simulated = true;

            throw new QueryException(
                config('database.default'),
                'select * from `users` where LOWER(email) = ? limit 1',
                ['probe-user@example.com'],
                new PDOException('SQLSTATE[HY000] [1130] Host \'localhost\' is not allowed to connect to this MariaDB server')
            );
        });

        $probeEmail = 'probe-user@example.com';

        $response = $this->postJson('/api/auth/login', [
            'email' => $probeEmail,
            'password' => 'secret',
        ]);

        $response->assertStatus(503);
        $response->assertJson([
            'message' => 'Service temporarily unavailable. Please try again later.',
        ]);

        $body = (string) $response->getContent();
        $this->assertStringNotContainsString('SQLSTATE', $body);
        $this->assertStringNotContainsString('1130', $body);
        $this->assertStringNotContainsString('MariaDB', $body);
        $this->assertStringNotContainsString('localhost', $body);
        $this->assertStringNotContainsString($probeEmail, $body);
    }
}