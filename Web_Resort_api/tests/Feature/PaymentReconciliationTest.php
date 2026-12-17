<?php

namespace Tests\Feature;

use App\Events\BookingReconciliationRequiredEvent;
use App\Models\Booking;
use App\Models\Branch;
use App\Models\Payment;
use App\Models\PaymentTransaction;
use App\Models\Resort;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use App\Services\BakongKhqrService;
use App\Services\BookingService;
use Illuminate\Support\Facades\Event;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\Sanctum;
use Mockery;
use Tests\TestCase;

class PaymentReconciliationTest extends TestCase
{
    protected function guestUser(): User
    {
        $user = User::create([
            'name' => 'Recon Guest',
            'email' => 'recon-'.uniqid().'@example.com',
            'password' => bcrypt('password'),
        ]);
        $role = Role::firstOrCreate(['name' => 'customer'], ['display_name' => 'Customer']);
        $user->roles()->attach($role->id);

        return $user;
    }

    protected function onlineBooking(User $user): Booking
    {
        $resort = Resort::create(['name' => 'Recon Resort', 'slug' => 'recon-'.uniqid(), 'address' => 'a', 'city' => 'c']);
        $branch = Branch::create([
            'resort_id' => $resort->id,
            'name' => 'Main',
            'address' => 'a',
            'status' => 'active',
            'is_active' => true,
        ]);
        $type = RoomType::create([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'name' => 'Std',
            'base_price' => 100,
            'max_occupancy' => 2,
        ]);
        $room = Room::create([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_type_id' => $type->id,
            'room_number' => 'R1',
            'price_per_night' => 100,
            'status' => 'available',
        ]);

        return app(BookingService::class)->createBooking([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-05-01',
            'check_out' => '2029-05-03',
            'adults' => 2,
            'user_id' => $user->id,
            'source' => 'website',
            'payment_channel' => 'online',
        ], $user);
    }

    /** Mock Bakong and start a pending KHQR payment for the booking. */
    protected function startKhqr(User $user, Booking $booking, array $bakongCheck, string $md5 = 'abababababababababababababababab'): Payment
    {
        $mock = Mockery::mock(BakongKhqrService::class);
        $mock->shouldReceive('generate')->andReturn(['qr' => 'QR-DATA', 'md5' => $md5]);
        $mock->shouldReceive('checkByMd5')->andReturn($bakongCheck);
        $mock->shouldReceive('transactionMatches')->andReturnUsing(
            fn ($expected, $currency, $data) => abs(((float) ($data['amount'] ?? 0)) - $expected) < 0.01
        );
        $this->app->instance(BakongKhqrService::class, $mock);

        Sanctum::actingAs($user);
        $id = $this->postJson("/api/customer/bookings/{$booking->id}/khqr")->assertCreated()->json('data.id');

        return Payment::findOrFail($id);
    }

    public function test_guest_cannot_delete_a_booking(): void
    {
        $user = $this->guestUser();
        $booking = $this->onlineBooking($user);

        Sanctum::actingAs($user);
        $this->deleteJson("/api/customer/bookings/{$booking->id}")->assertStatus(405);

        $this->assertNotNull(Booking::find($booking->id));
    }

    public function test_booking_with_settled_payment_cannot_be_deleted(): void
    {
        $user = $this->guestUser();
        $booking = $this->onlineBooking($user);
        Payment::create([
            'booking_id' => $booking->id,
            'user_id' => $user->id,
            'amount' => 100,
            'paid_amount' => 100,
            'status' => 'paid',
            'method' => 'cash',
            'transaction_ref' => 'TXN-TEST',
        ]);

        try {
            app(BookingService::class)->deleteBooking($booking);
            $this->fail('Expected ValidationException');
        } catch (ValidationException $e) {
            $this->assertStringContainsString('settled payments', $e->errors()['booking'][0]);
        }

        $this->assertNotNull(Booking::find($booking->id));
    }

    public function test_booking_without_settled_payment_can_still_be_deleted(): void
    {
        $user = $this->guestUser();
        $booking = $this->onlineBooking($user);

        app(BookingService::class)->deleteBooking($booking);

        $this->assertSoftDeleted('bookings', ['id' => $booking->id]);
    }

    public function test_late_payment_on_cancelled_booking_is_flagged_not_discarded(): void
    {
        Event::fake([BookingReconciliationRequiredEvent::class]);

        $user = $this->guestUser();
        $booking = $this->onlineBooking($user);
        $payment = $this->startKhqr($user, $booking, [
            'state' => 'paid',
            'message' => 'ok',
            'data' => ['amount' => (float) $booking->total_amount, 'currency' => 'USD', 'hash' => 'late-hash'],
        ]);

        app(BookingService::class)->transitionStatus($booking->fresh(), 'cancelled', null, 'Checkout hold expired');

        $this->postJson("/api/customer/payments/{$payment->id}/khqr/verify")
            ->assertOk()
            ->assertJsonPath('paid', true);

        $payment->refresh();
        $booking->refresh();

        $this->assertSame('paid', $payment->status);
        $this->assertTrue($payment->needs_reconciliation);
        $this->assertSame('Payment settled on non-pending booking', $payment->reconciliation_reason);
        $this->assertSame('cancelled', $booking->status);
        $this->assertTrue($booking->needs_reconciliation);

        Event::assertDispatchedTimes(BookingReconciliationRequiredEvent::class, 1);
        Event::assertDispatched(
            BookingReconciliationRequiredEvent::class,
            fn ($e) => $e->bookingId === $booking->id && $e->paymentId === $payment->id
        );
    }

    public function test_payment_on_confirmed_booking_is_not_flagged(): void
    {
        Event::fake([BookingReconciliationRequiredEvent::class]);

        $user = $this->guestUser();
        $booking = $this->onlineBooking($user);
        $payment = $this->startKhqr($user, $booking, [
            'state' => 'paid',
            'message' => 'ok',
            'data' => ['amount' => (float) $booking->total_amount, 'currency' => 'USD', 'hash' => 'ok-hash'],
        ]);

        $this->postJson("/api/customer/payments/{$payment->id}/khqr/verify")->assertOk();

        $this->assertSame('confirmed', $booking->fresh()->status);
        $this->assertFalse((bool) $booking->fresh()->needs_reconciliation);
        $this->assertFalse((bool) $payment->fresh()->needs_reconciliation);
        Event::assertNotDispatched(BookingReconciliationRequiredEvent::class);
    }

    public function test_khqr_amount_mismatch_flags_for_reconciliation(): void
    {
        Event::fake([BookingReconciliationRequiredEvent::class]);

        $user = $this->guestUser();
        $booking = $this->onlineBooking($user);
        $payment = $this->startKhqr($user, $booking, [
            'state' => 'paid',
            'message' => 'ok',
            'data' => ['amount' => 50.0, 'currency' => 'USD', 'hash' => 'short-hash'],
        ]);
        $expected = number_format((float) $payment->amount, 2, '.', '');

        $this->postJson("/api/customer/payments/{$payment->id}/khqr/verify")
            ->assertStatus(409)
            ->assertJsonPath('paid', false);

        $payment->refresh();
        $booking->refresh();

        $this->assertSame('failed', $payment->status);
        $this->assertTrue($payment->needs_reconciliation);
        $this->assertSame("Amount mismatch: expected {$expected}, received 50.00", $payment->reconciliation_reason);
        $this->assertTrue($booking->needs_reconciliation);
        // Hold is deliberately left in place for finance to audit.
        $this->assertNotNull($booking->hold_expires_at);
        $this->assertSame('pending', $booking->status);
        $this->assertGreaterThan(0, (float) $booking->balance_due);

        $this->assertTrue(
            PaymentTransaction::where('payment_id', $payment->id)
                ->where('response_data->type', 'khqr_amount_mismatch')
                ->exists()
        );
        Event::assertDispatchedTimes(BookingReconciliationRequiredEvent::class, 1);
    }

    public function test_expire_skips_booking_with_fresh_pending_khqr_then_cancels_when_aged(): void
    {
        $user = $this->guestUser();
        $booking = $this->onlineBooking($user);
        $payment = $this->startKhqr($user, $booking, ['state' => 'pending', 'message' => 'waiting']);

        Booking::whereKey($booking->id)->update(['hold_expires_at' => now()->subMinute()]);

        $this->assertSame(0, app(BookingService::class)->expireStaleCheckoutHolds());
        $this->assertSame('pending', $booking->fresh()->status);

        PaymentTransaction::where('payment_id', $payment->id)->update(['created_at' => now()->subMinutes(16)]);

        $this->assertSame(1, app(BookingService::class)->expireStaleCheckoutHolds());
        $this->assertSame('cancelled', $booking->fresh()->status);
    }

    public function test_expire_skips_bookings_already_flagged_for_reconciliation(): void
    {
        $user = $this->guestUser();
        $booking = $this->onlineBooking($user);
        Booking::whereKey($booking->id)->update([
            'hold_expires_at' => now()->subMinute(),
            'needs_reconciliation' => true,
        ]);

        $this->assertSame(0, app(BookingService::class)->expireStaleCheckoutHolds());
        $this->assertSame('pending', $booking->fresh()->status);
    }

    protected function tearDown(): void
    {
        Mockery::close();
        parent::tearDown();
    }
}
