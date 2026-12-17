<?php

namespace Tests\Feature;

use App\Jobs\SendBookingConfirmationEmailJob;
use App\Mail\BookingConfirmationMail;
use App\Models\Booking;
use App\Models\Coupon;
use App\Models\EmailCampaignSetting;
use App\Models\Resort;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\User;
use App\Services\BookingService;
use App\Services\BounceBackPromoService;
use App\Services\DomainTaskGate;
use Illuminate\Support\Facades\Mail;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BounceBackPromoEmailTest extends TestCase
{
    protected function makeBooking(User $user, string $checkIn = '2028-03-10', string $checkOut = '2028-03-12'): Booking
    {
        $resort = Resort::first() ?? Resort::create(['name' => 'Promo Resort', 'slug' => 'promo-resort', 'address' => 'a', 'city' => 'c']);
        $type = RoomType::first() ?? RoomType::create([
            'resort_id' => $resort->id,
            'name' => 'Std',
            'base_price' => 120,
            'max_occupancy' => 2,
        ]);
        $room = Room::first() ?? Room::create([
            'resort_id' => $resort->id,
            'room_type_id' => $type->id,
            'room_number' => 'P-1',
            'price_per_night' => 120,
            'status' => 'available',
        ]);

        return app(BookingService::class)->createBooking([
            'resort_id' => $resort->id,
            'user_id' => $user->id,
            'room_ids' => [$room->id],
            'check_in' => $checkIn,
            'check_out' => $checkOut,
            'adults' => 2,
        ], $user);
    }

    protected function guest(string $email = 'promo-guest@example.com'): User
    {
        return User::create(['name' => 'Promo Guest', 'email' => $email, 'password' => bcrypt('password')]);
    }

    protected function coupon(string $code, array $overrides = []): Coupon
    {
        return Coupon::create(array_merge([
            'code' => $code,
            'type' => 'percent',
            'value' => 15,
            'status' => 'active',
        ], $overrides));
    }

    protected function configure(array $attrs): void
    {
        EmailCampaignSetting::current()->update($attrs);
    }

    protected function sendFor(Booking $booking): void
    {
        (new SendBookingConfirmationEmailJob($booking->id))
            ->handle(app(DomainTaskGate::class), app(BounceBackPromoService::class));
    }

    public function test_switch_off_sends_clean_invoice(): void
    {
        Mail::fake();
        $coupon = $this->coupon('COMEBACK15');
        $this->configure(['promo_invoice_enabled' => false, 'promo_invoice_coupon_id' => $coupon->id]);

        $booking = $this->makeBooking($this->guest());
        $this->sendFor($booking);

        Mail::assertSent(BookingConfirmationMail::class, function (BookingConfirmationMail $mail) {
            $html = $mail->render();

            return $mail->promoData === null
                && ! str_contains($html, 'COMEBACK15')
                && ! str_contains($html, 'Book Again');
        });
    }

    public function test_standard_promo_is_rendered_with_book_again_link(): void
    {
        Mail::fake();
        config(['app.public_site_url' => 'https://solarawellnessresort.com']);
        $coupon = $this->coupon('COMEBACK15', ['expires_at' => now()->addMonth()]);
        $this->configure([
            'promo_invoice_enabled' => true,
            'promo_invoice_trigger' => 'first_booking_only',
            'promo_invoice_coupon_id' => $coupon->id,
        ]);

        $booking = $this->makeBooking($this->guest());
        $this->sendFor($booking);

        Mail::assertSent(BookingConfirmationMail::class, function (BookingConfirmationMail $mail) {
            $html = $mail->render();

            return $mail->promoData['code'] === 'COMEBACK15'
                && str_contains($html, 'Thank you for choosing Solara Resort!')
                && str_contains($html, 'Enjoy 15% off.')
                && str_contains($html, 'https://solarawellnessresort.com/booking?promo=COMEBACK15');
        });
    }

    public function test_festival_mode_overrides_standard_coupon(): void
    {
        Mail::fake();
        $standard = $this->coupon('COMEBACK15');
        $festival = $this->coupon('WATERFESTIVAL', ['value' => 25]);
        $this->configure([
            'promo_invoice_enabled' => true,
            'promo_invoice_coupon_id' => $standard->id,
            'festival_mode_enabled' => true,
            'festival_campaign_name' => 'Water Festival 2026',
            'festival_coupon_id' => $festival->id,
        ]);

        $booking = $this->makeBooking($this->guest());
        $this->sendFor($booking);

        Mail::assertSent(BookingConfirmationMail::class, function (BookingConfirmationMail $mail) {
            $html = $mail->render();

            return $mail->promoData['code'] === 'WATERFESTIVAL'
                && $mail->promoData['is_festival'] === true
                && str_contains($html, 'Water Festival 2026')
                && ! str_contains($html, 'COMEBACK15');
        });
    }

    public function test_inactive_festival_coupon_falls_back_to_standard(): void
    {
        $standard = $this->coupon('COMEBACK15');
        $festival = $this->coupon('WATERFESTIVAL', ['status' => 'inactive']);
        $this->configure([
            'promo_invoice_enabled' => true,
            'promo_invoice_coupon_id' => $standard->id,
            'festival_mode_enabled' => true,
            'festival_coupon_id' => $festival->id,
        ]);

        $booking = $this->makeBooking($this->guest());
        $promo = app(BounceBackPromoService::class)->resolveForBooking($booking);

        $this->assertSame('COMEBACK15', $promo['code']);
        $this->assertFalse($promo['is_festival']);
    }

    public function test_first_booking_only_skips_returning_guests(): void
    {
        $coupon = $this->coupon('COMEBACK15');
        $this->configure([
            'promo_invoice_enabled' => true,
            'promo_invoice_trigger' => 'first_booking_only',
            'promo_invoice_coupon_id' => $coupon->id,
        ]);

        $user = $this->guest();
        $first = $this->makeBooking($user, '2028-03-10', '2028-03-12');
        $second = $this->makeBooking($user, '2028-05-10', '2028-05-12');

        $service = app(BounceBackPromoService::class);
        $this->assertNull($service->resolveForBooking($second));

        $this->configure(['promo_invoice_trigger' => 'all_bookings']);
        $this->assertSame('COMEBACK15', $service->resolveForBooking($second)['code']);
        $this->assertNotNull($first);
    }

    public function test_admin_can_update_email_campaign_settings(): void
    {
        $coupon = $this->coupon('COMEBACK15');
        $admin = $this->guest('campaign-admin@example.com');
        $admin->roles()->attach(Role::create(['name' => 'admin', 'display_name' => 'Admin'])->id);
        Sanctum::actingAs($admin);

        $this->putJson('/api/admin/settings/email-campaigns', [
            'promo_invoice_enabled' => true,
            'promo_invoice_trigger' => 'all_bookings',
            'promo_invoice_coupon_id' => $coupon->id,
            'festival_mode_enabled' => false,
            'festival_campaign_name' => null,
            'festival_coupon_id' => null,
        ])->assertOk()->assertJsonPath('data.promo_invoice_coupon_id', $coupon->id);

        $this->assertTrue(EmailCampaignSetting::current()->promo_invoice_enabled);

        $this->putJson('/api/admin/settings/email-campaigns', [
            'promo_invoice_enabled' => true,
            'promo_invoice_trigger' => 'all_bookings',
            'promo_invoice_coupon_id' => null,
            'festival_mode_enabled' => false,
        ])->assertUnprocessable();

        $this->getJson('/api/admin/settings/email-campaigns')
            ->assertOk()
            ->assertJsonPath('data.promo_invoice_trigger', 'all_bookings');
    }
}
