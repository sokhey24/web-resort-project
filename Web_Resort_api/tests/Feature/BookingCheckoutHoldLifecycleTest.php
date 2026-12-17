<?php

namespace Tests\Feature;

use App\Events\BookingPaid;
use App\Listeners\ConfirmBookingWhenFullyPaid;
use App\Models\Booking;
use App\Models\BookingStatusLog;
use App\Models\Branch;
use App\Models\Payment;
use App\Models\Resort;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use App\Services\BookingService;
use Carbon\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BookingCheckoutHoldLifecycleTest extends TestCase
{
    protected function guestUser(): User
    {
        $user = User::create([
            'name' => 'Hold Guest',
            'email' => 'hold-'.uniqid().'@example.com',
            'password' => bcrypt('password'),
        ]);
        $role = Role::firstOrCreate(['name' => 'customer'], ['display_name' => 'Customer']);
        $user->roles()->attach($role->id);

        return $user;
    }

    /** @return array{0: Resort, 1: Branch, 2: Room} */
    protected function setupRoom(): array
    {
        $resort = Resort::create(['name' => 'Hold Resort', 'slug' => 'hold-'.uniqid(), 'address' => 'a', 'city' => 'c']);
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
            'room_number' => 'H1',
            'price_per_night' => 100,
            'status' => 'available',
        ]);

        return [$resort, $branch, $room];
    }

    public function test_confirmed_booking_blocks_overlap(): void
    {
        [$resort, $branch, $room] = $this->setupRoom();
        $user = $this->guestUser();
        $user->forceFill(['email_verified_at' => now()])->save();

        $booking = app(BookingService::class)->createBooking([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-01-10',
            'check_out' => '2029-01-12',
            'adults' => 2,
            'user_id' => $user->id,
            'source' => 'website',
            'payment_channel' => 'pay_at_resort',
        ], $user);

        $this->assertSame('confirmed', $booking->status);

        $svc = app(BookingService::class);
        $busy = $svc->overlappingRoomIds(
            [$room->id],
            Carbon::parse('2029-01-11'),
            Carbon::parse('2029-01-13')
        );
        $this->assertNotEmpty($busy);
    }

    public function test_active_pending_hold_blocks_until_expiry(): void
    {
        [$resort, $branch, $room] = $this->setupRoom();
        $user = $this->guestUser();
        Sanctum::actingAs($user);

        $id = $this->postJson('/api/customer/bookings', [
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-02-01',
            'check_out' => '2029-02-03',
            'adults' => 2,
            'source' => 'website',
            'payment_channel' => 'online',
        ])->assertCreated()->json('data.id');

        $booking = Booking::findOrFail($id);
        $this->assertSame('pending', $booking->status);
        $this->assertNotNull($booking->hold_expires_at);
        $this->assertTrue($booking->hold_expires_at->isFuture());

        $svc = app(BookingService::class);
        $this->assertNotEmpty($svc->overlappingRoomIds(
            [$room->id],
            Carbon::parse('2029-02-01'),
            Carbon::parse('2029-02-03')
        ));
    }

    public function test_expired_pending_hold_does_not_block_before_cleanup_job(): void
    {
        [$resort, $branch, $room] = $this->setupRoom();
        $user = $this->guestUser();

        $booking = app(BookingService::class)->createBooking([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-03-01',
            'check_out' => '2029-03-03',
            'adults' => 2,
            'user_id' => $user->id,
            'source' => 'website',
            'payment_channel' => 'online',
        ], $user);

        $booking->update(['hold_expires_at' => now()->subMinute()]);

        $svc = app(BookingService::class);
        $this->assertEmpty($svc->overlappingRoomIds(
            [$room->id],
            Carbon::parse('2029-03-01'),
            Carbon::parse('2029-03-03')
        ));
    }

    public function test_cancelled_booking_does_not_block(): void
    {
        [$resort, $branch, $room] = $this->setupRoom();
        $user = $this->guestUser();

        $booking = app(BookingService::class)->createBooking([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-04-01',
            'check_out' => '2029-04-03',
            'adults' => 2,
            'user_id' => $user->id,
            'source' => 'website',
            'payment_channel' => 'online',
        ], $user);

        app(BookingService::class)->transitionStatus($booking, 'cancelled', $user, 'Changed plans');

        $this->assertEmpty(app(BookingService::class)->overlappingRoomIds(
            [$room->id],
            Carbon::parse('2029-04-01'),
            Carbon::parse('2029-04-03')
        ));
    }

    public function test_payment_failure_releases_hold(): void
    {
        [$resort, $branch, $room] = $this->setupRoom();
        $user = $this->guestUser();

        $booking = app(BookingService::class)->createBooking([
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

        Payment::create([
            'booking_id' => $booking->id,
            'user_id' => $user->id,
            'source' => 'resort',
            'amount' => 100,
            'method' => 'qr_code',
            'payment_method' => 'aba-khqr',
            'paid_amount' => 0,
            'balance' => 100,
            'status' => 'failed',
            'note' => 'KHQR expired',
            'transaction_ref' => 'TXN-FAIL-'.uniqid(),
        ]);

        app(BookingService::class)->releaseCheckoutHold($booking, $user);

        $this->assertTrue($booking->fresh()->checkout_hold_expired);
        $this->assertEmpty(app(BookingService::class)->overlappingRoomIds(
            [$room->id],
            Carbon::parse('2029-05-01'),
            Carbon::parse('2029-05-03')
        ));
    }

    public function test_customer_release_hold_endpoint_frees_inventory(): void
    {
        [$resort, $branch, $room] = $this->setupRoom();
        $user = $this->guestUser();
        Sanctum::actingAs($user);

        $id = $this->postJson('/api/customer/bookings', [
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-05-20',
            'check_out' => '2029-05-22',
            'adults' => 2,
            'source' => 'website',
            'payment_channel' => 'online',
        ])->assertCreated()->json('data.id');

        $booking = Booking::findOrFail($id);
        $this->assertNotEmpty(app(BookingService::class)->overlappingRoomIds(
            [$room->id],
            Carbon::parse('2029-05-20'),
            Carbon::parse('2029-05-22')
        ));

        $this->postJson("/api/customer/bookings/{$id}/release-hold")->assertOk();

        $booking->refresh();
        $this->assertTrue($booking->checkout_hold_expired);
        $this->assertSame('pending', $booking->status);
        $this->assertEmpty(app(BookingService::class)->overlappingRoomIds(
            [$room->id],
            Carbon::parse('2029-05-20'),
            Carbon::parse('2029-05-22')
        ));
    }

    public function test_guest_resumes_identical_active_checkout_instead_of_duplicate_row(): void
    {
        [$resort, $branch, $room] = $this->setupRoom();
        $user = $this->guestUser();
        Sanctum::actingAs($user);

        $payload = [
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-06-01',
            'check_out' => '2029-06-03',
            'adults' => 2,
            'source' => 'website',
            'payment_channel' => 'online',
        ];

        $firstId = $this->postJson('/api/customer/bookings', $payload)->assertCreated()->json('data.id');
        $secondId = $this->postJson('/api/customer/bookings', $payload)->assertCreated()->json('data.id');

        $this->assertSame((int) $firstId, (int) $secondId);
        $this->assertSame(1, Booking::query()->where('user_id', $user->id)->where('status', 'pending')->count());
    }

    public function test_pending_checkout_list_and_abandon_release_inventory_without_session(): void
    {
        [$resort, $branch, $room] = $this->setupRoom();
        $user = $this->guestUser();
        Sanctum::actingAs($user);

        $payload = [
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-06-15',
            'check_out' => '2029-06-17',
            'adults' => 2,
            'source' => 'website',
            'payment_channel' => 'online',
        ];

        $id = $this->postJson('/api/customer/bookings', $payload)->assertCreated()->json('data.id');

        $list = $this->getJson('/api/customer/bookings/pending-checkout')->assertOk()->json('data');
        $this->assertNotEmpty($list);
        $this->assertSame((int) $id, (int) $list[0]['id']);
        $this->assertTrue($list[0]['checkout_hold_active']);

        $this->postJson('/api/customer/bookings/pending-checkout/abandon', [
            'booking_id' => $id,
        ])->assertOk();

        $booking = Booking::findOrFail($id);
        $this->assertSame('cancelled', $booking->status);
        $this->assertEmpty(app(BookingService::class)->overlappingRoomIds(
            [$room->id],
            Carbon::parse('2029-06-15'),
            Carbon::parse('2029-06-17')
        ));
    }

    public function test_concurrent_booking_attempts_only_one_succeeds(): void
    {
        [$resort, $branch, $room] = $this->setupRoom();
        $userA = $this->guestUser();
        $userB = $this->guestUser();
        Sanctum::actingAs($userA);

        $payload = [
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-06-10',
            'check_out' => '2029-06-12',
            'adults' => 2,
            'source' => 'website',
            'payment_channel' => 'online',
        ];

        $this->postJson('/api/customer/bookings', $payload)->assertCreated();

        Sanctum::actingAs($userB);
        $this->postJson('/api/customer/bookings', $payload)->assertStatus(409);
    }

    public function test_checkout_hold_uses_configured_seconds(): void
    {
        config(['booking.checkout_hold_seconds' => 30]);
        [$resort, $branch, $room] = $this->setupRoom();
        $user = $this->guestUser();

        $booking = app(BookingService::class)->createBooking([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-09-01',
            'check_out' => '2029-09-03',
            'adults' => 2,
            'user_id' => $user->id,
            'source' => 'website',
            'payment_channel' => 'online',
        ], $user);

        $this->assertNotNull($booking->hold_expires_at);
        $this->assertTrue($booking->hold_expires_at->lte(now()->addSeconds(31)));
        $this->assertTrue($booking->hold_expires_at->gte(now()->addSeconds(14)));
    }

    public function test_active_hold_does_not_block_different_stay_dates(): void
    {
        [$resort, $branch, $room] = $this->setupRoom();
        $user = $this->guestUser();

        app(BookingService::class)->createBooking([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-10-10',
            'check_out' => '2029-10-12',
            'adults' => 2,
            'user_id' => $user->id,
            'source' => 'website',
            'payment_channel' => 'online',
        ], $user);

        $svc = app(BookingService::class);
        $this->assertEmpty($svc->overlappingRoomIds(
            [$room->id],
            Carbon::parse('2029-10-13'),
            Carbon::parse('2029-10-15')
        ));
    }

    public function test_unauthorized_user_cannot_release_another_users_hold(): void
    {
        [$resort, $branch, $room] = $this->setupRoom();
        $owner = $this->guestUser();
        $other = $this->guestUser();

        $booking = app(BookingService::class)->createBooking([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-07-01',
            'check_out' => '2029-07-02',
            'adults' => 2,
            'user_id' => $owner->id,
            'source' => 'website',
            'payment_channel' => 'online',
        ], $owner);

        Sanctum::actingAs($other);
        $this->postJson("/api/customer/bookings/{$booking->id}/release-hold")->assertForbidden();
    }

    public function test_booking_paid_listener_confirms_when_fully_paid_idempotent(): void
    {
        [$resort, $branch, $room] = $this->setupRoom();
        $user = $this->guestUser();

        $booking = app(BookingService::class)->createBooking([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-08-01',
            'check_out' => '2029-08-02',
            'adults' => 2,
            'user_id' => $user->id,
            'source' => 'website',
            'payment_channel' => 'online',
        ], $user);

        $payment = Payment::create([
            'booking_id' => $booking->id,
            'user_id' => $user->id,
            'source' => 'resort',
            'amount' => (float) $booking->total_amount,
            'method' => 'qr_code',
            'payment_method' => 'aba-khqr',
            'paid_amount' => (float) $booking->total_amount,
            'balance' => 0,
            'status' => 'paid',
            'paid_at' => now(),
            'transaction_ref' => 'TXN-PAID-'.uniqid(),
        ]);

        $booking->update(['balance_due' => 0, 'deposit_amount' => $booking->total_amount]);

        $listener = app(ConfirmBookingWhenFullyPaid::class);
        $event = new BookingPaid((int) $booking->id, (int) $payment->id);
        $listener->handle($event);
        $listener->handle($event);

        $this->assertSame('confirmed', $booking->fresh()->status);
        $this->assertNull($booking->fresh()->hold_expires_at);
    }

    public function test_pay_at_resort_confirms_on_create(): void
    {
        [$resort, $branch, $room] = $this->setupRoom();
        $user = $this->guestUser();
        $user->forceFill(['email_verified_at' => now()])->save();
        Sanctum::actingAs($user);

        $status = $this->postJson('/api/customer/bookings', [
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-09-01',
            'check_out' => '2029-09-02',
            'adults' => 2,
            'source' => 'website',
            'payment_channel' => 'pay_at_resort',
        ])->assertCreated()->json('data.status');

        $this->assertSame('confirmed', $status);
    }

    public function test_pay_at_resort_stays_pending_when_guest_unverified(): void
    {
        [$resort, $branch, $room] = $this->setupRoom();
        $user = $this->guestUser();
        $this->assertNull($user->email_verified_at);
        Sanctum::actingAs($user);

        $status = $this->postJson('/api/customer/bookings', [
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-09-10',
            'check_out' => '2029-09-12',
            'adults' => 2,
            'source' => 'website',
            'payment_channel' => 'pay_at_resort',
        ])->assertCreated()->json('data.status');

        $this->assertSame('pending', $status);
    }

    public function test_late_payment_does_not_confirm_when_room_reallocated(): void
    {
        [$resort, $branch, $room] = $this->setupRoom();
        $userA = $this->guestUser();
        $userB = $this->guestUser();

        $bookingA = app(BookingService::class)->createBooking([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-10-10',
            'check_out' => '2029-10-12',
            'adults' => 2,
            'user_id' => $userA->id,
            'source' => 'website',
            'payment_channel' => 'online',
        ], $userA);

        $bookingA->update(['hold_expires_at' => now()->subMinute()]);

        $bookingB = app(BookingService::class)->createBooking([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-10-10',
            'check_out' => '2029-10-12',
            'adults' => 2,
            'user_id' => $userB->id,
            'source' => 'website',
            'payment_channel' => 'online',
        ], $userB);

        $this->assertSame('pending', $bookingB->status);

        $bookingA->update([
            'balance_due' => 0,
            'deposit_amount' => $bookingA->total_amount,
        ]);

        app(BookingService::class)->confirmIfFullyPaid($bookingA->fresh(), $userA);

        $bookingA->refresh();
        $this->assertSame('pending', $bookingA->status);
        $this->assertStringContainsString('confirmation blocked', strtolower((string) $bookingA->internal_notes));
        $this->assertSame('pending', $bookingB->fresh()->status);
    }

    public function test_expire_checkout_holds_command_cancels_and_logs_status(): void
    {
        [$resort, $branch, $room] = $this->setupRoom();
        $user = $this->guestUser();

        $booking = app(BookingService::class)->createBooking([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-11-01',
            'check_out' => '2029-11-03',
            'adults' => 2,
            'user_id' => $user->id,
            'source' => 'website',
            'payment_channel' => 'online',
        ], $user);

        $booking->update(['hold_expires_at' => now()->subMinute()]);

        $this->artisan('bookings:expire-checkout-holds')->assertSuccessful();

        $booking->refresh();
        $this->assertSame('cancelled', $booking->status);
        $this->assertNull($booking->hold_expires_at);

        $this->assertTrue(
            BookingStatusLog::query()
                ->where('booking_id', $booking->id)
                ->where('new_status', 'cancelled')
                ->where('note', 'Checkout hold expired')
                ->exists()
        );
    }

    public function test_confirming_unpaid_staff_pending_does_not_set_cancelled_metadata(): void
    {
        [$resort, $branch, $room] = $this->setupRoom();
        $staff = User::create([
            'name' => 'Staff',
            'email' => 'staff-hold-'.uniqid().'@example.com',
            'password' => bcrypt('password'),
        ]);
        $role = Role::firstOrCreate(['name' => 'admin'], ['display_name' => 'Admin']);
        $staff->roles()->attach($role->id);

        $booking = app(BookingService::class)->createBooking([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-12-01',
            'check_out' => '2029-12-03',
            'adults' => 2,
            'user_id' => $staff->id,
            'source' => 'staff',
            'status' => 'pending',
        ], $staff);

        $this->assertGreaterThan(0, (float) $booking->balance_due);

        $confirmed = app(BookingService::class)->transitionStatus($booking->fresh(), 'confirmed', $staff);

        $this->assertSame('confirmed', $confirmed->status);
        $this->assertNull($confirmed->cancelled_at);
        $this->assertNull($confirmed->cancellation_reason);
    }

    public function test_create_booking_under_row_lock_rejects_second_overlapping_allocation(): void
    {
        [$resort, $branch, $room] = $this->setupRoom();
        $userA = $this->guestUser();
        $userB = $this->guestUser();
        $svc = app(BookingService::class);

        $base = [
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_ids' => [$room->id],
            'check_in' => '2029-08-15',
            'check_out' => '2029-08-17',
            'adults' => 2,
            'source' => 'website',
            'payment_channel' => 'online',
        ];

        $svc->createBooking($base + ['user_id' => $userA->id], $userA);

        $this->expectException(\App\Exceptions\RoomUnavailableException::class);
        $svc->createBooking($base + ['user_id' => $userB->id], $userB);
    }
}
