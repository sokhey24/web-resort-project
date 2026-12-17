<?php

namespace App\Services;

use App\Jobs\SendTelegramAlertJob;
use App\Models\Booking;
use App\Models\FoodOrder;
use App\Models\Payment;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Best-effort Telegram operations alerts. Nothing here may throw into a guest flow:
 * every public entry point swallows failures and logs a warning instead.
 */
class TelegramAlertService
{
    /** Telegram rejects messages longer than this. */
    public const MAX_MESSAGE_LENGTH = 4096;

    public const DIVIDER = '━━━━━━━━━━━━━━━━━━━━';

    public function enabled(): bool
    {
        return (bool) config('services.telegram.enabled') && $this->configured();
    }

    public function configured(): bool
    {
        return trim((string) config('services.telegram.bot_token')) !== ''
            && trim((string) config('services.telegram.chat_id')) !== '';
    }

    /**
     * Queue an alert after the surrounding transaction commits. Never throws.
     */
    public function queue(string $html, bool $silent = false): void
    {
        if (! $this->enabled()) {
            return;
        }

        try {
            SendTelegramAlertJob::dispatch($html, $silent)
                ->onQueue((string) config('services.telegram.queue', 'default'))
                ->afterCommit();
        } catch (\Throwable $e) {
            Log::warning('Telegram alert could not be queued', [
                'exception' => $e::class,
                'error' => $e->getMessage(),
            ]);
        }
    }

    /**
     * Send one HTML message synchronously. Never throws.
     *
     * @return array{ok: bool, retryable: bool, retry_after: ?int, status: ?int, description: ?string}
     */
    public function send(string $html, bool $silent = false, ?string $chatId = null): array
    {
        $token = trim((string) config('services.telegram.bot_token'));
        $chatId ??= trim((string) config('services.telegram.chat_id'));

        if ($token === '' || $chatId === '') {
            return $this->result(false, false, null, null, 'Telegram bot token or chat id is not configured.');
        }

        try {
            $response = Http::timeout((int) config('services.telegram.timeout', 5))
                ->acceptJson()
                ->asJson()
                ->post($this->endpoint($token, 'sendMessage'), [
                    'chat_id' => $chatId,
                    'text' => $this->truncate($html),
                    'parse_mode' => 'HTML',
                    'disable_web_page_preview' => true,
                    'disable_notification' => $silent,
                ]);
        } catch (\Throwable $e) {
            Log::warning('Telegram alert failed: transport error', [
                'exception' => $e::class,
                'error' => $e->getMessage(),
            ]);

            return $this->result(false, true, null, null, $e->getMessage());
        }

        if ($response->successful() && $response->json('ok') === true) {
            return $this->result(true, false, null, $response->status(), null);
        }

        $status = $response->status();
        $description = (string) ($response->json('description') ?? $response->body());
        $retryAfter = $response->json('parameters.retry_after');

        Log::warning('Telegram alert rejected', [
            'status' => $status,
            'description' => $description,
        ]);

        // 429 and 5xx are transient; 400/401/403 (bad chat id, revoked token, bot blocked) are not.
        return $this->result(
            false,
            $status === 429 || $status >= 500,
            is_numeric($retryAfter) ? (int) $retryAfter : null,
            $status,
            $description
        );
    }

    /**
     * Raw Bot API GET call for diagnostics (`telegram:test`). Never throws.
     *
     * @return array<string, mixed>|null
     */
    public function call(string $method, array $query = []): ?array
    {
        $token = trim((string) config('services.telegram.bot_token'));
        if ($token === '') {
            return null;
        }

        try {
            $response = Http::timeout((int) config('services.telegram.timeout', 5))
                ->acceptJson()
                ->get($this->endpoint($token, $method), $query);

            return $response->json() ?? ['ok' => false, 'description' => 'HTTP '.$response->status()];
        } catch (\Throwable $e) {
            return ['ok' => false, 'description' => $e->getMessage()];
        }
    }

    // ---------------------------------------------------------------- Alert triggers

    public function bookingPaid(Booking $booking, Payment $payment): void
    {
        $this->guarded(fn () => $this->queue($this->bookingPaidMessage($booking, $payment)));
    }

    public function bookingConfirmed(Booking $booking): void
    {
        $this->guarded(fn () => $this->queue($this->bookingConfirmedMessage($booking)));
    }

    public function reconciliationRequired(Booking $booking, ?Payment $payment, string $reason): void
    {
        $this->guarded(fn () => $this->queue($this->reconciliationMessage($booking, $payment, $reason)));
    }

    public function foodOrderPlaced(FoodOrder $order): void
    {
        $this->guarded(fn () => $this->queue($this->foodOrderMessage($order)));
    }

    public function bookingCancelled(Booking $booking): void
    {
        $this->guarded(fn () => $this->queue($this->bookingCancelledMessage($booking)));
    }

    // ---------------------------------------------------------------- Message templates

    public function bookingPaidMessage(Booking $booking, Payment $payment): string
    {
        $method = $this->paymentMethod($payment);
        [$paid, $refunded] = $this->moneyCollected($booking);
        $balance = max(0.0, round((float) $booking->total_amount - ($paid - $refunded), 2));

        $total = $balance > 0.009
            ? $this->bold($this->money($booking->total_amount)).' '.$this->e("({$this->money($payment->amount, $payment->currency)} paid via {$method})")
            : $this->bold($this->money($booking->total_amount)).' '.$this->e("(Paid via {$method})");

        return $this->bookingTemplate($booking, $total, $balance > 0.009 ? $this->money($balance) : null);
    }

    public function bookingConfirmedMessage(Booking $booking): string
    {
        $latest = $booking->payments()->where('status', 'paid')->latest('id')->first();
        [$paid, $refunded] = $this->moneyCollected($booking);
        $balance = max(0.0, round((float) $booking->total_amount - ($paid - $refunded), 2));
        $note = match (true) {
            $latest !== null => 'Paid via '.$this->paymentMethod($latest),
            $balance > 0.009 => 'Pay at hotel · unpaid',
            default => 'No payment due',
        };

        return $this->bookingTemplate(
            $booking,
            $this->bold($this->money($booking->total_amount)).' '.$this->e("({$note})"),
            $balance > 0.009 && $latest !== null ? $this->money($balance) : null
        );
    }

    public function reconciliationMessage(Booking $booking, ?Payment $payment, string $reason): string
    {
        $booking->loadMissing(['user', 'guest', 'branch']);

        return $this->lines([
            '🚨 <b>ACTION REQUIRED: RECONCILIATION</b>',
            self::DIVIDER,
            $this->field('Booking Ref', $this->code($this->ref($booking))),
            $this->row('Issue', $reason),
            $this->row('Status', ucwords(str_replace('_', ' ', (string) $booking->status))),
            $payment ? $this->field('Channel', $this->channel($payment)) : null,
            $payment
                ? $this->field('Amount', $this->bold($this->money($payment->paid_amount ?: $payment->amount, $payment->currency)))
                : $this->field('Amount', $this->bold($this->money($booking->total_amount))),
            $this->row('Guest', $this->guestLabel($booking)),
            $this->row('Email', $this->guestEmail($booking)),
            $this->row('Branch', $booking->branch?->name),
            self::DIVIDER,
            '👉 <i>Please review in Admin Dashboard → Payments</i>',
            $this->timestamp(),
        ]);
    }

    public function foodOrderMessage(FoodOrder $order): string
    {
        $order->loadMissing(['user', 'branch', 'orderItems', 'booking.rooms', 'restaurantTable']);

        $items = $order->orderItems
            ->take(15)
            ->map(fn ($line) => '• '.$this->e((string) $line->item_name).' × '.((int) $line->quantity))
            ->implode("\n");
        if ($order->orderItems->count() > 15) {
            $items .= "\n• … ".($order->orderItems->count() - 15).' more';
        }

        if ($order->fulfillment_type === 'room_delivery') {
            $room = $order->booking?->rooms?->pluck('room_number')->filter()->implode(', ');
            $type = 'Room Delivery'.($room ? " (Room {$room})" : '');
        } else {
            $table = $order->restaurantTable?->table_number;
            $type = 'Dine-in'.($table ? " (Table {$table})" : '');
        }

        $payment = match (true) {
            $order->paid_at !== null => 'Paid via '.$this->foodPaymentMethod($order->payment_method),
            $order->payment_method === 'charge_to_room' => 'Charge to Room',
            $order->payment_method === 'khqr' => 'KHQR · awaiting payment',
            $order->payment_method === 'card' => 'Card · awaiting payment',
            $order->payment_method === 'cash' => 'Cash · collect on delivery',
            default => $this->foodPaymentMethod($order->payment_method).' · unpaid',
        };

        return $this->lines([
            '🍽️ <b>NEW FOOD ORDER</b>',
            self::DIVIDER,
            $this->field('Order', $this->code($order->order_code ?: '#'.$order->id)),
            $this->row('Branch', $order->branch?->name),
            $this->row('Type', $type),
            $this->row('Guest', $order->user ? trim($order->user->name.($order->user->phone ? " ({$order->user->phone})" : '')) : null),
            $this->row('Email', $order->user?->email),
            $items !== '' ? "<b>Items:</b>\n{$items}" : null,
            $order->note ? $this->row('Note', $order->note) : null,
            $this->field('Total', $this->bold($this->money($order->total)).' '.$this->e("({$payment})")),
            self::DIVIDER,
            $this->timestamp(),
        ]);
    }

    public function bookingCancelledMessage(Booking $booking): string
    {
        $booking->loadMissing(['user', 'guest', 'branch']);
        [$paid, $refunded] = $this->moneyCollected($booking);

        return $this->lines([
            '❌ <b>BOOKING CANCELLED</b>',
            self::DIVIDER,
            $this->field('Ref', $this->code($this->ref($booking))),
            $this->row('Branch', $booking->branch?->name),
            $this->row('Guest', $this->guestLabel($booking)),
            $this->row('Email', $this->guestEmail($booking)),
            $this->row('Stay', $this->stay($booking)),
            $this->row('Reason', trim((string) $booking->cancellation_reason) ?: 'No reason given'),
            $this->row('Amount', $this->money($booking->total_amount)),
            $paid > 0.009 ? $this->row('Paid', $this->money($paid)) : null,
            $refunded > 0.009 ? $this->row('Refunded', $this->money($refunded)) : null,
            $paid - $refunded > 0.009 ? '⚠️ <i>Payment held · refund decision needed</i>' : null,
            self::DIVIDER,
            $this->timestamp(),
        ]);
    }

    /** Shared layout for "booking confirmed", whether payment- or staff-driven. */
    protected function bookingTemplate(Booking $booking, string $totalHtml, ?string $balanceDue): string
    {
        $booking->loadMissing(['user', 'guest', 'branch', 'rooms.roomType']);

        return $this->lines([
            '🏨 <b>NEW BOOKING CONFIRMED</b>',
            self::DIVIDER,
            $this->field('Ref', $this->code($this->ref($booking))),
            $this->row('Branch', $booking->branch?->name),
            $this->row('Guest', $this->guestLabel($booking)),
            $this->row('Email', $this->guestEmail($booking)),
            $this->row('Room', $this->roomSummary($booking)),
            $this->row('Stay', $this->stay($booking)),
            $this->field('Total', $totalHtml),
            $balanceDue ? $this->row('Balance due', $balanceDue) : null,
            self::DIVIDER,
            $this->timestamp(),
        ]);
    }

    // ---------------------------------------------------------------- Helpers

    /** Escape untrusted text for Telegram's HTML parse mode. */
    public function e(?string $value): string
    {
        return htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8');
    }

    protected function guarded(callable $fn): void
    {
        try {
            $fn();
        } catch (\Throwable $e) {
            Log::warning('Telegram alert could not be prepared', [
                'exception' => $e::class,
                'error' => $e->getMessage(),
            ]);
        }
    }

    /** Label with an escaped plain-text value; omitted when the value is empty. */
    protected function row(string $label, mixed $value): ?string
    {
        $text = trim((string) $value);

        return $text === '' ? null : $this->field($label, $this->e($text));
    }

    /** Label with a value that is already safe HTML. */
    protected function field(string $label, string $html): string
    {
        return '<b>'.$this->e($label).':</b> '.$html;
    }

    protected function bold(string $text): string
    {
        return '<b>'.$this->e($text).'</b>';
    }

    protected function code(string $text): string
    {
        return '<code>'.$this->e($text).'</code>';
    }

    /** @param  list<?string>  $lines */
    protected function lines(array $lines): string
    {
        return implode("\n", array_filter($lines, fn ($line) => $line !== null));
    }

    protected function ref(Booking $booking): string
    {
        return $booking->booking_code ?: '#'.$booking->id;
    }

    protected function money(mixed $amount, ?string $currency = 'USD'): string
    {
        $code = strtoupper((string) ($currency ?: 'USD'));
        $value = number_format((float) $amount, $code === 'KHR' ? 0 : 2);

        return $code === 'USD' ? '$'.$value : "{$value} {$code}";
    }

    /** "Sophea Chan (012 345 678)" */
    protected function guestLabel(Booking $booking): string
    {
        $user = $booking->user;
        $profile = $booking->guest;

        $name = trim((string) ($user?->name ?: trim(($profile?->first_name ?? '').' '.($profile?->last_name ?? ''))));
        if ($name === '') {
            return 'Walk-in guest';
        }

        $phone = $user?->phone ?: $profile?->phone;

        return $phone ? "{$name} ({$phone})" : $name;
    }

    protected function guestEmail(Booking $booking): ?string
    {
        return $booking->user?->email ?: $booking->guest?->email;
    }

    /** "Deluxe King × 1 (Room 204)" grouped by room type. */
    protected function roomSummary(Booking $booking): string
    {
        return $booking->rooms
            ->groupBy(fn ($room) => $room->roomType?->name ?: 'Room')
            ->map(function ($rooms, $type) {
                $numbers = $rooms->pluck('room_number')->filter()->implode(', ');

                return "{$type} × {$rooms->count()}".($numbers ? " (Room {$numbers})" : '');
            })
            ->implode(', ');
    }

    protected function stay(Booking $booking): string
    {
        $in = $this->date($booking->check_in);
        $out = $this->date($booking->check_out);
        if (! $in || ! $out) {
            return '';
        }
        $nights = (int) $booking->nights;

        return "{$in} → {$out}".($nights > 0 ? " ({$nights} night".($nights === 1 ? '' : 's').')' : '');
    }

    protected function date(mixed $value): ?string
    {
        if (! $value) {
            return null;
        }

        try {
            $date = $value instanceof CarbonInterface ? $value : \Carbon\Carbon::parse($value);

            return $date->timezone($this->timezone())->format('d M Y');
        } catch (\Throwable) {
            return (string) $value;
        }
    }

    protected function paymentMethod(Payment $payment): string
    {
        return match (true) {
            $payment->gateway === 'bakong' || $payment->method === 'qr_code' => 'Bakong KHQR',
            $payment->gateway === 'stripe' => 'Card (Stripe)'.($payment->card_last4 ? ' ····'.$payment->card_last4 : ''),
            default => ucwords(str_replace('_', ' ', (string) ($payment->payment_method ?: $payment->method ?: 'other'))),
        };
    }

    /** Payment channel with the reference finance needs to look it up. */
    protected function channel(Payment $payment): string
    {
        if ($payment->gateway === 'stripe') {
            $ref = $payment->transaction_ref ?: $payment->payment_reference;

            return 'Stripe'.($ref ? ' ('.$this->code((string) $ref).')' : '');
        }

        if ($payment->gateway === 'bakong' || $payment->method === 'qr_code') {
            $ref = $payment->bakong_hash ?: $payment->transaction_ref ?: $payment->khqr_md5;

            return 'Bakong KHQR'.($ref ? ' ('.$this->code((string) $ref).')' : '');
        }

        return $this->e($this->paymentMethod($payment)).($payment->payment_id ? ' ('.$this->code((string) $payment->payment_id).')' : '');
    }

    protected function foodPaymentMethod(?string $method): string
    {
        return match ((string) $method) {
            'khqr' => 'KHQR',
            'charge_to_room' => 'Charge to Room',
            'cash' => 'Cash',
            'card', 'stripe' => 'Card',
            default => ucwords(str_replace('_', ' ', (string) $method)) ?: 'Unknown',
        };
    }

    /** @return array{0: float, 1: float} money captured and refunded on the booking */
    protected function moneyCollected(Booking $booking): array
    {
        $payments = $booking->payments()->whereIn('status', ['paid', 'refunded'])->get(['paid_amount', 'amount', 'refund_amount']);

        return [
            (float) $payments->sum(fn ($p) => (float) ($p->paid_amount ?: $p->amount)),
            (float) $payments->sum('refund_amount'),
        ];
    }

    protected function timezone(): string
    {
        return (string) config('resort.timezone', 'Asia/Phnom_Penh');
    }

    /** "🕒 14 Dec 2026, 01:20 AM (ICT)" in the resort's timezone. */
    protected function timestamp(): string
    {
        $now = now($this->timezone());
        $zone = in_array($this->timezone(), ['Asia/Phnom_Penh', 'Asia/Bangkok', 'Asia/Ho_Chi_Minh', 'Asia/Vientiane'], true)
            ? 'ICT'
            : $now->format('T');

        return '🕒 <i>'.$now->format('d M Y, h:i A').' ('.$this->e($zone).')</i>';
    }

    protected function truncate(string $html): string
    {
        if (mb_strlen($html) <= self::MAX_MESSAGE_LENGTH) {
            return $html;
        }

        // Cut on a line boundary so no HTML tag is left open.
        $cut = mb_substr($html, 0, self::MAX_MESSAGE_LENGTH - 20);
        $lastBreak = mb_strrpos($cut, "\n");

        return ($lastBreak !== false ? mb_substr($cut, 0, $lastBreak) : strip_tags($cut))."\n…(truncated)";
    }

    protected function endpoint(string $token, string $method): string
    {
        return rtrim((string) config('services.telegram.api_base', 'https://api.telegram.org'), '/')
            ."/bot{$token}/{$method}";
    }

    /** @return array{ok: bool, retryable: bool, retry_after: ?int, status: ?int, description: ?string} */
    protected function result(bool $ok, bool $retryable, ?int $retryAfter, ?int $status, ?string $description): array
    {
        return [
            'ok' => $ok,
            'retryable' => $retryable,
            'retry_after' => $retryAfter,
            'status' => $status,
            'description' => $description,
        ];
    }
}
