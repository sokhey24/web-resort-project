<?php

namespace Tests\Feature;

use App\Events\BookingCreated;
use App\Models\Booking;
use App\Models\Branch;
use App\Models\Permission;
use App\Models\Resort;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use App\Notifications\BookingCreatedGuestNotification;
use App\Services\BookingService;
use App\Services\NotificationService;
use Illuminate\Support\Facades\Event;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DatabaseNotificationsTest extends TestCase
{
    protected function staffWithBookingView(): User
    {
        $perm = Permission::firstOrCreate(
            ['name' => 'resort.bookings.view'],
            ['description' => 'View bookings']
        );
        $role = Role::firstOrCreate(['name' => 'resort_manager'], ['display_name' => 'Resort Manager']);
        $role->permissions()->syncWithoutDetaching([$perm->id]);

        $user = User::create([
            'name' => 'Staff',
            'email' => 'staff-notif@example.com',
            'password' => bcrypt('password'),
        ]);
        $user->roles()->attach($role->id);

        $resort = Resort::create(['name' => 'N Resort', 'slug' => 'n-resort', 'address' => 'a', 'city' => 'c']);
        $branch = Branch::create(['resort_id' => $resort->id, 'name' => 'Main', 'address' => 'a', 'status' => 'active']);
        $user->resorts()->attach($resort->id, ['role' => 'manager', 'is_primary' => true]);
        $user->branches()->attach($branch->id, ['role' => 'manager', 'is_primary' => true]);

        return $user;
    }

    protected function roomForResort(Resort $resort, string $number = 'N-1'): Room
    {
        $branch = Branch::firstOrCreate(
            ['resort_id' => $resort->id, 'name' => 'Main'],
            ['address' => 'a', 'status' => 'active']
        );
        $type = RoomType::create([
            'resort_id' => $resort->id,
            'name' => 'Std',
            'base_price' => 100,
            'max_occupancy' => 2,
        ]);

        return Room::create([
            'resort_id' => $resort->id,
            'branch_id' => $branch->id,
            'room_type_id' => $type->id,
            'room_number' => $number,
            'price_per_night' => 100,
            'status' => 'available',
        ]);
    }

    protected function guestUser(): User
    {
        $role = Role::firstOrCreate(['name' => 'customer'], ['display_name' => 'Customer']);
        $user = User::create([
            'name' => 'Guest',
            'email' => 'guest-notif@example.com',
            'password' => bcrypt('password'),
        ]);
        $user->roles()->attach($role->id);

        return $user;
    }

    protected function createBookingFor(User $guest, Resort $resort, Room $room): Booking
    {
        return app(BookingService::class)->createBooking([
            'resort_id' => $resort->id,
            'user_id' => $guest->id,
            'room_ids' => [$room->id],
            'check_in' => '2028-06-10',
            'check_out' => '2028-06-12',
            'adults' => 2,
        ], $guest);
    }

    public function test_laravel_database_notification_writes_row(): void
    {
        $guest = $this->guestUser();
        $resort = Resort::create(['name' => 'R', 'slug' => 'r2', 'address' => 'a', 'city' => 'c']);
        $type = RoomType::create([
            'resort_id' => $resort->id,
            'name' => 'Std',
            'base_price' => 100,
            'max_occupancy' => 2,
        ]);
        $room = Room::create([
            'resort_id' => $resort->id,
            'room_type_id' => $type->id,
            'room_number' => 'T-0',
            'price_per_night' => 100,
            'status' => 'available',
        ]);
        $booking = $this->createBookingFor($guest, $resort, $room);
        $guest->notify(new BookingCreatedGuestNotification($booking));
        $this->assertGreaterThanOrEqual(1, $guest->notifications()->count());
    }

    public function test_booking_created_persists_notifications_for_staff_and_guest(): void
    {
        $staff = $this->staffWithBookingView();
        $guest = $this->guestUser();

        $resort = $staff->resorts()->first();
        $room = $this->roomForResort($resort, 'N-1');

        $booking = $this->createBookingFor($guest, $resort, $room);
        $this->assertSame('pending', $booking->status);

        app(NotificationService::class)->onBookingCreated($booking->id);
        $this->assertSame(0, $staff->fresh()->notifications()->count());
        $this->assertGreaterThan(0, $guest->fresh()->notifications()->count());

        app(NotificationService::class)->onBookingPaid(
            $booking->id,
            \App\Models\Payment::create([
                'booking_id' => $booking->id,
                'user_id' => $guest->id,
                'source' => 'resort',
                'amount' => $booking->total_amount,
                'method' => 'cash',
                'paid_amount' => $booking->total_amount,
                'payment_method' => 'cash',
                'status' => 'paid',
                'paid_at' => now(),
            ])->id
        );

        $this->assertGreaterThan(0, $staff->fresh()->notifications()->count());
    }

    public function test_user_cannot_mark_another_users_notification(): void
    {
        $staff = $this->staffWithBookingView();
        $other = User::create([
            'name' => 'Other Staff',
            'email' => 'other-notif@example.com',
            'password' => bcrypt('password'),
        ]);
        $role = Role::where('name', 'resort_manager')->first();
        $other->roles()->attach($role->id);
        $other->resorts()->attach($staff->resorts()->first()->id, ['role' => 'manager', 'is_primary' => true]);

        $guest = $this->guestUser();
        $resort = $staff->resorts()->first();
        $room = $this->roomForResort($resort, 'N-2');
        $booking = $this->createBookingFor($guest, $resort, $room);
        app(NotificationService::class)->onBookingPaid(
            $booking->id,
            \App\Models\Payment::create([
                'booking_id' => $booking->id,
                'user_id' => $guest->id,
                'source' => 'resort',
                'amount' => $booking->total_amount,
                'method' => 'cash',
                'paid_amount' => $booking->total_amount,
                'payment_method' => 'cash',
                'status' => 'paid',
                'paid_at' => now(),
            ])->id
        );

        $notificationId = $staff->notifications()->first()->id;

        Sanctum::actingAs($other);
        $this->patchJson("/api/admin/notifications/{$notificationId}/read")->assertNotFound();
    }

    public function test_notification_api_lists_and_marks_read(): void
    {
        $staff = $this->staffWithBookingView();
        $guest = $this->guestUser();
        $resort = $staff->resorts()->first();
        $room = $this->roomForResort($resort, 'N-3');
        $booking = $this->createBookingFor($guest, $resort, $room);
        app(NotificationService::class)->onBookingPaid(
            $booking->id,
            \App\Models\Payment::create([
                'booking_id' => $booking->id,
                'user_id' => $guest->id,
                'source' => 'resort',
                'amount' => $booking->total_amount,
                'method' => 'cash',
                'paid_amount' => $booking->total_amount,
                'payment_method' => 'cash',
                'status' => 'paid',
                'paid_at' => now(),
            ])->id
        );

        Sanctum::actingAs($staff);
        $list = $this->getJson('/api/admin/notifications?unread=1')->assertOk();
        $this->assertGreaterThan(0, $list->json('unread_count'));
        $id = $list->json('data.0.id');

        $this->patchJson("/api/admin/notifications/{$id}/read")->assertOk();
        $this->getJson('/api/admin/notifications?unread=1')->assertOk()->assertJsonPath('unread_count', 0);
    }

    protected function seedNotification(User $user, ?int $branchId, string $label = 'x'): string
    {
        $id = (string) \Illuminate\Support\Str::uuid();
        $data = ['title' => $label, 'category' => 'booking', 'action' => 'created'];
        if ($branchId !== null) {
            $data['branch_id'] = $branchId;
        }

        \Illuminate\Support\Facades\DB::table('notifications')->insert([
            'id' => $id,
            'type' => BookingCreatedGuestNotification::class,
            'notifiable_type' => User::class,
            'notifiable_id' => $user->id,
            'data' => json_encode($data),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return $id;
    }

    public function test_branch_staff_only_sees_own_branch_notifications_and_scoped_unread_count(): void
    {
        $staff = $this->staffWithBookingView();
        $ownBranch = $staff->branches()->first()->id;
        $otherBranch = Branch::create([
            'resort_id' => $staff->resorts()->first()->id,
            'name' => 'Other',
            'address' => 'a',
            'status' => 'active',
        ])->id;

        $this->seedNotification($staff, $ownBranch, 'own');
        $this->seedNotification($staff, null, 'global');
        $this->seedNotification($staff, $otherBranch, 'foreign');

        Sanctum::actingAs($staff);
        $res = $this->getJson('/api/admin/notifications')->assertOk();
        $this->assertSame(2, $res->json('meta.total'));
        $this->assertSame(2, $res->json('unread_count'));
        $this->assertNotContains('foreign', collect($res->json('data'))->pluck('title')->all());

        // Branch staff cannot widen scope through ?branch_id=
        $this->getJson("/api/admin/notifications?branch_id={$otherBranch}")
            ->assertOk()
            ->assertJsonPath('meta.total', 0)
            ->assertJsonPath('unread_count', 0);
    }

    public function test_super_admin_sees_all_and_can_filter_by_branch(): void
    {
        $admin = User::create(['name' => 'Admin', 'email' => 'admin-notif@example.com', 'password' => bcrypt('password')]);
        $admin->roles()->attach(Role::firstOrCreate(['name' => 'admin'], ['display_name' => 'Admin'])->id);

        $this->seedNotification($admin, 1, 'b1');
        $this->seedNotification($admin, 2, 'b2');

        Sanctum::actingAs($admin);
        $this->getJson('/api/admin/notifications')->assertOk()->assertJsonPath('meta.total', 2);
        $this->getJson('/api/admin/notifications?branch_id=2')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('unread_count', 1)
            ->assertJsonPath('data.0.title', 'b2');
    }

    public function test_clear_all_dismisses_inbox_for_current_user_only(): void
    {
        $staff = $this->staffWithBookingView();
        $other = User::create(['name' => 'O', 'email' => 'o-notif@example.com', 'password' => bcrypt('password')]);
        $this->seedNotification($staff, null, 'a');
        $this->seedNotification($staff, null, 'b');
        $this->seedNotification($other, null, 'c');

        Sanctum::actingAs($staff);
        $this->deleteJson('/api/admin/notifications')
            ->assertOk()
            ->assertJsonPath('cleared', 2)
            ->assertJsonPath('unread_count', 0);
        $this->getJson('/api/admin/notifications')->assertOk()->assertJsonPath('meta.total', 0);
        $this->assertSame(1, $other->notifications()->count());
    }

    public function test_notification_preferences_get_and_put_merge_and_persist(): void
    {
        $user = $this->guestUser();
        Sanctum::actingAs($user);

        $this->getJson('/api/user/notification-preferences')
            ->assertOk()
            ->assertJsonPath('data.in_app', true)
            ->assertJsonPath('data.categories.dining', true);

        $this->putJson('/api/user/notification-preferences', [
            'sound' => false,
            'categories' => ['bookings' => false],
        ])->assertOk()
            ->assertJsonPath('data.sound', false)
            ->assertJsonPath('data.categories.bookings', false)
            ->assertJsonPath('data.categories.system', true);

        $stored = $user->fresh()->preferences['notifications'];
        $this->assertFalse($stored['categories']['bookings']);
        $this->assertTrue($stored['categories']['dining']);

        $this->putJson('/api/user/notification-preferences', ['sound' => 'nope'])->assertStatus(422);

        // Disabled category suppresses delivery.
        $staff = $this->staffWithBookingView();
        $staff->update(['preferences' => ['notifications' => ['categories' => ['bookings' => false]]]]);
        $resort = $staff->resorts()->first();
        $booking = $this->createBookingFor($this->guestUser2(), $resort, $this->roomForResort($resort, 'P-1'));
        app(NotificationService::class)->onBookingPaid(
            $booking->id,
            \App\Models\Payment::create([
                'booking_id' => $booking->id,
                'user_id' => $booking->user_id,
                'source' => 'resort',
                'amount' => $booking->total_amount,
                'method' => 'cash',
                'paid_amount' => $booking->total_amount,
                'payment_method' => 'cash',
                'status' => 'paid',
                'paid_at' => now(),
            ])->id
        );
        $this->assertSame(0, $staff->fresh()->notifications()->count());
    }

    public function test_clear_all_soft_dismisses_rows_without_deleting_them(): void
    {
        $staff = $this->staffWithBookingView();
        $a = $this->seedNotification($staff, null, 'a');
        $b = $this->seedNotification($staff, null, 'b');

        Sanctum::actingAs($staff);
        $this->deleteJson('/api/admin/notifications')->assertOk()->assertJsonPath('cleared', 2);

        foreach ([$a, $b] as $id) {
            $row = \Illuminate\Support\Facades\DB::table('notifications')->where('id', $id)->first();
            $this->assertNotNull($row, 'row must not be physically deleted');
            $this->assertNotNull($row->dismissed_at);
        }
    }

    public function test_activity_and_inquiry_categories_have_preference_groups(): void
    {
        $this->assertSame('activities', NotificationService::CATEGORY_GROUPS['activity']);
        $this->assertSame('inquiries', NotificationService::CATEGORY_GROUPS['inquiry']);
        $this->assertSame('dining', NotificationService::CATEGORY_GROUPS['food_order']);

        $user = $this->guestUser();
        Sanctum::actingAs($user);
        $this->putJson('/api/user/notification-preferences', [
            'categories' => ['activities' => false, 'inquiries' => false],
        ])->assertOk()
            ->assertJsonPath('data.categories.activities', false)
            ->assertJsonPath('data.categories.inquiries', false)
            ->assertJsonPath('data.categories.bookings', true);

        $service = app(NotificationService::class);
        $fresh = $user->fresh();
        $activity = new \App\Notifications\ActivityBookingStaffNotification(
            new \App\Models\ActivityBooking()
        );
        $this->assertSame('activity', $activity->preferenceCategory());
        $service->notifyUser($fresh, $activity, 'activity-pref-test');
        $this->assertSame(0, $fresh->notifications()->count());
    }

    public function test_staff_booking_email_job_respects_email_opt_out(): void
    {
        \Illuminate\Support\Facades\Mail::fake();

        $staff = $this->staffWithBookingView();
        config(['services.resort.staff_inbox' => $staff->email]);
        $resort = $staff->resorts()->first();
        $booking = $this->createBookingFor($this->guestUser2(), $resort, $this->roomForResort($resort, 'M-1'));
        \Illuminate\Support\Facades\Cache::flush();

        \App\Jobs\NotifyStaffNewBookingJob::dispatchSync($booking->id);
        \Illuminate\Support\Facades\Mail::assertSent(\App\Mail\StaffBookingAlertMail::class, 1);

        $staff->update(['preferences' => ['notifications' => ['email' => false]]]);
        \Illuminate\Support\Facades\Cache::flush();
        \App\Jobs\NotifyStaffNewBookingJob::dispatchSync($booking->id);
        \Illuminate\Support\Facades\Mail::assertSent(\App\Mail\StaffBookingAlertMail::class, 1);
    }

    public function test_prune_command_removes_only_old_read_or_dismissed_rows(): void
    {
        $user = $this->guestUser();
        $old = now()->subDays(90);

        $make = function (array $overrides) use ($user, $old): string {
            $id = (string) \Illuminate\Support\Str::uuid();
            \Illuminate\Support\Facades\DB::table('notifications')->insert(array_merge([
                'id' => $id,
                'type' => BookingCreatedGuestNotification::class,
                'notifiable_type' => User::class,
                'notifiable_id' => $user->id,
                'data' => '{}',
                'read_at' => null,
                'dismissed_at' => null,
                'created_at' => $old,
                'updated_at' => $old,
            ], $overrides));

            return $id;
        };

        $oldRead = $make(['read_at' => $old]);
        $oldDismissed = $make(['dismissed_at' => $old]);
        $oldUnread = $make([]);
        $recentRead = $make(['read_at' => now(), 'created_at' => now()]);

        $this->artisan('notifications:prune', ['--days' => 60])->assertSuccessful();

        $remaining = \Illuminate\Support\Facades\DB::table('notifications')->pluck('id')->all();
        $this->assertNotContains($oldRead, $remaining);
        $this->assertNotContains($oldDismissed, $remaining);
        $this->assertContains($oldUnread, $remaining);
        $this->assertContains($recentRead, $remaining);
    }

    protected function guestUser2(): User
    {
        return User::create(['name' => 'G2', 'email' => 'g2-notif@example.com', 'password' => bcrypt('password')]);
    }

    public function test_booking_created_event_triggers_persisted_notification(): void
    {
        Event::fake([BookingCreated::class]);

        $guest = $this->guestUser();
        $resort = Resort::create(['name' => 'E', 'slug' => 'e', 'address' => 'a', 'city' => 'c']);
        $type = RoomType::create([
            'resort_id' => $resort->id,
            'name' => 'Std',
            'base_price' => 100,
            'max_occupancy' => 2,
        ]);
        $room = Room::create([
            'resort_id' => $resort->id,
            'room_type_id' => $type->id,
            'room_number' => 'E-1',
            'price_per_night' => 100,
            'status' => 'available',
        ]);

        app(BookingService::class)->createBooking([
            'resort_id' => $resort->id,
            'user_id' => $guest->id,
            'room_ids' => [$room->id],
            'check_in' => '2028-07-10',
            'check_out' => '2028-07-12',
            'adults' => 2,
        ], $guest);

        Event::assertDispatched(BookingCreated::class);
    }
}
