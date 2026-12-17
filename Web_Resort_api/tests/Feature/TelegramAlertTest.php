<?php

namespace Tests\Feature;

use App\Events\BookingPaid;
use App\Events\BookingReconciliationRequiredEvent;
use App\Events\BookingStatusChanged;
use App\Jobs\SendTelegramAlertJob;
use App\Models\Booking;
use App\Models\Branch;
use App\Models\FoodCategory;
use App\Models\Guest;
use App\Models\MenuItem;
use App\Models\Payment;
use App\Models\Resort;
use App\Models\Role;
use App\Models\User;
use App\Services\TelegramAlertService;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TelegramAlertTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        config([
            'services.telegram.enabled' => true,
            'services.telegram.bot_token' => '123456:TEST-TOKEN',
            'services.telegram.chat_id' => '-1001234567890',
            'services.telegram.timeout' => 5,
            'services.telegram.api_base' => 'https://api.telegram.org',
        ]);
        Mail::fake();
    }

    protected function branch(): Branch
    {
        $resort = Resort::create(['name' => 'Solara', 'slug' => 'solara-tg-'.uniqid(), 'address' => 'a', 'city' => 'c']);

        return Branch::create(['resort_id' => $resort->id, 'name' => 'Kep Beach', 'address' => 'a', 'status' => 'active']);
    }

    protected function booking(array $overrides = []): Booking
    {
        $branch = $this->branch();
        $user = User::create([
            'name' => $overrides['guest_name'] ?? 'Dara Sok',
            'email' => 'guest-tg-'.uniqid().'@example.com',
            'password' => bcrypt('x'),
        ]);
        unset($overrides['guest_name']);
        // Other BookingPaid listeners post to the folio, which needs a guest profile.
        $guest = Guest::create([
            'guest_code' => 'GST-TG'.strtoupper(substr(uniqid(), -6)),
            'first_name' => 'Dara',
            'last_name' => 'Sok',
            'user_id' => $user->id,
        ]);

        return Booking::create(array_merge([
            'user_id' => $user->id,
            'guest_id' => $guest->id,
            'booking_code' => 'BK-TG'.strtoupper(substr(uniqid(), -5)),
            'resort_id' => $branch->resort_id,
            'branch_id' => $branch->id,
            'check_in' => now()->addDays(3)->toDateString(),
            'check_out' => now()->addDays(5)->toDateString(),
            'adults' => 2,
            'nights' => 2,
            'subtotal' => 240,
            'total_amount' => 240,
            'balance_due' => 0,
            'status' => 'pending',
        ], $overrides));
    }

    protected function payment(Booking $booking, array $overrides = []): Payment
    {
        return Payment::create(array_merge([
            'booking_id' => $booking->id,
            'user_id' => $booking->user_id,
            'amount' => 240,
            'paid_amount' => 240,
            'currency' => 'USD',
            'status' => 'paid',
            'method' => 'qr_code',
            'gateway' => 'bakong',
            'paid_at' => now(),
        ], $overrides));
    }

    /** @return list<SendTelegramAlertJob> */
    protected function pushedAlerts(): array
    {
        return Queue::pushed(SendTelegramAlertJob::class)->all();
    }

    public function test_send_posts_html_message_to_bot_api(): void
    {
        Http::fake(['api.telegram.org/*' => Http::response(['ok' => true, 'result' => ['message_id' => 1]])]);

        $result = app(TelegramAlertService::class)->send('<b>Hello</b>');

        $this->assertTrue($result['ok']);
        Http::assertSent(function (Request $request) {
            return $request->url() === 'https://api.telegram.org/bot123456:TEST-TOKEN/sendMessage'
                && $request['chat_id'] === '-1001234567890'
                && $request['parse_mode'] === 'HTML'
                && $request['text'] === '<b>Hello</b>'
                && $request['disable_web_page_preview'] === true;
        });
    }

    public function test_send_never_throws_and_logs_on_outage(): void
    {
        Log::spy();
        Http::fake(['api.telegram.org/*' => Http::response(['ok' => false, 'description' => 'Bad Gateway'], 502)]);

        $result = app(TelegramAlertService::class)->send('x');

        $this->assertFalse($result['ok']);
        $this->assertTrue($result['retryable']);
        Log::shouldHaveReceived('warning')->withArgs(fn ($msg) => $msg === 'Telegram alert rejected')->once();

        Http::fake(fn () => throw new \Illuminate\Http\Client\ConnectionException('timed out'));
        $result = app(TelegramAlertService::class)->send('x');
        $this->assertFalse($result['ok']);
        $this->assertTrue($result['retryable']);
    }

    public function test_bad_chat_id_is_not_retried(): void
    {
        Http::fake(['api.telegram.org/*' => Http::response(['ok' => false, 'description' => 'Bad Request: chat not found'], 400)]);

        $result = app(TelegramAlertService::class)->send('x');

        $this->assertFalse($result['retryable']);
        $this->assertSame('Bad Request: chat not found', $result['description']);
    }

    public function test_job_swallows_failures_even_on_sync_queue(): void
    {
        Log::spy();
        Http::fake(['api.telegram.org/*' => Http::response(['ok' => false, 'description' => 'Forbidden: bot was blocked'], 403)]);

        SendTelegramAlertJob::dispatchSync('hello');

        Log::shouldHaveReceived('warning')->withArgs(fn ($msg) => $msg === 'Telegram alert dropped')->once();
    }

    public function test_job_retry_policy(): void
    {
        $job = new SendTelegramAlertJob('x');

        $this->assertSame(3, $job->tries);
        $this->assertSame(10, $job->backoff);
        $this->assertInstanceOf(\Illuminate\Contracts\Queue\ShouldQueue::class, $job);
    }

    public function test_booking_paid_queues_one_formatted_alert(): void
    {
        Queue::fake();
        $booking = $this->booking();
        $payment = $this->payment($booking);

        event(new BookingPaid($booking->id, $payment->id));
        event(new BookingPaid($booking->id, $payment->id));

        $alerts = $this->pushedAlerts();
        $this->assertCount(1, $alerts);
        $html = $alerts[0]->html;
        $this->assertStringStartsWith("🏨 <b>NEW BOOKING CONFIRMED</b>\n".TelegramAlertService::DIVIDER, $html);
        $this->assertStringContainsString("<b>Ref:</b> <code>{$booking->booking_code}</code>", $html);
        $this->assertStringContainsString("<b>Guest:</b> Dara Sok\n<b>Email:</b> {$booking->user->email}", $html);
        $this->assertStringContainsString('<b>Branch:</b> Kep Beach', $html);
        $this->assertStringContainsString('(2 nights)', $html);
        $this->assertStringContainsString('<b>Total:</b> <b>$240.00</b> (Paid via Bakong KHQR)', $html);
        $this->assertMatchesRegularExpression('/🕒 <i>\d{2} \w{3} \d{4}, \d{2}:\d{2} (AM|PM) \(ICT\)<\/i>$/u', $html);
    }

    public function test_partial_payment_shows_amount_paid_and_balance(): void
    {
        $booking = $this->booking();
        $payment = $this->payment($booking, ['amount' => 100, 'paid_amount' => 100]);

        $html = app(TelegramAlertService::class)->bookingPaidMessage($booking, $payment);

        $this->assertStringContainsString('<b>Total:</b> <b>$240.00</b> ($100.00 paid via Bakong KHQR)', $html);
        $this->assertStringContainsString('<b>Balance due:</b> $140.00', $html);
    }

    public function test_reconciliation_alert_is_high_priority_and_escaped(): void
    {
        Queue::fake();
        $booking = $this->booking(['status' => 'cancelled', 'guest_name' => '<script>alert(1)</script>']);
        $payment = $this->payment($booking, ['bakong_hash' => 'abc123']);

        event(new BookingReconciliationRequiredEvent($booking->id, $payment->id, 'Payment captured after hold expired & room resold'));

        $alerts = $this->pushedAlerts();
        $this->assertCount(1, $alerts);
        $html = $alerts[0]->html;
        $this->assertFalse($alerts[0]->silent);
        $this->assertStringStartsWith('🚨 <b>ACTION REQUIRED: RECONCILIATION</b>', $html);
        $this->assertStringContainsString('<b>Issue:</b> Payment captured after hold expired &amp; room resold', $html);
        $this->assertStringContainsString('&lt;script&gt;', $html);
        $this->assertStringNotContainsString('<script>', $html);
        $this->assertStringContainsString('<b>Channel:</b> Bakong KHQR (<code>abc123</code>)', $html);
        $this->assertStringContainsString('<b>Amount:</b> <b>$240.00</b>', $html);
        $this->assertStringContainsString("<b>Email:</b> {$booking->user->email}", $html);
        $this->assertStringContainsString('👉 <i>Please review in Admin Dashboard → Payments</i>', $html);
    }

    public function test_reconciliation_shows_stripe_payment_intent(): void
    {
        $booking = $this->booking(['status' => 'cancelled']);
        $payment = $this->payment($booking, [
            'gateway' => 'stripe', 'method' => 'card', 'transaction_ref' => 'pi_3QxTEST', 'amount' => 320, 'paid_amount' => 320,
        ]);

        $html = app(TelegramAlertService::class)->reconciliationMessage($booking, $payment, 'Payment received after hold expired');

        $this->assertStringContainsString('<b>Channel:</b> Stripe (<code>pi_3QxTEST</code>)', $html);
        $this->assertStringContainsString('<b>Amount:</b> <b>$320.00</b>', $html);
    }

    public function test_flag_for_reconciliation_triggers_alert(): void
    {
        Queue::fake();
        $booking = $this->booking(['status' => 'confirmed']);
        $payment = $this->payment($booking);

        app(\App\Services\BookingService::class)->flagForReconciliation($booking, $payment, 'Overpayment detected');

        $this->assertCount(1, $this->pushedAlerts());
        $this->assertStringContainsString('Overpayment detected', $this->pushedAlerts()[0]->html);
    }

    public function test_confirmation_without_payment_alerts_but_paid_confirmation_does_not_duplicate(): void
    {
        Queue::fake();

        $unpaid = $this->booking(['status' => 'confirmed', 'balance_due' => 240]);
        event(new BookingStatusChanged($unpaid->id, 'pending', 'confirmed'));
        $this->assertCount(1, $this->pushedAlerts());
        $this->assertStringContainsString('🏨 <b>NEW BOOKING CONFIRMED</b>', $this->pushedAlerts()[0]->html);
        $this->assertStringContainsString('<b>Total:</b> <b>$240.00</b> (Pay at hotel · unpaid)', $this->pushedAlerts()[0]->html);

        $paid = $this->booking(['status' => 'confirmed']);
        $this->payment($paid);
        event(new BookingStatusChanged($paid->id, 'pending', 'confirmed'));
        $this->assertCount(1, $this->pushedAlerts());
    }

    public function test_guest_food_order_queues_alert(): void
    {
        Queue::fake();
        $branch = $this->branch();
        $category = FoodCategory::create([
            'resort_id' => $branch->resort_id,
            'branch_id' => $branch->id,
            'name' => 'Mains',
            'status' => 'active',
        ]);
        $item = MenuItem::create([
            'food_category_id' => $category->id,
            'name' => 'Fish Amok',
            'price' => 9.50,
            'is_available' => true,
            'status' => 'active',
        ]);
        $guest = User::create(['name' => 'Diner', 'email' => 'diner-tg@example.com', 'password' => bcrypt('x')]);
        $guest->roles()->attach(Role::firstOrCreate(['name' => 'customer'], ['display_name' => 'Customer'])->id);
        Sanctum::actingAs($guest);

        $orderCode = $this->postJson('/api/customer/food-orders', [
            'client_request_id' => 'tg-'.uniqid(),
            'fulfillment_type' => 'dine_in',
            'payment_method' => 'cash',
            'items' => [['menu_item_id' => $item->id, 'quantity' => 2]],
            'note' => 'No chili',
        ])->assertCreated()->json('data.order_code');

        $alerts = $this->pushedAlerts();
        $this->assertCount(1, $alerts);
        $html = $alerts[0]->html;
        $this->assertStringStartsWith('🍽️ <b>NEW FOOD ORDER</b>', $html);
        $this->assertStringContainsString("<b>Order:</b> <code>{$orderCode}</code>", $html);
        $this->assertStringContainsString('<b>Type:</b> Dine-in', $html);
        $this->assertStringContainsString("<b>Guest:</b> Diner\n<b>Email:</b> diner-tg@example.com", $html);
        $this->assertStringContainsString("<b>Items:</b>\n• Fish Amok × 2", $html);
        $this->assertStringContainsString('<b>Note:</b> No chili', $html);
        $this->assertMatchesRegularExpression('/<b>Total:<\/b> <b>\$\d+\.\d{2}<\/b> \(Cash · collect on delivery\)/u', $html);
    }

    public function test_cancelling_a_confirmed_or_paid_booking_alerts_once(): void
    {
        Queue::fake();
        $booking = $this->booking(['status' => 'cancelled', 'cancellation_reason' => 'Guest cancelled before check-in']);
        $this->payment($booking, ['amount' => 180, 'paid_amount' => 180, 'refund_amount' => 180, 'status' => 'refunded']);

        event(new BookingStatusChanged($booking->id, 'confirmed', 'cancelled'));
        event(new BookingStatusChanged($booking->id, 'confirmed', 'cancelled'));

        $alerts = $this->pushedAlerts();
        $this->assertCount(1, $alerts);
        $html = $alerts[0]->html;
        $this->assertStringStartsWith('❌ <b>BOOKING CANCELLED</b>', $html);
        $this->assertStringContainsString("<b>Ref:</b> <code>{$booking->booking_code}</code>", $html);
        $this->assertStringContainsString('<b>Reason:</b> Guest cancelled before check-in', $html);
        $this->assertStringContainsString("<b>Email:</b> {$booking->user->email}", $html);
        $this->assertStringContainsString('<b>Amount:</b> $240.00', $html);
        $this->assertStringContainsString('<b>Refunded:</b> $180.00', $html);
        $this->assertStringNotContainsString('refund decision needed', $html);
    }

    public function test_cancelled_booking_with_unrefunded_payment_is_flagged(): void
    {
        $booking = $this->booking(['status' => 'cancelled']);
        $this->payment($booking);

        $html = app(TelegramAlertService::class)->bookingCancelledMessage($booking);

        $this->assertStringContainsString('<b>Reason:</b> No reason given', $html);
        $this->assertStringContainsString('<b>Paid:</b> $240.00', $html);
        $this->assertStringContainsString('⚠️ <i>Payment held · refund decision needed</i>', $html);
    }

    public function test_expired_unpaid_checkout_hold_does_not_alert(): void
    {
        Queue::fake();
        $booking = $this->booking(['status' => 'cancelled', 'balance_due' => 240, 'cancellation_reason' => 'Checkout hold expired']);

        event(new BookingStatusChanged($booking->id, 'pending', 'cancelled'));

        $this->assertCount(0, $this->pushedAlerts());
    }

    public function test_telegram_outage_never_breaks_checkout(): void
    {
        config(['queue.default' => 'sync']);
        Http::fake(['api.telegram.org/*' => Http::response('down', 500)]);
        $booking = $this->booking();
        $payment = $this->payment($booking);

        event(new BookingPaid($booking->id, $payment->id));

        Http::assertSentCount(1);
        $this->assertDatabaseHas('bookings', ['id' => $booking->id]);
    }

    public function test_disabled_or_unconfigured_alerts_do_nothing(): void
    {
        Queue::fake();
        $booking = $this->booking();
        $payment = $this->payment($booking);

        config(['services.telegram.enabled' => false]);
        event(new BookingPaid($booking->id, $payment->id));

        config(['services.telegram.enabled' => true, 'services.telegram.chat_id' => '']);
        event(new BookingReconciliationRequiredEvent($booking->id, $payment->id, 'x'));

        Queue::assertNotPushed(SendTelegramAlertJob::class);
    }

    public function test_artisan_telegram_test_verifies_token_and_sends(): void
    {
        Http::fake([
            'api.telegram.org/*/getMe' => Http::response(['ok' => true, 'result' => ['username' => 'solara_resort_alert_bot', 'first_name' => 'Solara']]),
            'api.telegram.org/*/sendMessage' => Http::response(['ok' => true, 'result' => ['message_id' => 9]]),
        ]);

        $this->artisan('telegram:test')
            ->expectsOutputToContain('@solara_resort_alert_bot')
            ->expectsOutputToContain('Test alert delivered')
            ->assertSuccessful();

        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), '/sendMessage') && str_contains($r['text'], 'test alert'));
    }

    public function test_artisan_telegram_test_lists_chats_for_setup(): void
    {
        Http::fake([
            'api.telegram.org/*/getMe' => Http::response(['ok' => true, 'result' => ['username' => 'solara_resort_alert_bot']]),
            'api.telegram.org/*/getUpdates*' => Http::response(['ok' => true, 'result' => [
                ['update_id' => 1, 'message' => ['chat' => ['id' => 555111, 'type' => 'private', 'first_name' => 'Sokhy']]],
            ]]),
        ]);

        $this->artisan('telegram:test --updates')
            ->expectsOutputToContain('555111')
            ->assertSuccessful();
    }

    public function test_artisan_reports_rejected_token(): void
    {
        Http::fake(['api.telegram.org/*' => Http::response(['ok' => false, 'description' => 'Unauthorized'], 401)]);

        $this->artisan('telegram:test')
            ->expectsOutputToContain('Unauthorized')
            ->assertFailed();
    }
}
