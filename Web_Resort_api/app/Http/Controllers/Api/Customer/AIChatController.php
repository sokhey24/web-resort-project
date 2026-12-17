<?php

namespace App\Http\Controllers\Api\Customer;

use App\Http\Controllers\Controller;
use App\Http\Requests\Customer\StoreAIChatRequest;
use App\Models\User;
use App\Services\GeminiConciergeService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

/**
 * Guest AI concierge proxy. Gemini credentials and model selection live server-side
 * (GEMINI_API_KEY, GEMINI_MODEL, GEMINI_FALLBACK_MODEL) — never exposed to the SPA.
 */
class AIChatController extends Controller
{
    public function __construct(protected GeminiConciergeService $concierge) {}

    public function store(StoreAIChatRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $user = $this->resolveChatUser($request);

        try {
            $reply = $this->concierge->generateReply(
                $validated['messages'],
                isset($validated['branch_id']) ? (int) $validated['branch_id'] : null,
                $validated['language'] ?? 'en',
                $validated['catalog_context'] ?? null,
                $validated['branch_name'] ?? null,
                $user,
            );

            return response()->json(['reply' => $reply]);
        } catch (RuntimeException $e) {
            return $this->runtimeErrorResponse($e);
        } catch (Throwable $e) {
            return $this->unexpectedErrorResponse($e);
        }
    }

    public function stream(StoreAIChatRequest $request): StreamedResponse|JsonResponse
    {
        $validated = $request->validated();
        $user = $this->resolveChatUser($request);

        try {
            return response()->stream(function () use ($validated, $user) {
                $this->prepareSseStream();

                try {
                    echo ": open\n\n";
                    $this->flushSseOutput();

                    $stream = $this->concierge->streamReply(
                        $validated['messages'],
                        isset($validated['branch_id']) ? (int) $validated['branch_id'] : null,
                        $validated['language'] ?? 'en',
                        $validated['catalog_context'] ?? null,
                        $validated['branch_name'] ?? null,
                        $user,
                    );

                    foreach ($stream as $delta) {
                        $this->writeSseData(['text' => $delta]);
                    }
                } catch (\Throwable $e) {
                    Log::warning('AI concierge stream interrupted or failed', [
                        'error' => $e->getMessage(),
                    ]);

                    $this->writeSseErrorEvent();
                }

                $this->writeSseDone();
            }, 200, $this->sseResponseHeaders());
        } catch (RuntimeException $e) {
            return $this->runtimeErrorResponse($e);
        } catch (Throwable $e) {
            return $this->unexpectedErrorResponse($e);
        }
    }

    /**
     * @return array<string, string>
     */
    protected function sseResponseHeaders(): array
    {
        return [
            'Content-Type' => 'text/event-stream',
            'Cache-Control' => 'no-cache, no-store, must-revalidate',
            'Connection' => 'keep-alive',
            'X-Accel-Buffering' => 'no',
        ];
    }

    protected function prepareSseStream(): void
    {
        if (function_exists('apache_setenv')) {
            @apache_setenv('no-gzip', '1');
        }

        @ini_set('output_buffering', 'off');
        @ini_set('zlib.output_compression', 'off');
        @ini_set('implicit_flush', '1');

        while (ob_get_level() > 0) {
            ob_end_flush();
        }
    }

    protected function flushSseOutput(): void
    {
        while (ob_get_level() > 0) {
            ob_flush();
        }
        flush();
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    protected function writeSseData(array $payload): void
    {
        echo 'data: '.json_encode($payload, JSON_UNESCAPED_UNICODE)."\n\n";
        $this->flushSseOutput();
    }

    protected function writeSseErrorEvent(
        string $message = 'Concierge service temporarily unavailable',
    ): void {
        echo "event: error\n";
        echo 'data: '.json_encode([
            'error' => 'concierge_unavailable',
            'message' => $message,
        ], JSON_UNESCAPED_UNICODE)."\n\n";
        $this->flushSseOutput();
    }

    protected function writeSseDone(): void
    {
        echo "data: [DONE]\n\n";
        $this->flushSseOutput();
    }

    protected function resolveChatUser(StoreAIChatRequest $request): ?User
    {
        $user = $request->user() ?? auth('sanctum')->user();

        return $user instanceof User ? $user : null;
    }

    protected function runtimeErrorResponse(RuntimeException $e): JsonResponse
    {
        if (str_contains($e->getMessage(), 'not configured')) {
            return response()->json([
                'message' => 'AI concierge is temporarily unavailable.',
            ], 503);
        }

        Log::warning('Gemini concierge runtime error', [
            'error' => $e->getMessage(),
        ]);

        return response()->json([
            'message' => 'Unable to complete your request. Please try again shortly.',
        ], 502);
    }

    protected function unexpectedErrorResponse(Throwable $e): JsonResponse
    {
        Log::error('Gemini concierge unexpected error', [
            'error' => $e->getMessage(),
        ]);

        return response()->json([
            'message' => 'Unable to complete your request. Please try again shortly.',
        ], 502);
    }
}
