<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withCommands([
        __DIR__.'/../app/Console/Commands',
    ])
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withSchedule(function (\Illuminate\Console\Scheduling\Schedule $schedule): void {
        // Scheduled closures defined in routes/console.php are auto-registered.
        // Add Artisan-command-based schedules here if needed.
    })
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'role'       => \App\Http\Middleware\RoleMiddleware::class,
            'permission' => \App\Http\Middleware\PermissionMiddleware::class,
            'reports.access' => \App\Http\Middleware\ReportsAccessMiddleware::class,
            'dashboard.access' => \App\Http\Middleware\DashboardAccessMiddleware::class,
            'optional.sanctum' => \App\Http\Middleware\OptionalSanctumAuth::class,
            'token.version' => \App\Http\Middleware\EnsureTokenVersion::class,
        ]);
        $middleware->api(prepend: [
            \Illuminate\Http\Middleware\HandleCors::class,
            \App\Http\Middleware\AssignRequestCorrelationId::class,
            \App\Http\Middleware\SetLocale::class,
        ]);
        // API-only app: return 401 JSON for guests — do not redirect to a missing web `login` route.
        $middleware->redirectGuestsTo(fn () => null);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        // Never leak Eloquent class names ("No query results for model [App\Models\Branch]") to API clients.
        // Note: the framework converts ModelNotFoundException into NotFoundHttpException *before* render
        // callbacks run, so we match the converted exception and inspect the original via getPrevious().
        $exceptions->render(function (\Symfony\Component\HttpKernel\Exception\NotFoundHttpException $e, $request) {
            $isModelMiss = $e->getPrevious() instanceof \Illuminate\Database\Eloquent\ModelNotFoundException;

            if ($isModelMiss && ($request->is('api/*') || $request->expectsJson())) {
                return response()->json([
                    'message' => 'The requested destination or resource was not found.',
                ], 404);
            }
        });

        $safeDatabaseResponse = function ($request) {
            if (! ($request->is('api/*') || $request->expectsJson())) {
                return null;
            }

            if (config('app.debug')) {
                return null;
            }

            $payload = [
                'message' => 'Service temporarily unavailable. Please try again later.',
            ];
            $cid = $request->attributes->get('correlation_id');
            if (is_string($cid) && $cid !== '') {
                $payload['correlation_id'] = $cid;
            }

            return response()->json($payload, 503);
        };

        $exceptions->render(function (\Illuminate\Database\QueryException $e, $request) use ($safeDatabaseResponse) {
            $response = $safeDatabaseResponse($request);
            if ($response !== null) {
                report($e);

                return $response;
            }
        });

        $exceptions->render(function (\PDOException $e, $request) use ($safeDatabaseResponse) {
            $response = $safeDatabaseResponse($request);
            if ($response !== null) {
                report($e);

                return $response;
            }
        });

        $exceptions->render(function (\Illuminate\Validation\ValidationException $e, $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                \App\Support\OperationalLogger::logBookingValidationFailure($request, $e);
            }
        });

        $exceptions->render(function (\App\Exceptions\RoomUnavailableException $e, $request) {
            \App\Support\OperationalLogger::logBookingAvailabilityConflict($request, $e);

            return $e->toResponse($request);
        });
    })->create();
