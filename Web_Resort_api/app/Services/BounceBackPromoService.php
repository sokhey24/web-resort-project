<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\Coupon;
use App\Models\EmailCampaignSetting;

/**
 * Decides whether a confirmation email should carry a return-guest voucher and
 * builds the view payload for it.
 */
class BounceBackPromoService
{
    public function __construct(protected CouponService $coupons) {}

    /**
     * @return array<string, mixed>|null  null => render a clean invoice with no promo banner
     */
    public function resolveForBooking(Booking $booking): ?array
    {
        $settings = EmailCampaignSetting::current();

        if (! $settings->promo_invoice_enabled) {
            return null;
        }

        if (! $this->passesTrigger($settings, $booking)) {
            return null;
        }

        $isFestival = false;
        $coupon = null;

        if ($settings->festival_mode_enabled) {
            $festivalCoupon = $settings->festivalCoupon;
            if ($festivalCoupon && $festivalCoupon->isCurrentlyRedeemable()) {
                $coupon = $festivalCoupon;
                $isFestival = true;
            }
        }

        if (! $coupon) {
            $standard = $settings->promoCoupon;
            if ($standard && $standard->isCurrentlyRedeemable()) {
                $coupon = $standard;
            }
        }

        if (! $coupon) {
            return null;
        }

        return $this->buildPayload($coupon, $isFestival, $isFestival ? $settings->festival_campaign_name : null);
    }

    protected function passesTrigger(EmailCampaignSetting $settings, Booking $booking): bool
    {
        // `all_bookings` and `all_orders` both include every booking confirmation.
        if ($settings->promo_invoice_trigger !== 'first_booking_only') {
            return true;
        }

        if (! $booking->user_id) {
            return false;
        }

        // Cancelled reservations do not make someone a returning guest.
        $count = Booking::query()
            ->where('user_id', $booking->user_id)
            ->where('status', '!=', 'cancelled')
            ->count();

        return $count === 1;
    }

    /**
     * @return array<string, mixed>
     */
    protected function buildPayload(Coupon $coupon, bool $isFestival, ?string $campaignName): array
    {
        $timezone = (string) config('night_audit.timezone', 'Asia/Phnom_Penh');
        $code = strtoupper((string) $coupon->code);
        $siteUrl = rtrim((string) config('app.public_site_url'), '/');

        $campaignName = $isFestival ? (trim((string) $campaignName) ?: 'Festival Special') : null;

        return [
            'code' => $code,
            'type' => $coupon->type,
            'value' => (float) $coupon->value,
            'discount_label' => $this->coupons->describe($coupon),
            'expires_at' => $coupon->expires_at?->copy()->timezone($timezone)->format('F j, Y'),
            'cta_url' => $siteUrl.'/booking?promo='.rawurlencode($code),
            'is_festival' => $isFestival,
            'campaign_name' => $campaignName,
        ];
    }
}
