<?php

namespace Tests\Feature;

use App\Events\BookingPaid;
use App\Jobs\SendTelegramAlertJob;
use App\Models\Branch;
use App\Models\FoodCategory;
use App\Models\FoodOrder;
use App\Models\MenuItem;
use App\Models\Payment;
use App\Models\Resort;
use App\Models\Role;
use App\Models\User;
use App\Services\StripePaymentService;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Queue;
use Laravel\Sanctum\Sanctum;
use Mockery;
use Stripe\Exception\ApiConnectionException;
use Stripe\PaymentIntent;
use Stripe\StripeClient;
use Tests\TestCase;

class StripeFoodOrderPaymentTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        config([
            'services.stripe.key' => 'pk_test_solara',
            'services.stripe.secret' => 'sk_test_solara',
            'services.stripe.webhook_secret' => 'whsec_test_solara_secret',
            'services.stripe.currency' => 'USD',
        ]);
    }

    protected function customer(string $email = 'food-card@example.com'): User
    {
        $user = User::create([
            'name' => 'Card Diner',
            'email' => $email,
            'password' => bcrypt('password123'),
        ]);
        $role = Role::firstOrCreate(['name' => 'customer'], ['display_name' => 'Customer']);
        $user->roles()->attach($role->id);

        return $user;
    }

    protected function menuItem(float $price = 12.50): MenuItem
    {
        $resort = Resort::create(['name' => 'R', 'slug' => 'r-food-card-'.uniqid(), 'address' => 'a', 'city' => 'c']);
        $branch = Branch::create(['resort_id' => $resort->id, 'name' => 'Dining', 'address' => 'a', 'status' => 'active']);
        $category = FoodCategory::create([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'name' => 'Mains',
            'status' => 'active',
        ]);

        return MenuItem::create([
            'food_category_id' => $category->id,
            'name' => 'Curry',
            'price' => $price,
            'is_available' => true,
            'status' => 'active',
        ]);
    }

    protected function placeOrder(User $user, string $paymentMethod = 'card', float $price = 12.50): FoodOrder
    {
        $item = $this->menuItem($price);
        Sanctum::actingAs($user);

        $id = $this->postJson('/api/customer/food-orders', [
            'client_request_id' => 'req-'.uniqid(),
            'fulfillment_type' => 'dine_in',
            'payment_method' => $paymentMethod,
            'items' => [['menu_item_id' => $item->id, 'quantity' => 2]],
        ])->assertCreated()->json('data.id');

        return FoodOrder::findOrFail($id);
    }

    protected function pendingFoodPayment(FoodOrder $order, string $intentId = 'pi_food_1'): Payment
    {
        return Payment::create([
            'user_id' => $order->user_id,
            'source' => 'restaurant',
            'reference_type' => FoodOrder::class,
            'reference_id' => $order->id,
            'amount' => $order->total,
            'method' => 'credit_card',
            'payment_method' => 'credit_card',
            'gateway' => 'stripe',
            'currency' => 'USD',
            'paid_amount' => 0,
            'balance' => $order->total,
            'status' => 'pending',
            'created_by' => $order->user_id,
            'transaction_ref' => 'STR-FO-TEST',
            'stripe_payment_intent_id' => $intentId,
            'payment_reference' => $intentId,
        ]);
    }

    /** @return array<string, mixed> */
    protected function succeededIntent(Payment $payment): array
    {
        $minor = app(StripePaymentService::class)->toMinorUnits((float) $payment->amount, 'USD');

        return [
            'id' => $payment->stripe_payment_intent_id,
            'object' => 'payment_intent',
            'amount' => $minor,
            'amount_received' => $minor,
            'currency' => 'usd',
            'status' => 'succeeded',
            'metadata' => [
                'food_order_id' => (string) $payment->reference_id,
                'payment_id' => (string) $payment->id,
            ],
            'charges' => ['data' => [[
                'payment_method_details' => ['card' => ['last4' => '4242', 'brand' => 'visa']],
            ]]],
        ];
    }

    protected function withMockedStripeClient(callable $configurePaymentIntents): void
    {
        $paymentIntents = Mockery::mock();
        $configurePaymentIntents($paymentIntents);

        $client = Mockery::mock(StripeClient::class);
        $client->paymentIntents = $paymentIntents;

        $this->app->instance(StripeClient::class, $client);
    }

    protected function postStripeWebhook(array $event): void
    {
        $payload = json_encode($event, JSON_THROW_ON_ERROR);
        $timestamp = time();
        $signature = hash_hmac('sha256', $timestamp.'.'.$payload, (string) config('services.stripe.webhook_secret'));

        $this->call('POST', '/api/stripe/webhook', [], [], [], [
            'HTTP_Stripe-Signature' => "t={$timestamp},v1={$signature}",
            'CONTENT_TYPE' => 'application/json',
        ], $payload)->assertOk();
    }

    public function test_card_food_order_creates_intent_for_server_total(): void
    {
        $user = $this->customer();
        $order = $this->placeOrder($user);
        $this->assertSame('pending', $order->status);
        $expectedMinor = app(StripePaymentService::class)->toMinorUnits((float) $order->total, 'USD');

        $this->withMockedStripeClient(function ($paymentIntents) use ($order, $expectedMinor) {
            $paymentIntents->shouldReceive('create')
                ->once()
                ->withArgs(function (array $params, array $opts) use ($order, $expectedMinor) {
                    return $params['amount'] === $expectedMinor
                        && $params['metadata']['food_order_id'] === (string) $order->id
                        && ! isset($params['metadata']['booking_id'])
                        && str_starts_with($opts['idempotency_key'], 'solara-pi-food-'.$order->id.'-');
                })
                ->andReturn(PaymentIntent::constructFrom([
                    'id' => 'pi_food_create',
                    'client_secret' => 'cs_food_secret',
                    'status' => 'requires_payment_method',
                ]));
        });

        $this->postJson("/api/customer/food-orders/{$order->id}/stripe/payment-intent", [
            'client_request_id' => 'food-req-1',
        ])
            ->assertCreated()
            ->assertJsonPath('data.client_secret', 'cs_food_secret')
            ->assertJsonPath('data.publishable_key', 'pk_test_solara')
            ->assertJsonPath('data.food_order_id', $order->id);

        $payment = Payment::query()->where('stripe_payment_intent_id', 'pi_food_create')->firstOrFail();
        $this->assertSame(FoodOrder::class, $payment->reference_type);
        $this->assertSame('restaurant', $payment->source);
        $this->assertEqualsWithDelta((float) $order->total, (float) $payment->amount, 0.001);
    }

    public function test_webhook_settles_food_order_without_booking_paid_event(): void
    {
        Event::fake([BookingPaid::class]);

        $user = $this->customer();
        $order = $this->placeOrder($user);
        $payment = $this->pendingFoodPayment($order);

        $event = [
            'id' => 'evt_food_settle_1',
            'object' => 'event',
            'type' => 'payment_intent.succeeded',
            'data' => ['object' => $this->succeededIntent($payment)],
        ];
        $this->postStripeWebhook($event);
        $this->postStripeWebhook($event);

        $payment->refresh();
        $order->refresh();

        $this->assertSame('paid', $payment->status);
        $this->assertSame('4242', $payment->card_last4);
        $this->assertSame('preparing', $order->status);
        $this->assertNotNull($order->paid_at);
        Event::assertNotDispatched(BookingPaid::class);
    }

    public function test_sync_endpoint_settles_food_order(): void
    {
        $user = $this->customer();
        $order = $this->placeOrder($user);
        $payment = $this->pendingFoodPayment($order, 'pi_food_sync');
        $intent = $this->succeededIntent($payment);

        $this->withMockedStripeClient(function ($paymentIntents) use ($intent) {
            $paymentIntents->shouldReceive('retrieve')
                ->once()
                ->with('pi_food_sync')
                ->andReturn(PaymentIntent::constructFrom($intent));
        });

        $this->postJson("/api/customer/payments/{$payment->id}/stripe/sync")
            ->assertOk()
            ->assertJsonPath('paid', true);

        $this->assertSame('preparing', $order->fresh()->status);
    }

    public function test_intent_for_other_food_order_metadata_is_rejected(): void
    {
        $user = $this->customer();
        $order = $this->placeOrder($user);
        $payment = $this->pendingFoodPayment($order);
        $intent = $this->succeededIntent($payment);
        $intent['metadata']['food_order_id'] = (string) ($order->id + 999);

        $this->postStripeWebhook([
            'id' => 'evt_food_mismatch',
            'object' => 'event',
            'type' => 'payment_intent.succeeded',
            'data' => ['object' => $intent],
        ]);

        $this->assertSame('failed', $payment->fresh()->status);
        $this->assertSame('pending', $order->fresh()->status);
    }

    public function test_guest_cannot_pay_another_users_food_order(): void
    {
        $order = $this->placeOrder($this->customer('owner-food@example.com'));
        Sanctum::actingAs($this->customer('intruder-food@example.com'));

        $this->postJson("/api/customer/food-orders/{$order->id}/stripe/payment-intent")->assertForbidden();
    }

    public function test_non_card_food_order_cannot_create_intent(): void
    {
        $order = $this->placeOrder($this->customer(), 'cash');

        $this->postJson("/api/customer/food-orders/{$order->id}/stripe/payment-intent")
            ->assertStatus(422)
            ->assertJsonValidationErrors('payment_method');
    }

    public function test_paid_food_order_cannot_create_new_intent(): void
    {
        $order = $this->placeOrder($this->customer());
        $order->update(['paid_at' => now()]);

        $this->postJson("/api/customer/food-orders/{$order->id}/stripe/payment-intent")
            ->assertStatus(422)
            ->assertJsonValidationErrors('amount');
    }

    public function test_card_order_is_rejected_when_stripe_is_not_configured(): void
    {
        config(['services.stripe.secret' => '']);
        $item = $this->menuItem();
        Sanctum::actingAs($this->customer());

        $this->postJson('/api/customer/food-orders', [
            'fulfillment_type' => 'dine_in',
            'payment_method' => 'card',
            'items' => [['menu_item_id' => $item->id, 'quantity' => 1]],
        ])->assertStatus(422)->assertJsonValidationErrors('stripe');

        $this->assertSame(0, FoodOrder::count());
    }

    public function test_card_order_below_stripe_minimum_is_rejected(): void
    {
        $item = $this->menuItem(0.10);
        Sanctum::actingAs($this->customer());

        $this->postJson('/api/customer/food-orders', [
            'fulfillment_type' => 'dine_in',
            'payment_method' => 'card',
            'items' => [['menu_item_id' => $item->id, 'quantity' => 1]],
        ])->assertStatus(422)->assertJsonValidationErrors('stripe');

        $this->assertSame(0, FoodOrder::count());
    }

    protected function enableTelegram(): void
    {
        config([
            'services.telegram.enabled' => true,
            'services.telegram.bot_token' => '123456:TEST-TOKEN',
            'services.telegram.chat_id' => '-1001234567890',
        ]);
        Queue::fake();
    }

    protected function backdate(FoodOrder $order, int $minutes = 61): void
    {
        FoodOrder::withoutGlobalScopes()->whereKey($order->id)->update(['created_at' => now()->subMinutes($minutes)]);
    }

    public function test_card_order_alerts_kitchen_only_after_payment_settles(): void
    {
        $this->enableTelegram();
        $order = $this->placeOrder($this->customer());

        Queue::assertNotPushed(SendTelegramAlertJob::class);

        $payment = $this->pendingFoodPayment($order, 'pi_food_alert');
        $event = [
            'id' => 'evt_food_alert_1',
            'object' => 'event',
            'type' => 'payment_intent.succeeded',
            'data' => ['object' => $this->succeededIntent($payment)],
        ];
        $this->postStripeWebhook($event);
        $this->postStripeWebhook($event);

        $alerts = Queue::pushed(SendTelegramAlertJob::class)->all();
        $this->assertCount(1, $alerts);
        $this->assertStringStartsWith('🍽️ <b>NEW FOOD ORDER</b>', $alerts[0]->html);
        $this->assertStringContainsString('(Paid via Card)', $alerts[0]->html);
    }

    public function test_expiry_cancels_stale_card_order_and_its_open_intent(): void
    {
        $this->enableTelegram();
        $order = $this->placeOrder($this->customer());
        $payment = $this->pendingFoodPayment($order, 'pi_food_stale');
        $this->backdate($order);

        $this->withMockedStripeClient(function ($paymentIntents) {
            $paymentIntents->shouldReceive('retrieve')->once()->with('pi_food_stale')
                ->andReturn(PaymentIntent::constructFrom(['id' => 'pi_food_stale', 'status' => 'requires_payment_method']));
            $paymentIntents->shouldReceive('cancel')->once()->with('pi_food_stale', ['cancellation_reason' => 'abandoned']);
        });

        $this->artisan('dining:expire-unpaid-orders')->assertSuccessful();

        $this->assertSame('cancelled', $order->fresh()->status);
        $this->assertSame('failed', $payment->fresh()->status);
        Queue::assertNotPushed(SendTelegramAlertJob::class);
    }

    public function test_expiry_settles_card_order_that_was_actually_paid(): void
    {
        $this->enableTelegram();
        $order = $this->placeOrder($this->customer());
        $payment = $this->pendingFoodPayment($order, 'pi_food_late');
        $intent = $this->succeededIntent($payment);
        $this->backdate($order);

        $this->withMockedStripeClient(function ($paymentIntents) use ($intent) {
            $paymentIntents->shouldReceive('retrieve')->once()->andReturn(PaymentIntent::constructFrom($intent));
            $paymentIntents->shouldReceive('cancel')->never();
        });

        $this->artisan('dining:expire-unpaid-orders')->assertSuccessful();

        $this->assertSame('preparing', $order->fresh()->status);
        $this->assertSame('paid', $payment->fresh()->status);
        Queue::assertPushed(SendTelegramAlertJob::class, 1);
    }

    public function test_expiry_keeps_order_when_stripe_cancel_fails_and_skips_recent_orders(): void
    {
        $user = $this->customer();
        $stale = $this->placeOrder($user);
        $this->pendingFoodPayment($stale, 'pi_food_race');
        $this->backdate($stale);
        $recent = $this->placeOrder($user);

        $this->withMockedStripeClient(function ($paymentIntents) {
            $paymentIntents->shouldReceive('retrieve')->once()->with('pi_food_race')
                ->andReturn(PaymentIntent::constructFrom(['id' => 'pi_food_race', 'status' => 'requires_action']));
            $paymentIntents->shouldReceive('cancel')->once()->andThrow(ApiConnectionException::factory('Network down'));
        });

        $this->artisan('dining:expire-unpaid-orders')->assertSuccessful();

        $this->assertSame('pending', $stale->fresh()->status);
        $this->assertSame('pending', $recent->fresh()->status);
    }

    public function test_expiry_cancels_unpaid_khqr_order(): void
    {
        $order = $this->placeOrder($this->customer());
        FoodOrder::withoutGlobalScopes()->whereKey($order->id)->update(['payment_method' => 'khqr']);
        $this->backdate($order, 90);

        $this->artisan('dining:expire-unpaid-orders')->assertSuccessful();

        $this->assertSame('cancelled', $order->fresh()->status);
    }

    public function test_expiry_rejects_unsafe_timeout(): void
    {
        $this->artisan('dining:expire-unpaid-orders', ['--minutes' => 5])->assertFailed();
    }

    protected function tearDown(): void
    {
        Mockery::close();
        parent::tearDown();
    }
}
