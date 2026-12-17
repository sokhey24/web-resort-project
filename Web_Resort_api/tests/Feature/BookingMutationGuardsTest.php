<?php

namespace Tests\Feature;

use App\Events\BookingReconciliationRequiredEvent;
use App\Models\Booking;
use App\Models\Branch;
use App\Models\Coupon;
use App\Models\CouponUsage;
use App\Models\Payment;
use App\Models\Resort;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use App\Services\BakongKhqrService;
use App\Services\BookingService;
use App\Services\PaymentService;
use Illuminate\Support\Facades\Event;
use Laravel\Sanctum\Sanctum;
use Mockery;
use Tests\TestCase;

class BookingMutationGuardsTest extends TestCase
{
    protected function guestUser(): User
    {
        $user = User::create([
            'name' => 'Guard Guest',
            'email' => 'guard-'.uniqid().'@example.com',
            'password' => bcrypt('password'),
        ]);
        $role = Role::firstOrCreate(['name' => 'customer'], ['display_name' => 'Customer']);
        $user->roles()->attach($role->id);

        return $user;
    }

    /** @return array{0: Resort, 1: Branch, 2: Room, 3: Booking} */
    protected function onlineStay(User $user, array $bookingOverrides = []): array
    {
        $resort = Resort::create(['name' => 'Guard Resort', 'slug' => 'guard-'.uniqid(), 'address' => 'a', 'city' => 'c']);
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
            'room_number' => 'G1',
            'price_per_night' => 100,
            'status' => 'available',
        ]);

        $booking = app(BookingService::class)->createBooking(array_merge([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-06-01',
            'check_out' => '2029-06-03',
            'adults' => 2,
            'user_id' => $user->id,
            'source' => 'website',
            'payment_channel' => 'online',
        ], $bookingOverrides), $user);

        return [$resort, $branch, $room, $booking];
    }

    public function test_guest_cannot_change_dates_or_rooms_via_update(): void
    {
        $user = $this->guestUser();
        [, , $room, $booking] = $this->onlineStay($user);

        Sanctum::actingAs($user);

        $this->patchJson("/api/customer/bookings/{$booking->id}", [
            'check_in' => '2029-06-10',
            'check_out' => '2029-06-12',
        ])->assertStatus(422)->assertJsonValidationErrors(['check_in', 'check_out']);

        $this->patchJson("/api/customer/bookings/{$booking->id}", [
            'room_ids' => [$room->id],
        ])->assertStatus(422)->assertJsonValidationErrors(['room_ids']);

        $this->patchJson("/api/customer/bookings/{$booking->id}", [
            'status' => 'confirmed',
        ])->assertStatus(422)->assertJsonValidationErrors(['status']);
    }

    public function test_guest_can_update_special_requests_and_cancel(): void
    {
        $user = $this->guestUser();
        [, , , $booking] = $this->onlineStay($user);

        Sanctum::actingAs($user);

        $this->patchJson("/api/customer/bookings/{$booking->id}", [
            'special_requests' => 'Late check-in please',
        ])->assertOk()->assertJsonPath('data.special_requests', 'Late check-in please');

        $this->patchJson("/api/customer/bookings/{$booking->id}", [
            'status' => 'cancelled',
            'cancellation_reason' => 'Changed plans',
        ])->assertOk()->assertJsonPath('data.status', 'cancelled');
    }

    public function test_update_date_shift_detects_blocking_conflict(): void
    {
        $user = $this->guestUser();
        [$resort, $branch, $room, $bookingA] = $this->onlineStay($user);

        // Confirmed booking that blocks the room for overlapping dates.
        $blocker = User::create([
            'name' => 'Staff',
            'email' => 'staff-'.uniqid().'@example.com',
            'password' => bcrypt('password'),
        ]);
        $blocking = app(BookingService::class)->createBooking([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-07-10',
            'check_out' => '2029-07-12',
            'adults' => 1,
            'user_id' => $blocker->id,
            'source' => 'staff',
        ], $blocker);
        app(BookingService::class)->transitionStatus($blocking, 'confirmed', $blocker);

        // Move booking A onto the blocked window via the service (staff path).
        try {
            app(BookingService::class)->updateBooking($bookingA, [
                'check_in' => '2029-07-10',
                'check_out' => '2029-07-12',
            ], $blocker);
            $this->fail('Expected RoomUnavailableException');
        } catch (\App\Exceptions\RoomUnavailableException $e) {
            $this->assertSame(409, $e->status);
        }

        $this->assertSame('2029-06-01', $bookingA->fresh()->check_in->toDateString());
    }

    public function test_khqr_initiate_reuses_pending_under_booking_lock(): void
    {
        $user = $this->guestUser();
        [, , , $booking] = $this->onlineStay($user);

        $mock = Mockery::mock(BakongKhqrService::class);
        $mock->shouldReceive('generate')
            ->once()
            ->andReturn(['qr' => 'QR-DATA', 'md5' => 'cccccccccccccccccccccccccccccccc']);
        $this->app->instance(BakongKhqrService::class, $mock);

        Sanctum::actingAs($user);
        $first = $this->postJson("/api/customer/bookings/{$booking->id}/khqr")->assertCreated()->json('data.id');
        $second = $this->postJson("/api/customer/bookings/{$booking->id}/khqr")->assertCreated()->json('data.id');

        $this->assertSame($first, $second);
        $this->assertSame(1, Payment::where('booking_id', $booking->id)->where('status', 'pending')->count());
    }

    public function test_settle_excess_amount_flags_reconciliation(): void
    {
        Event::fake([BookingReconciliationRequiredEvent::class]);

        $user = $this->guestUser();
        [, , , $booking] = $this->onlineStay($user);

        // Partial payment already on the books leaves a smaller remaining balance.
        Payment::create([
            'booking_id' => $booking->id,
            'user_id' => $user->id,
            'source' => 'resort',
            'reference_type' => Booking::class,
            'reference_id' => $booking->id,
            'amount' => 100,
            'paid_amount' => 100,
            'status' => 'paid',
            'method' => 'cash',
            'transaction_ref' => 'TXN-PARTIAL',
            'paid_at' => now(),
        ]);
        app(\App\Services\FolioService::class)->recalculateAndPersistBalance($booking);
        $booking->refresh();

        $remaining = app(\App\Services\FolioService::class)->outstandingBalance($booking);
        $this->assertGreaterThan(0, $remaining);

        // Pending KHQR was created for more than what is still owed (stale / race).
        $excessPayment = Payment::create([
            'booking_id' => $booking->id,
            'user_id' => $user->id,
            'source' => 'resort',
            'reference_type' => Booking::class,
            'reference_id' => $booking->id,
            'amount' => $remaining + 50,
            'paid_amount' => 0,
            'balance' => $remaining + 50,
            'status' => 'pending',
            'method' => 'qr_code',
            'payment_method' => 'aba-khqr',
            'gateway' => 'bakong',
            'currency' => 'USD',
            'transaction_ref' => 'KHQR-EXCESS',
            'khqr_md5' => 'dddddddddddddddddddddddddddddddd',
            'qr_payload' => 'QR',
        ]);

        $settled = app(PaymentService::class)->settleResortPaymentRecord($excessPayment, [
            'gateway' => 'bakong',
            'gateway_ref' => 'excess-hash',
            'payment_reference' => 'excess-hash',
            'bakong_hash' => 'excess-hash',
            'response_data' => ['type' => 'khqr_settled'],
        ]);

        $payment = $settled['payment']->fresh();
        $booking->refresh();

        $this->assertSame('paid', $payment->status);
        $this->assertTrue($payment->needs_reconciliation);
        $this->assertStringContainsString('exceeds remaining balance', (string) $payment->reconciliation_reason);
        $this->assertTrue($booking->needs_reconciliation);
        Event::assertDispatched(BookingReconciliationRequiredEvent::class);
    }

    public function test_cancel_releases_coupon_usage(): void
    {
        $user = $this->guestUser();
        $coupon = Coupon::create([
            'code' => 'RELEASEME',
            'type' => 'percent',
            'value' => 10,
            'status' => 'active',
            'usage_limit' => 5,
            'used_count' => 0,
            'applicable_to' => 'rooms',
        ]);

        [, , , $booking] = $this->onlineStay($user, ['coupon_code' => 'RELEASEME']);

        $this->assertSame(1, (int) $coupon->fresh()->used_count);
        $this->assertSame(1, CouponUsage::where('booking_id', $booking->id)->whereNull('voided_at')->count());

        app(BookingService::class)->transitionStatus($booking, 'cancelled', $user, 'Checkout hold expired');

        $this->assertSame(0, (int) $coupon->fresh()->used_count);
        $this->assertSame(0, CouponUsage::where('booking_id', $booking->id)->whereNull('voided_at')->count());
        $this->assertSame(1, CouponUsage::where('booking_id', $booking->id)->whereNotNull('voided_at')->count());

        // Idempotent: a second release must not push used_count negative.
        app(\App\Services\CouponService::class)->releaseUsage($coupon->fresh(), $user, $booking->fresh());
        $this->assertSame(0, (int) $coupon->fresh()->used_count);
    }

    public function test_coupon_usage_limit_is_enforced_under_lock(): void
    {
        $user = $this->guestUser();
        $coupon = Coupon::create([
            'code' => 'ONCEONLY',
            'type' => 'fixed',
            'value' => 10,
            'status' => 'active',
            'usage_limit' => 1,
            'used_count' => 0,
            'applicable_to' => 'rooms',
            'min_order' => 0,
        ]);

        [, , , $first] = $this->onlineStay($user, ['coupon_code' => 'ONCEONLY']);
        $this->assertSame($coupon->id, $first->coupon_id);
        $this->assertSame(1, (int) $coupon->fresh()->used_count);

        $other = $this->guestUser();
        try {
            $this->onlineStay($other, [
                'coupon_code' => 'ONCEONLY',
                'check_in' => '2029-08-01',
                'check_out' => '2029-08-03',
            ]);
            $this->fail('Expected ValidationException for usage limit');
        } catch (\Illuminate\Validation\ValidationException $e) {
            $this->assertArrayHasKey('coupon_code', $e->errors());
        }
    }

    protected function tearDown(): void
    {
        Mockery::close();
        parent::tearDown();
    }
}
