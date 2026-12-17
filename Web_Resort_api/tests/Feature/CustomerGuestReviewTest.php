<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Branch;
use App\Models\GeneralSetting;
use App\Models\Resort;
use App\Models\Review;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use App\Services\ReviewService;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CustomerGuestReviewTest extends TestCase
{

    protected function customer(string $email = 'guest@example.com'): User
    {
        $user = User::create([
            'name' => 'Guest User',
            'email' => $email,
            'password' => bcrypt('password123'),
        ]);
        $role = Role::firstOrCreate(['name' => 'customer'], ['display_name' => 'Customer']);
        $user->roles()->attach($role->id);

        return $user;
    }

    protected function resortWithRoom(): array
    {
        $resort = Resort::create([
            'name' => 'Solara Test',
            'slug' => 'solara-test',
            'address' => '1 Test St',
            'city' => 'Phnom Penh',
        ]);

        $type = RoomType::create([
            'resort_id' => $resort->id,
            'name' => 'Ocean Villa',
            'base_price' => 200,
            'max_occupancy' => 4,
        ]);

        $room = Room::create([
            'resort_id' => $resort->id,
            'room_type_id' => $type->id,
            'room_number' => 'KH-003',
            'price_per_night' => 200,
            'status' => 'available',
        ]);

        return [$resort, $room];
    }

    protected function completedBooking(
        User $user,
        Resort $resort,
        Room $room,
        ?\DateTimeInterface $checkIn = null,
        ?\DateTimeInterface $checkOut = null,
    ): Booking {
        $checkIn = $checkIn ?? now()->subDays(5);
        $checkOut = $checkOut ?? now()->subDays(2);
        $nights = max(1, (int) $checkIn->diff($checkOut)->days);

        $booking = Booking::create([
            'user_id' => $user->id,
            'resort_id' => $resort->id,
            'booking_code' => 'BK-TEST-'.uniqid(),
            'check_in' => $checkIn,
            'check_out' => $checkOut,
            'nights' => $nights,
            'adults' => 2,
            'subtotal' => 600,
            'total_amount' => 600,
            'balance_due' => 0,
            'status' => 'completed',
            'completed_at' => $checkOut,
        ]);

        $booking->rooms()->attach($room->id, [
            'price_per_night' => 200,
            'nights' => $nights,
            'subtotal' => 600,
            'net_subtotal' => 600,
        ]);

        return $booking;
    }

    public function test_public_reviews_list_is_approved_only(): void
    {
        [$resort, $room] = $this->resortWithRoom();
        $user = $this->customer();

        Review::create([
            'user_id' => $user->id,
            'booking_id' => null,
            'room_id' => $room->id,
            'resort_id' => $resort->id,
            'rating' => 5,
            'title' => 'Pending',
            'comment' => 'Should not appear',
            'status' => 'pending',
        ]);

        $approved = Review::create([
            'user_id' => $user->id,
            'booking_id' => null,
            'room_id' => $room->id,
            'resort_id' => $resort->id,
            'rating' => 5,
            'title' => 'Amazing',
            'comment' => 'Great stay',
            'status' => 'approved',
        ]);

        $this->getJson('/api/customer/reviews?status=pending')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $approved->id);

        $this->getJson('/api/customer/reviews?status=approved&per_page=6')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $approved->id)
            ->assertJsonMissingPath('data.0.user.email')
            ->assertJsonMissingPath('data.0.user.id')
            ->assertJsonMissingPath('data.0.status')
            ->assertJsonMissingPath('data.0.booking')
            ->assertJsonMissingPath('data.0.room.id');
    }

    public function test_customer_can_submit_review_for_completed_stay(): void
    {
        [$resort, $room] = $this->resortWithRoom();
        $user = $this->customer();
        $this->completedBooking($user, $resort, $room);

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/customer/reviews', [
            'room_id' => $room->id,
            'rating' => 5,
            'title' => 'Amazing stay',
            'comment' => 'The room was excellent.',
        ])->assertCreated();

        $this->assertDatabaseHas('reviews', [
            'user_id' => $user->id,
            'room_id' => $room->id,
            'status' => 'pending',
            'rating' => 5,
        ]);

        $response->assertJsonPath('data.status', 'pending');
    }

    public function test_cannot_review_room_from_another_customers_booking(): void
    {
        [$resort, $room] = $this->resortWithRoom();
        $owner = $this->customer('owner@example.com');
        $intruder = $this->customer('intruder@example.com');
        $this->completedBooking($owner, $resort, $room);

        Sanctum::actingAs($intruder);

        $this->postJson('/api/customer/reviews', [
            'room_id' => $room->id,
            'rating' => 5,
            'comment' => 'Not my room',
        ])->assertStatus(422);
    }

    public function test_duplicate_review_is_rejected(): void
    {
        [$resort, $room] = $this->resortWithRoom();
        $user = $this->customer();
        $booking = $this->completedBooking($user, $resort, $room);

        Review::create([
            'user_id' => $user->id,
            'booking_id' => $booking->id,
            'room_id' => $room->id,
            'resort_id' => $resort->id,
            'rating' => 4,
            'comment' => 'First review',
            'status' => 'approved',
        ]);

        Sanctum::actingAs($user);

        $this->postJson('/api/customer/reviews', [
            'room_id' => $room->id,
            'rating' => 5,
            'comment' => 'Second review',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['room_id']);
    }

    public function test_whitespace_only_comment_is_rejected_on_create(): void
    {
        [$resort, $room] = $this->resortWithRoom();
        $user = $this->customer();
        $this->completedBooking($user, $resort, $room);

        Sanctum::actingAs($user);

        $this->postJson('/api/customer/reviews', [
            'room_id' => $room->id,
            'rating' => 5,
            'comment' => '   ',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['comment']);
    }

    public function test_invalid_rating_is_rejected(): void
    {
        [$resort, $room] = $this->resortWithRoom();
        $user = $this->customer();
        $this->completedBooking($user, $resort, $room);

        Sanctum::actingAs($user);

        $this->postJson('/api/customer/reviews', [
            'room_id' => $room->id,
            'rating' => 0,
            'comment' => 'Bad rating',
        ])->assertStatus(422);

        $this->postJson('/api/customer/reviews', [
            'room_id' => $room->id,
            'rating' => 6,
            'comment' => 'Bad rating',
        ])->assertStatus(422);

        $this->postJson('/api/customer/reviews', [
            'room_id' => $room->id,
            'rating' => 'abc',
            'comment' => 'Bad rating',
        ])->assertStatus(422);
    }

    public function test_public_reviews_filtered_by_branch_include_distribution(): void
    {
        $resort = Resort::create([
            'name' => 'Solara Branch Filter',
            'slug' => 'solara-branch-filter',
            'address' => '1 Test St',
            'city' => 'Phnom Penh',
        ]);

        $branchA = Branch::create([
            'resort_id' => $resort->id,
            'name' => 'Branch A',
            'address' => 'A St',
            'status' => 'active',
        ]);

        $branchB = Branch::create([
            'resort_id' => $resort->id,
            'name' => 'Branch B',
            'address' => 'B St',
            'status' => 'active',
        ]);

        $type = RoomType::create([
            'resort_id' => $resort->id,
            'name' => 'Suite',
            'base_price' => 200,
            'max_occupancy' => 4,
        ]);

        $roomA = Room::create([
            'resort_id' => $resort->id,
            'branch_id' => $branchA->id,
            'room_type_id' => $type->id,
            'room_number' => 'A-101',
            'price_per_night' => 200,
            'status' => 'available',
        ]);

        $roomB = Room::create([
            'resort_id' => $resort->id,
            'branch_id' => $branchB->id,
            'room_type_id' => $type->id,
            'room_number' => 'B-101',
            'price_per_night' => 200,
            'status' => 'available',
        ]);

        $user = $this->customer('branch-filter@example.com');

        $makeReview = function (Room $room, int $rating, string $status) use ($user, $resort) {
            return Review::create([
                'user_id' => $user->id,
                'booking_id' => null,
                'room_id' => $room->id,
                'resort_id' => $resort->id,
                'rating' => $rating,
                'title' => "R{$rating}",
                'comment' => 'Comment',
                'status' => $status,
            ]);
        };

        $makeReview($roomA, 5, 'approved');
        $makeReview($roomA, 5, 'approved');
        $makeReview($roomA, 4, 'approved');
        $makeReview($roomA, 1, 'pending');
        $makeReview($roomB, 3, 'approved');

        $this->getJson('/api/customer/reviews?branch_id='.$branchA->id)
            ->assertOk()
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('summary.total_reviews', 3)
            ->assertJsonPath('summary.distribution.5', 2)
            ->assertJsonPath('summary.distribution.4', 1)
            ->assertJsonPath('summary.distribution.3', 0)
            ->assertJsonPath('summary.distribution.2', 0)
            ->assertJsonPath('summary.distribution.1', 0);

        $ids = collect($this->getJson('/api/customer/reviews?branch_id='.$branchA->id)->json('data'))
            ->pluck('room.room_number')
            ->unique()
            ->all();

        $this->assertSame(['A-101'], $ids);
    }

    public function test_public_reviews_filtered_by_room_strip_private_fields(): void
    {
        [$resort, $roomA] = $this->resortWithRoom();

        $type = RoomType::where('resort_id', $resort->id)->first();

        $roomB = Room::create([
            'resort_id' => $resort->id,
            'room_type_id' => $type->id,
            'room_number' => 'KH-004',
            'price_per_night' => 200,
            'status' => 'available',
        ]);

        $user = $this->customer();

        $onA = Review::create([
            'user_id' => $user->id,
            'booking_id' => null,
            'room_id' => $roomA->id,
            'resort_id' => $resort->id,
            'rating' => 5,
            'comment' => 'Room A',
            'status' => 'approved',
        ]);

        Review::create([
            'user_id' => $user->id,
            'booking_id' => null,
            'room_id' => $roomB->id,
            'resort_id' => $resort->id,
            'rating' => 4,
            'comment' => 'Room B',
            'status' => 'approved',
        ]);

        $this->getJson('/api/customer/reviews?room_id='.$roomA->id)
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $onA->id)
            ->assertJsonMissingPath('data.0.user.id')
            ->assertJsonMissingPath('data.0.user.email')
            ->assertJsonMissingPath('data.0.status')
            ->assertJsonMissingPath('data.0.booking')
            ->assertJsonMissingPath('data.0.room.id')
            ->assertJsonMissingPath('data.0.resort.id')
            ->assertJsonMissingPath('data.0.branch.id');
    }

    public function test_booking_review_eligibility_includes_branch_and_room_type_per_room(): void
    {
        [$resort, $room] = $this->resortWithRoom();

        $branch = Branch::create([
            'resort_id' => $resort->id,
            'name' => 'Eligibility Branch',
            'address' => '1 Branch Rd',
            'status' => 'active',
        ]);

        $room->update(['branch_id' => $branch->id]);

        $user = $this->customer('eligibility@example.com');
        $booking = $this->completedBooking($user, $resort, $room);

        $eligibility = app(ReviewService::class)->bookingReviewEligibility($booking, $user);

        $this->assertTrue($eligibility['can_review']);
        $this->assertCount(1, $eligibility['rooms']);
        $this->assertSame((int) $branch->id, $eligibility['rooms'][0]['branch_id']);
        $this->assertSame((int) $room->room_type_id, $eligibility['rooms'][0]['room_type_id']);
    }

    public function test_staff_approval_submitted_room_review_hidden_until_moderated(): void
    {
        GeneralSetting::current()->update(['room_review_moderation' => 'staff_approval']);

        [$resort, $room] = $this->resortWithRoom();
        $user = $this->customer('pending-room@example.com');
        $this->completedBooking($user, $resort, $room);

        Sanctum::actingAs($user);

        $this->postJson('/api/customer/reviews', [
            'room_id' => $room->id,
            'rating' => 5,
            'comment' => 'Awaiting staff',
        ])->assertCreated()
            ->assertJsonPath('data.status', 'pending');

        $this->getJson('/api/customer/reviews?room_id='.$room->id)
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    public function test_auto_publish_room_review_appears_on_public_list_immediately(): void
    {
        GeneralSetting::current()->update(['room_review_moderation' => 'auto_publish']);

        [$resort, $room] = $this->resortWithRoom();
        $user = $this->customer('auto-room@example.com');
        $this->completedBooking($user, $resort, $room);

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/customer/reviews', [
            'room_id' => $room->id,
            'rating' => 5,
            'title' => '<b>Great</b>',
            'comment' => '<b>Lovely</b> stay',
        ])->assertCreated();

        $reviewId = $response->json('data.id');

        $this->assertDatabaseHas('reviews', [
            'id' => $reviewId,
            'status' => 'approved',
            'title' => 'Great',
            'comment' => 'Lovely stay',
        ]);

        $this->getJson('/api/customer/reviews?room_id='.$room->id)
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $reviewId);
    }

    public function test_staff_can_reject_auto_published_room_review(): void
    {
        GeneralSetting::current()->update(['room_review_moderation' => 'auto_publish']);

        [$resort, $room] = $this->resortWithRoom();
        $user = $this->customer('reject-room@example.com');
        $this->completedBooking($user, $resort, $room);

        Sanctum::actingAs($user);
        $reviewId = $this->postJson('/api/customer/reviews', [
            'room_id' => $room->id,
            'rating' => 4,
            'comment' => 'Was live',
        ])->assertCreated()->json('data.id');

        $admin = User::create([
            'name' => 'Admin',
            'email' => 'admin-room-'.uniqid().'@example.com',
            'password' => bcrypt('secret'),
        ]);
        $adminRole = Role::firstOrCreate(['name' => 'admin'], ['display_name' => 'Admin']);
        $admin->roles()->attach($adminRole->id);

        Sanctum::actingAs($admin);
        $this->putJson('/api/admin/reviews/'.$reviewId, ['status' => 'rejected'])
            ->assertOk()
            ->assertJsonPath('data.status', 'rejected');

        $this->app['auth']->forgetGuards();

        $this->getJson('/api/customer/reviews?room_id='.$room->id)
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    public function test_multi_stay_same_room_allows_one_review_per_stay(): void
    {
        [$resort, $room] = $this->resortWithRoom();
        $user = $this->customer('multi-stay@example.com');

        $bookingA = $this->completedBooking(
            $user,
            $resort,
            $room,
            now()->subDays(14),
            now()->subDays(11),
        );
        $bookingB = $this->completedBooking(
            $user,
            $resort,
            $room,
            now()->subDays(5),
            now()->subDays(2),
        );

        Sanctum::actingAs($user);

        $this->postJson('/api/customer/reviews', [
            'room_id' => $room->id,
            'rating' => 5,
            'comment' => 'Newer stay',
        ])->assertCreated()
            ->assertJsonPath('data.booking.id', $bookingB->id);

        $this->postJson('/api/customer/reviews', [
            'room_id' => $room->id,
            'booking_id' => $bookingA->id,
            'rating' => 4,
            'comment' => 'Older stay',
        ])->assertCreated()
            ->assertJsonPath('data.booking.id', $bookingA->id);

        $this->assertSame(2, Review::query()->where('user_id', $user->id)->where('room_id', $room->id)->count());

        $this->postJson('/api/customer/reviews', [
            'room_id' => $room->id,
            'rating' => 3,
            'comment' => 'No stay left',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['room_id']);
    }

    public function test_pending_room_review_can_be_rewritten_and_strips_xss_until_moderated(): void
    {
        GeneralSetting::current()->update(['room_review_moderation' => 'staff_approval']);

        [$resort, $room] = $this->resortWithRoom();
        $user = $this->customer('rewrite-pending@example.com');
        $this->completedBooking($user, $resort, $room);

        Sanctum::actingAs($user);

        $reviewId = $this->postJson('/api/customer/reviews', [
            'room_id' => $room->id,
            'rating' => 3,
            'title' => 'Draft',
            'comment' => 'First draft',
        ])->assertCreated()->json('data.id');

        $this->patchJson('/api/customer/reviews/'.$reviewId, [
            'rating' => 4,
            'title' => '<b>Revised</b>',
            'comment' => '<b>Nice</b> room<script></script>',
        ])->assertOk()
            ->assertJsonPath('data.rating', 4)
            ->assertJsonPath('data.title', 'Revised')
            ->assertJsonPath('data.comment', 'Nice room');

        $this->assertStringNotContainsString('<script', (string) Review::query()->findOrFail($reviewId)->comment);

        $this->patchJson('/api/customer/reviews/'.$reviewId, [
            'comment' => 'Second rewrite while pending',
        ])->assertOk()
            ->assertJsonPath('data.comment', 'Second rewrite while pending');

        $review = Review::query()->findOrFail($reviewId);
        $review->update(['status' => 'rejected']);

        $this->patchJson('/api/customer/reviews/'.$reviewId, [
            'comment' => 'Should fail',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['status']);

        $review->update(['status' => 'approved']);

        $this->patchJson('/api/customer/reviews/'.$reviewId, [
            'comment' => 'Should fail again',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['status']);
    }

    public function test_approved_stay_review_cannot_be_edited_or_deleted(): void
    {
        [$resort, $room] = $this->resortWithRoom();
        $user = $this->customer('approved-lock@example.com');
        $booking = $this->completedBooking($user, $resort, $room);

        $review = Review::create([
            'user_id' => $user->id,
            'booking_id' => $booking->id,
            'room_id' => $room->id,
            'resort_id' => $resort->id,
            'rating' => 5,
            'comment' => 'Published',
            'status' => 'approved',
        ]);

        Sanctum::actingAs($user);

        $this->patchJson('/api/customer/reviews/'.$review->id, [
            'comment' => 'Try to edit',
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['status']);

        $this->deleteJson('/api/customer/reviews/'.$review->id)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);
    }
}
