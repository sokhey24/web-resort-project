<?php

namespace App\Console\Commands;

use App\Services\TelegramAlertService;
use Illuminate\Console\Command;

class TelegramTestCommand extends Command
{
    protected $signature = 'telegram:test
        {--chat= : Send to this chat id instead of TELEGRAM_CHAT_ID}
        {--updates : List chats that recently messaged the bot (to find your chat id)}
        {--message= : Custom test text}';

    protected $description = 'Verify the Telegram bot token and chat id by sending a test alert (synchronously)';

    public function handle(TelegramAlertService $telegram): int
    {
        if (trim((string) config('services.telegram.bot_token')) === '') {
            $this->error('TELEGRAM_BOT_TOKEN is not set.');

            return self::FAILURE;
        }

        $me = $telegram->call('getMe');
        if (! ($me['ok'] ?? false)) {
            $this->error('Bot token rejected: '.($me['description'] ?? 'no response'));

            return self::FAILURE;
        }
        $this->info('Token OK — bot @'.($me['result']['username'] ?? '?').' ('.($me['result']['first_name'] ?? '').')');

        if ($this->option('updates')) {
            return $this->listChats($telegram);
        }

        $chatId = trim((string) ($this->option('chat') ?: config('services.telegram.chat_id')));
        if ($chatId === '') {
            $this->error('TELEGRAM_CHAT_ID is not set. Message the bot, then run: php artisan telegram:test --updates');

            return self::FAILURE;
        }

        $text = $this->option('message')
            ? $telegram->e((string) $this->option('message'))
            : implode("\n", [
                '🔔 <b>Solara Resort — test alert</b>',
                'Telegram alerts are connected.',
                '<b>Environment:</b> '.$telegram->e((string) config('app.env')),
                '<b>Alerts enabled:</b> '.(config('services.telegram.enabled') ? 'yes' : 'no (TELEGRAM_ALERTS_ENABLED=false)'),
                '<b>Time:</b> '.now((string) config('resort.timezone', 'Asia/Phnom_Penh'))->format('d M Y H:i'),
            ]);

        $result = $telegram->send($text, false, $chatId);
        if (! $result['ok']) {
            $this->error("Send failed (HTTP {$result['status']}): {$result['description']}");
            if ($result['status'] === 400 || $result['status'] === 403) {
                $this->line('Check the chat id, and that you pressed Start in the bot (or added it to the group).');
            }

            return self::FAILURE;
        }

        $this->info("Test alert delivered to chat {$chatId}.");
        if (! config('services.telegram.enabled')) {
            $this->warn('TELEGRAM_ALERTS_ENABLED is false — live alerts stay off until you enable it.');
        }

        return self::SUCCESS;
    }

    protected function listChats(TelegramAlertService $telegram): int
    {
        $updates = $telegram->call('getUpdates', ['limit' => 50]);
        if (! ($updates['ok'] ?? false)) {
            $this->error('getUpdates failed: '.($updates['description'] ?? 'no response'));

            return self::FAILURE;
        }

        $chats = [];
        foreach ($updates['result'] ?? [] as $update) {
            $chat = $update['message']['chat']
                ?? $update['channel_post']['chat']
                ?? $update['my_chat_member']['chat']
                ?? null;
            if ($chat) {
                $chats[$chat['id']] = [
                    $chat['id'],
                    $chat['type'] ?? '',
                    $chat['title'] ?? trim(($chat['first_name'] ?? '').' '.($chat['last_name'] ?? '')),
                    isset($chat['username']) ? '@'.$chat['username'] : '',
                ];
            }
        }

        if ($chats === []) {
            $this->warn('No chats yet. Open the bot in Telegram, press Start (or send any message / add it to a group), then run this again.');

            return self::SUCCESS;
        }

        $this->table(['chat_id', 'type', 'name', 'username'], array_values($chats));
        $this->line('Put the chat_id in TELEGRAM_CHAT_ID, then run: php artisan telegram:test');

        return self::SUCCESS;
    }
}
