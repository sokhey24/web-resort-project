<?php

namespace App\Jobs;

use App\Services\TelegramAlertService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;

/**
 * Delivers one Telegram alert. Transient failures (429 / 5xx / network) are retried by
 * releasing back onto the queue; the job itself never throws, so even the `sync` driver
 * cannot surface a Telegram outage to the request that triggered the alert.
 */
class SendTelegramAlertJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public int $backoff = 10;

    public int $timeout = 30;

    public function __construct(
        public readonly string $html,
        public readonly bool $silent = false,
    ) {}

    public function handle(TelegramAlertService $telegram): void
    {
        $result = $telegram->send($this->html, $this->silent);
        if ($result['ok']) {
            return;
        }

        $attempt = $this->job ? $this->attempts() : 1;
        $releasable = $this->job && $this->job->getConnectionName() !== 'sync';

        if ($result['retryable'] && $releasable && $attempt < $this->tries) {
            $this->release(max($this->backoff, (int) ($result['retry_after'] ?? 0)));

            return;
        }

        Log::warning('Telegram alert dropped', [
            'attempts' => $attempt,
            'status' => $result['status'],
            'description' => $result['description'],
        ]);
    }

    public function failed(\Throwable $e): void
    {
        Log::warning('Telegram alert job failed', [
            'exception' => $e::class,
            'error' => $e->getMessage(),
        ]);
    }
}
