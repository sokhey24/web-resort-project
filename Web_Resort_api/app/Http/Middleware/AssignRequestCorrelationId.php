<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class AssignRequestCorrelationId
{
    public function handle(Request $request, Closure $next): Response
    {
        $incoming = $request->header('X-Correlation-ID') ?? $request->header('X-Request-ID');
        if (! is_string($incoming) || $incoming === '' || strlen($incoming) > 128) {
            $incoming = (string) Str::uuid();
        }

        $request->attributes->set('correlation_id', $incoming);

        $response = $next($request);
        $response->headers->set('X-Correlation-ID', $incoming);

        return $response;
    }
}