<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Branch;
use App\Models\DomainTaskDedupe;
use App\Models\FoodOrder;
use App\Models\Guest;
use App\Models\Payment;
use App\Models\Resort;
use App\Models\RestaurantTable;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\TableReservation;
use App\Models\User;
use App\Services\BranchAccessService;
use App\Services\PaymentService;
use App\Services\ResortAccessService;
use App\Services\StripePaymentService;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\Sanctum;
use Mockery;
use Stripe\StripeClient;
use Tests\TestCase;

class AccessControlRefundHardeningTest extends TestCase
{
    protected Resort $resort;

    protected Branch $branch;

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'services.stripe.key' => 'pk_test_solara',
            'services.stripe.secret' => 'sk_test_solara',
            'services.stripe.webhook_secret' => 'whsec_test_solara_secret',
            'services.stripe.currency' => 'USD',
        ]);

        $this->resort = Resort::create(['name' => 'Solara', 'slug' => 'solara-h', 'address' => 'A', 'city' => 'B']);
        $this->branch = Branch::create(['resort_id' => $this->resort->id, 'name' => 'Main', 'address' => 'A', 'status' => 'active']);
    }

    protected function guestUser(string $email): User
    {
        $user = User::create(['name' => 'Guest', 'email' => $email, 'password' => bcrypt('secret')]);
        $user->roles()->attach(Role::firstOrCreate(['name' => 'customer'], ['display_name' => 'Customer'])->id);

        return $user;
    }

    protected function adminUser(): User
    {
        $user = User::create(['name' => 'Admin', 'email' => 'h-admin@example.com', 'password' => bcrypt('secret')]);
        $user->roles()->attach(Role::firstOrCreate(['name' => 'admin'], ['display_name' => 'Admin'])->id);

        return $user;
    }

    protected function bookingFor(User $user): Booking
    {
        $type = RoomType::create([
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branch->id,
            'name' => 'Standard',
            'base_price' => 120,
            'max_occupancy' => 4,
        ]);
        $room = Room::create([
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branch->id,
            'room_type_id' => $type->id,
            'room_number' => '101',
            'price_per_night' => 120,
            'status' => 'available',
        ]);

        Sanctum::actingAs($user);

        $id = $this->postJson('/api/customer/bookings', [
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branch->id,
            'room_ids' => [$room->id],
            'check_in' => now()->addMonth()->format('Y-m-d'),
            'check_out' => now()->addMonth()->addDays(2)->format('Y-m-d'),
            'adults' => 2,
        ])->assertCreated()->json('data.id');

        return Booking::findOrFail($id);
    }

    protected function paidPayment(Booking $booking, User $actor, string $gateway, float $amount = 100.0, ?string $intentId = null): Payment
    {
        return Payment::create([
            'booking_id' => $booking->id,
            'user_id' => $booking->user_id,
            'source' => 'resort',
            'reference_type' => Booking::class,
            'reference_id' => $booking->id,
            'amount' => $amount,
            'method' => 'online',
            'payment_method' => 'online',
            'gateway' => $gateway,
            'currency' => 'USD',
            'paid_amount' => $amount,
            'balance' => 0,
            'status' => 'paid',
            'paid_at' => now(),
            'created_by' => $actor->id,
            'transaction_ref' => 'TXN-'.uniqid(),
            'stripe_payment_intent_id' => $intentId,
        ]);
    }

    // ── H1: webhook dedupe rolls back with the settlement ────────────────────

    public function test_failed_webhook_settlement_rolls_back_dedupe_so_retry_succeeds(): void
    {
        $guest = $this->guestUser('h1@example.com');
        $booking = $this->bookingFor($guest);
        $amount = app(\App\Services\FolioService::class)->outstandingBalance($booking);

        $payment = Payment::create([
            'booking_id' => $booking->id,
            'user_id' => $guest->id,
            'source' => 'resort',
            'reference_type' => Booking::class,
            'reference_id' => $booking->id,
            'amount' => $amount,
            'method' => 'credit_card',
            'payment_method' => 'credit_card',
            'gateway' => 'stripe',
            'currency' => 'USD',
            'paid_amount' => 0,
            'balance' => $amount,
            'status' => 'pending',
            'created_by' => $guest->id,
            'transaction_ref' => 'STR-H1',
            'stripe_payment_intent_id' => 'pi_h1',
        ]);

        $minor = app(StripePaymentService::class)->toMinorUnits((float) $amount, 'USD');
        $event = [
            'id' => 'evt_h1_retry',
            'object' => 'event',
            'type' => 'payment_intent.succeeded',
            'data' => ['object' => [
                'id' => 'pi_h1', 'object' => 'payment_intent', 'amount' => $minor, 'amount_received' => $minor,
                'currency' => 'usd', 'status' => 'succeeded',
                'metadata' => ['booking_id' => (string) $booking->id, 'payment_id' => (string) $payment->id],
            ]],
        ];
        $payload = json_encode($event, JSON_THROW_ON_ERROR);
        $ts = time();
        $sig = "t={$ts},v1=".hash_hmac('sha256', $ts.'.'.$payload, 'whsec_test_solara_secret');
        $post = fn () => $this->call('POST', '/api/stripe/webhook', [], [], [], [
            'HTTP_Stripe-Signature' => $sig,
            'CONTENT_TYPE' => 'application/json',
        ], $payload);

        // First delivery: settlement blows up mid-way (the route caches its controller, so fail via a model hook).
        $fail = true;
        Payment::saving(function () use (&$fail) {
            if ($fail) {
                throw new \RuntimeException('db down');
            }
        });

        $post()->assertStatus(500);
        $this->assertSame(0, DomainTaskDedupe::where('task_key', 'stripe_evt_evt_h1_retry')->count());
        $this->assertSame('pending', $payment->fresh()->status);

        // Stripe retry: now processed, and exactly one dedupe row remains.
        $fail = false;
        $post()->assertOk();
        $this->assertSame('paid', $payment->fresh()->status);
        $this->assertSame(1, DomainTaskDedupe::where('task_key', 'stripe_evt_evt_h1_retry')->count());

        // Duplicate delivery is a no-op.
        $post()->assertOk();
        $this->assertSame(1, DomainTaskDedupe::where('task_key', 'stripe_evt_evt_h1_retry')->count());
    }

    // ── H4: atomic / partial refunds ─────────────────────────────────────────

    public function test_partial_stripe_refund_keeps_paid_status_and_blocks_over_refund(): void
    {
        $guest = $this->guestUser('h4@example.com');
        $booking = $this->bookingFor($guest);
        $admin = $this->adminUser();
        $payment = $this->paidPayment($booking, $admin, 'stripe', 100.0, 'pi_refund_1');

        $refunds = Mockery::mock();
        $refunds->shouldReceive('create')
            ->twice()
            ->withArgs(function (array $params, array $opts) {
                return $params['payment_intent'] === 'pi_refund_1' && ! empty($opts['idempotency_key']);
            })
            ->andReturn(
                (object) ['id' => 're_1', 'status' => 'succeeded'],
                (object) ['id' => 're_2', 'status' => 'succeeded'],
            );
        $client = Mockery::mock(StripeClient::class);
        $client->refunds = $refunds;
        $this->app->instance(StripeClient::class, $client);

        $service = app(PaymentService::class);

        $after = $service->refund($payment, 40.0, $admin, 'partial');
        $this->assertSame('paid', $after->status);
        $this->assertEqualsWithDelta(40.0, (float) $after->refund_amount, 0.001);

        try {
            $service->refund($payment->fresh(), 70.0, $admin);
            $this->fail('Over-refund must be rejected.');
        } catch (ValidationException $e) {
            $this->assertArrayHasKey('refund_amount', $e->errors());
        }

        $final = $service->refund($payment->fresh(), 60.0, $admin);
        $this->assertSame('refunded', $final->status);
        $this->assertEqualsWithDelta(100.0, (float) $final->refund_amount, 0.001);

        $this->expectException(ValidationException::class);
        $service->refund($payment->fresh(), 1.0, $admin);
    }

    public function test_failed_stripe_refund_leaves_payment_untouched(): void
    {
        $guest = $this->guestUser('h4b@example.com');
        $booking = $this->bookingFor($guest);
        $admin = $this->adminUser();
        $payment = $this->paidPayment($booking, $admin, 'stripe', 100.0, 'pi_refund_fail');

        $refunds = Mockery::mock();
        $refunds->shouldReceive('create')->once()->andThrow(new \Stripe\Exception\InvalidRequestException('nope'));
        $client = Mockery::mock(StripeClient::class);
        $client->refunds = $refunds;
        $this->app->instance(StripeClient::class, $client);

        try {
            app(PaymentService::class)->refund($payment, 25.0, $admin);
            $this->fail('Expected gateway failure to surface.');
        } catch (ValidationException) {
            // expected
        }

        $fresh = $payment->fresh();
        $this->assertSame('paid', $fresh->status);
        $this->assertEqualsWithDelta(0.0, (float) $fresh->refund_amount, 0.001);
        $this->assertSame(0, DB::table('payment_transactions')->where('payment_id', $payment->id)->where('response_data', 'like', '%refund%')->count());
    }

    public function test_bakong_refund_is_flagged_for_manual_processing(): void
    {
        $guest = $this->guestUser('h4c@example.com');
        $booking = $this->bookingFor($guest);
        $admin = $this->adminUser();
        $payment = $this->paidPayment($booking, $admin, 'bakong', 100.0);

        $after = app(PaymentService::class)->refund($payment, 30.0, $admin, 'guest request');

        $this->assertSame('paid', $after->status);
        $this->assertStringContainsString('[manual bakong refund required]', (string) $after->note);
        $this->assertEqualsWithDelta(30.0, (float) $after->refund_amount, 0.001);
    }

    // ── H3: reservation / food order IDOR ────────────────────────────────────

    public function test_guest_cannot_read_or_mutate_another_guests_reservation(): void
    {
        $owner = $this->guestUser('res-owner@example.com');
        $intruder = $this->guestUser('res-intruder@example.com');

        $reservation = TableReservation::create([
            'branch_id' => $this->branch->id,
            'user_id' => $owner->id,
            'reserved_at' => now()->addDay(),
            'guests' => 2,
            'guest_name' => 'Owner',
            'status' => 'pending',
        ]);

        Sanctum::actingAs($intruder);
        $this->getJson('/api/customer/table-reservations/'.$reservation->id)->assertForbidden();
        $this->putJson('/api/customer/table-reservations/'.$reservation->id, ['status' => 'cancelled'])->assertForbidden();
        $this->deleteJson('/api/customer/table-reservations/'.$reservation->id)->assertForbidden();

        $list = $this->getJson('/api/customer/table-reservations')->assertOk()->json();
        $this->assertCount(0, $list);

        Sanctum::actingAs($owner);
        $this->getJson('/api/customer/table-reservations/'.$reservation->id)->assertOk();
        $this->assertCount(1, $this->getJson('/api/customer/table-reservations')->assertOk()->json());

        // Owner cannot self-confirm or reassign.
        $this->putJson('/api/customer/table-reservations/'.$reservation->id, [
            'status' => 'confirmed',
            'user_id' => $intruder->id,
            'guests' => 3,
        ])->assertOk();
        $fresh = $reservation->fresh();
        $this->assertSame('pending', $fresh->status);
        $this->assertSame($owner->id, (int) $fresh->user_id);
        $this->assertSame(3, (int) $fresh->guests);
    }

    public function test_guest_food_order_mutation_requires_pending_unpaid_own_order(): void
    {
        $owner = $this->guestUser('fo-owner@example.com');
        $table = RestaurantTable::create([
            'resort_id' => $this->resort->id,
            'branch_id' => $this->branch->id,
            'table_number' => 'T1',
            'capacity' => 4,
            'status' => 'available',
        ]);

        $make = fn (string $code, array $extra = []) => FoodOrder::create(array_merge([
            'user_id' => $owner->id,
            'restaurant_table_id' => $table->id,
            'branch_id' => $this->branch->id,
            'order_code' => $code,
            'subtotal' => 20,
            'tax' => 2,
            'total' => 22,
            'status' => 'pending',
        ], $extra));

        $pending = $make('FO-H3-1');
        $paid = $make('FO-H3-2', ['paid_at' => now()]);
        $served = $make('FO-H3-3', ['status' => 'served']);

        Sanctum::actingAs($owner);
        $this->putJson('/api/customer/food-orders/'.$paid->id, ['note' => 'x'])->assertForbidden();
        $this->deleteJson('/api/customer/food-orders/'.$paid->id)->assertForbidden();
        $this->putJson('/api/customer/food-orders/'.$served->id, ['note' => 'x'])->assertForbidden();
        $this->putJson('/api/customer/food-orders/'.$pending->id, ['note' => 'no onions'])->assertOk();
        $this->deleteJson('/api/customer/food-orders/'.$pending->id)->assertNoContent();
    }

    // ── H5 / H6 / H7 ─────────────────────────────────────────────────────────

    public function test_guest_pii_is_encrypted_at_rest_and_hidden(): void
    {
        $guest = Guest::create([
            'guest_code' => 'GST-H5',
            'first_name' => 'Sok',
            'last_name' => 'Dara',
            'passport_number' => 'P1234567',
            'id_number' => 'ID-998877',
        ]);

        $raw = DB::table('guests')->where('id', $guest->id)->first();
        $this->assertNotSame('P1234567', $raw->passport_number);
        $this->assertNotSame('ID-998877', $raw->id_number);
        $this->assertGreaterThan(60, strlen($raw->passport_number));

        $fresh = Guest::find($guest->id);
        $this->assertSame('P1234567', $fresh->passport_number);
        $this->assertSame('ID-998877', $fresh->id_number);

        $array = $fresh->toArray();
        $this->assertArrayNotHasKey('passport_number', $array);
        $this->assertArrayNotHasKey('id_number', $array);
    }

    public function test_missing_user_never_bypasses_resort_or_branch_scope(): void
    {
        $this->assertFalse(app(ResortAccessService::class)->bypassesResortScope(null));
        $this->assertFalse(app(BranchAccessService::class)->bypassesBranchScope(null));
    }

    public function test_sanctum_tokens_expire_by_default(): void
    {
        $this->assertSame(10080, (int) config('sanctum.expiration'));
    }
}
