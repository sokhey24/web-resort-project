<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Laravel\Sanctum\TransientToken;

class PermissionMiddleware
{
    public function handle(Request $request, Closure $next, string ...$permissions): mixed
    {
        $user = $request->user();

        if (! $user instanceof User) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        $token = $user->currentAccessToken();
        if ($token && ! $token instanceof TransientToken && ! $user->accessTokenVersionIsCurrent($token)) {
            if (method_exists($token, 'delete')) {
                $token->delete();
            }

            return response()->json([
                'message' => 'Security credentials have changed. Please log in again.',
                'code' => 'token_version',
            ], 401);
        }

        $snapshot = $user->cachedPermissionSnapshot();

        if (! empty($snapshot['is_admin'])) {
            return $next($request);
        }

        $effective = $snapshot['permissions'] ?? [];

        foreach ($permissions as $permission) {
            if (in_array($permission, $effective, true)) {
                return $next($request);
            }
        }

        return response()->json(['message' => 'Forbidden. You do not have permission to perform this action.'], 403);
    }
}
