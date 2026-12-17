<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Laravel\Sanctum\TransientToken;

class EnsureTokenVersion
{
    public function handle(Request $request, Closure $next): mixed
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $next($request);
        }

        $token = $user->currentAccessToken();
        if (! $token || $token instanceof TransientToken) {
            return $next($request);
        }

        if ($user->accessTokenVersionIsCurrent($token)) {
            return $next($request);
        }

        if (method_exists($token, 'delete')) {
            $token->delete();
        }

        return response()->json([
            'message' => 'Security credentials have changed. Please log in again.',
            'code' => 'token_version',
        ], 401);
    }
}
