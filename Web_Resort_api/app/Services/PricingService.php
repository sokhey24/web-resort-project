<?php

namespace App\Services;

use App\Models\GeneralSetting;
use App\Models\Room;
use App\Models\RoomType;
use Illuminate\Support\Collection;

/**
 * Single source of truth for booking money.
 *
 * Every figure the guest or dashboard ever sees is produced here. All arithmetic
 * runs in integer cents so float representation never decides a price.
 */
class PricingService
{
    /** Shared validation rules so every write path bounds the percentage identically. */
    public const DISCOUNT_RULES = ['numeric', 'min:0', 'max:100'];

    /**
     * Nightly rate for quotes and display: explicit room price, else room type base_price.
     */
    public function resolvePricePerNight(Room $room): float
    {
        $own = $room->price_per_night;

        if ($own !== null && $own !== '' && (float) $own > 0) {
            return (float) $own;
        }

        $room->loadMissing('roomType');

        return (float) ($room->roomType->base_price ?? 0);
    }

    /**
     * Resolve the percentage that applies to a physical room.
     *
     * A room-level value wins; NULL means inherit the room type campaign.
     */
    public function resolveDiscountPercent(Room $room): float
    {
        $own = $room->discount_percent;

        if ($own !== null && $own !== '') {
            return $this->clampPercent((float) $own);
        }

        $room->loadMissing('roomType');

        return $this->clampPercent((float) ($room->roomType->discount_percent ?? 0));
    }

    public function resolveRoomTypeDiscountPercent(RoomType $type): float
    {
        return $this->clampPercent((float) ($type->discount_percent ?? 0));
    }

    /**
     * Price a stay from an agreed rate and percentage, in the shape the
     * booking_rooms pivot stores. Used both for fresh quotes and for re-spreading
     * an existing booking over a new night count without re-reading live rates.
     */
    public function snapshotLine(mixed $pricePerNight, mixed $discountPercent, int $nights): array
    {
        $nights = max(1, $nights);
        $percent = $this->clampPercent((float) $discountPercent);

        $priceCents = $this->toCents($pricePerNight);
        $grossCents = $priceCents * $nights;
        $discountCents = $this->percentOf($grossCents, $percent);

        return [
            'price_per_night' => $this->toMoney($priceCents),
            'nights' => $nights,
            'discount_percent' => $percent,
            'discount_amount' => $this->toMoney($discountCents),
            'subtotal' => $this->toMoney($grossCents),
            'net_subtotal' => $this->toMoney($grossCents - $discountCents),
        ];
    }

    /**
     * Price one room for a stay at current catalogue rates, with display extras.
     */
    public function roomLine(Room $room, int $nights): array
    {
        $percent = $this->resolveDiscountPercent($room);
        $pricePerNight = $this->resolvePricePerNight($room);
        $line = $this->snapshotLine($pricePerNight, $percent, $nights);
        $priceCents = $this->toCents($pricePerNight);

        return $line + [
            'room_id' => (int) $room->id,
            'room_number' => $room->room_number,
            'room_type_id' => (int) $room->room_type_id,
            'room_type' => $room->roomType?->name,
            'gross_subtotal' => $line['subtotal'],
            'effective_price_per_night' => $pricePerNight,
            'discounted_price_per_night' => $this->toMoney($priceCents - $this->percentOf($priceCents, $percent)),
        ];
    }

    /**
     * Price a whole stay: per-room lines plus the authoritative booking totals.
     *
     * Each room's discount is calculated independently, then summed. The coupon
     * (when any) applies to the already-discounted subtotal, never to gross, so
     * a discount can never be taken twice.
     *
     * @param  Collection<int, Room>  $rooms
     */
    public function quoteStay(Collection $rooms, int $nights, array $options = []): array
    {
        $lines = $rooms->map(fn (Room $room) => $this->roomLine($room, $nights))->values()->all();

        $grossCents = 0;
        $roomDiscountCents = 0;
        foreach ($lines as $line) {
            $grossCents += $this->toCents($line['gross_subtotal']);
            $roomDiscountCents += $this->toCents($line['discount_amount']);
        }
        $netCents = $grossCents - $roomDiscountCents;

        $coupon = $options['coupon'] ?? null;
        $couponDiscountCents = 0;
        if ($coupon) {
            $couponDiscountCents = app(CouponService::class)->discountCentsFor($coupon, $netCents);
        }

        $baseCents = max(0, $netCents - $couponDiscountCents);

        $charges = $this->computeItemizedStayCharges(
            $rooms,
            $lines,
            $netCents,
            $couponDiscountCents,
            $options
        );
        $taxCents = $charges['tax_cents'];
        $serviceCents = $charges['service_cents'];
        $lines = $charges['lines'];

        $discountCents = $roomDiscountCents + $couponDiscountCents;
        $totalCents = $baseCents + $taxCents + $serviceCents;
        $effectiveTaxRate = $baseCents > 0 ? round($taxCents / $baseCents, 6) : $this->taxRate();
        $effectiveServiceRate = $baseCents > 0 ? round($serviceCents / $baseCents, 6) : $this->serviceChargeRate();

        return [
            'rooms' => $lines,
            'nights' => max(1, $nights),
            'subtotal' => $this->toMoney($grossCents),
            'room_discount_total' => $this->toMoney($roomDiscountCents),
            'coupon_discount' => $this->toMoney($couponDiscountCents),
            'coupon_code' => $coupon?->code,
            'discount' => $this->toMoney($discountCents),
            'discounted_subtotal' => $this->toMoney($netCents),
            'tax' => $this->toMoney($taxCents),
            'service_charge' => $this->toMoney($serviceCents),
            'total' => $this->toMoney($totalCents),
            'total_cents' => $totalCents,
            'total_khr' => $this->centsToKhr($totalCents),
            'effective_tax_rate' => $effectiveTaxRate,
            'effective_service_charge_rate' => $effectiveServiceRate,
            'breakdown' => $this->breakdown([
                'subtotal' => $grossCents,
                'room_discount' => $roomDiscountCents,
                'coupon_discount' => $couponDiscountCents,
                'discounted_subtotal' => $netCents,
                'vat' => $taxCents,
                'service_charge' => $serviceCents,
                'total' => $totalCents,
            ]),
        ];
    }

    /**
     * Every figure as integer cents plus a display string, so clients render the
     * server's numbers and never re-derive VAT, service charge or totals.
     *
     * @param  array<string, int>  $cents
     * @return array<string, mixed>
     */
    public function breakdown(array $cents): array
    {
        $lines = [];
        foreach ($cents as $key => $value) {
            $lines[$key] = [
                'cents' => (int) $value,
                'amount' => $this->toMoney((int) $value),
                'formatted' => $this->formatCents((int) $value),
            ];
        }

        return $lines + [
            'currency' => 'USD',
            'vat_rate' => $this->taxRate(),
            'service_charge_rate' => $this->serviceChargeRate(),
            'global_tax_rate' => $this->taxRate(),
            'global_service_charge_rate' => $this->serviceChargeRate(),
        ];
    }

    public function resolveRoomTaxRate(Room $room): float
    {
        if ($room->tax_rate !== null && $room->tax_rate !== '') {
            return (float) $room->tax_rate;
        }

        return $this->taxRate();
    }

    public function resolveRoomServiceChargeRate(Room $room): float
    {
        if ($room->service_charge_rate !== null && $room->service_charge_rate !== '') {
            return (float) $room->service_charge_rate;
        }

        return $this->serviceChargeRate();
    }

    /**
     * @param  array<int, array<string, mixed>>  $lines
     * @return array{tax_cents: int, service_cents: int, lines: array<int, array<string, mixed>>}
     */
    protected function computeItemizedStayCharges(
        Collection $rooms,
        array $lines,
        int $netCents,
        int $couponDiscountCents,
        array $options,
    ): array {
        $baseCents = max(0, $netCents - $couponDiscountCents);

        if (array_key_exists('tax_amount', $options) && $options['tax_amount'] !== null) {
            $taxCents = $this->toCents($options['tax_amount']);
            $serviceCents = array_key_exists('service_charge_amount', $options) && $options['service_charge_amount'] !== null
                ? $this->toCents($options['service_charge_amount'])
                : $this->percentOf($baseCents, $this->serviceChargeRate() * 100);

            return ['tax_cents' => $taxCents, 'service_cents' => $serviceCents, 'lines' => $lines];
        }

        if ($baseCents <= 0 || $lines === []) {
            return ['tax_cents' => 0, 'service_cents' => 0, 'lines' => $lines];
        }

        $roomsById = $rooms->keyBy('id');
        $taxCents = 0;
        $serviceCents = 0;
        $enriched = [];

        foreach ($lines as $line) {
            $roomId = (int) ($line['room_id'] ?? 0);
            $room = $roomsById->get($roomId);
            $lineNetCents = $this->toCents($line['net_subtotal'] ?? 0);
            $share = $netCents > 0 ? $lineNetCents / $netCents : 0;
            $lineBaseCents = (int) round($baseCents * $share);

            $roomTaxRate = $room ? $this->resolveRoomTaxRate($room) : $this->taxRate();
            $roomServiceRate = $room ? $this->resolveRoomServiceChargeRate($room) : $this->serviceChargeRate();

            $lineTaxCents = $this->percentOf($lineBaseCents, $roomTaxRate * 100);
            $lineServiceCents = $this->percentOf($lineBaseCents, $roomServiceRate * 100);

            $taxCents += $lineTaxCents;
            $serviceCents += $lineServiceCents;

            $enriched[] = $line + [
                'tax_rate' => $roomTaxRate,
                'service_charge_rate' => $roomServiceRate,
                'tax' => $this->toMoney($lineTaxCents),
                'service_charge' => $this->toMoney($lineServiceCents),
            ];
        }

        return [
            'tax_cents' => $taxCents,
            'service_cents' => $serviceCents,
            'lines' => $enriched,
        ];
    }

    public function formatCents(int $cents): string
    {
        $sign = $cents < 0 ? '-' : '';
        $abs = abs($cents);

        return $sign.'$'.number_format(intdiv($abs, 100)).'.'.str_pad((string) ($abs % 100), 2, '0', STR_PAD_LEFT);
    }

    /** Whole-riel equivalent of a USD amount in cents (display only; USD is what is charged). */
    public function centsToKhr(int $cents): int
    {
        return (int) round(($cents * $this->khrRate()) / 100);
    }

    /**
     * F&B / dining totals from catalogue subtotal and optional discount — same cent
     * discipline as stay quotes so KHQR amounts match kitchen RMS figures.
     *
     * @return array{subtotal: float, discount_amount: float, discounted_subtotal: float, tax: float, service_charge: float, total: float, total_cents: int, total_khr: int}
     */
    public function diningTotals(float $subtotal, float $discountAmount = 0.0): array
    {
        $subtotalCents = $this->toCents($subtotal);
        $discountCents = min($subtotalCents, $this->toCents($discountAmount));
        $netCents = max(0, $subtotalCents - $discountCents);

        $taxRate = max(0, $this->taxRate());
        $serviceRate = max(0, $this->serviceChargeRate());
        $taxInclusive = $this->foodTaxInclusive();

        if ($taxInclusive) {
            $taxCents = 0;
            $serviceCents = 0;
            $totalCents = $netCents;
        } else {
            $taxCents = $taxRate > 0 ? $this->percentOf($netCents, $taxRate * 100) : 0;
            $serviceCents = $serviceRate > 0 ? $this->percentOf($netCents, $serviceRate * 100) : 0;
            $totalCents = $netCents + $taxCents + $serviceCents;
        }

        return [
            'subtotal' => $this->toMoney($subtotalCents),
            'discount_amount' => $this->toMoney($discountCents),
            'discounted_subtotal' => $this->toMoney($netCents),
            'tax' => $this->toMoney($taxCents),
            'service_charge' => $this->toMoney($serviceCents),
            'tax_rate' => $taxRate,
            'service_charge_rate' => $serviceRate,
            'tax_inclusive' => $taxInclusive,
            'total' => $this->toMoney($totalCents),
            'total_cents' => $totalCents,
            'total_khr' => $this->centsToKhr($totalCents),
        ];
    }

    public function foodTaxInclusive(): bool
    {
        try {
            return GeneralSetting::current()->foodTaxInclusive();
        } catch (\Throwable) {
            return false;
        }
    }

    public function khrRate(): int
    {
        try {
            return max(1, (int) GeneralSetting::current()->khr_rate);
        } catch (\Throwable) {
            return (int) config('pricing.khr_rate', 4100);
        }
    }

    /**
     * Totals for a set of already-snapshotted pivot rows, so updating a booking
     * never re-prices rooms that were quoted earlier.
     */
    public function totalsFromSnapshot(array $pivot, array $options = []): array
    {
        $grossCents = 0;
        $roomDiscountCents = 0;
        foreach ($pivot as $row) {
            $grossCents += $this->toCents($row['subtotal'] ?? 0);
            $roomDiscountCents += $this->toCents($row['discount_amount'] ?? 0);
        }
        $netCents = $grossCents - $roomDiscountCents;

        $coupon = $options['coupon'] ?? null;
        $couponDiscountCents = $coupon
            ? app(CouponService::class)->discountCentsFor($coupon, $netCents)
            : $this->toCents($options['coupon_discount'] ?? 0);

        $baseCents = max(0, $netCents - $couponDiscountCents);

        $roomIds = array_map('intval', array_keys($pivot));
        $rooms = $roomIds === [] ? collect() : Room::whereIn('id', $roomIds)->get();
        $lines = [];
        foreach ($pivot as $roomId => $row) {
            $lines[] = [
                'room_id' => (int) $roomId,
                'net_subtotal' => $row['net_subtotal'] ?? 0,
            ];
        }

        $charges = $this->computeItemizedStayCharges(
            $rooms,
            $lines,
            $netCents,
            $couponDiscountCents,
            $options
        );
        $taxCents = $charges['tax_cents'];
        $serviceCents = $charges['service_cents'];

        $totalCents = $baseCents + $taxCents + $serviceCents;

        return [
            'subtotal' => $this->toMoney($grossCents),
            'room_discount_total' => $this->toMoney($roomDiscountCents),
            'coupon_discount' => $this->toMoney($couponDiscountCents),
            'discount' => $this->toMoney($roomDiscountCents + $couponDiscountCents),
            'discounted_subtotal' => $this->toMoney($netCents),
            'tax' => $this->toMoney($taxCents),
            'service_charge' => $this->toMoney($serviceCents),
            'total' => $this->toMoney($totalCents),
            'total_cents' => $totalCents,
        ];
    }

    /** Price a sellable room type for catalogue display. */
    public function roomTypePricing(RoomType $type): array
    {
        $percent = $this->resolveRoomTypeDiscountPercent($type);
        $baseCents = $this->toCents($type->base_price);

        return [
            'discount_percent' => $percent,
            'original_price' => $this->toMoney($baseCents),
            'discounted_price' => $this->toMoney($baseCents - $this->percentOf($baseCents, $percent)),
        ];
    }

    /**
     * Authoritative nightly starting rate for a room type (after type-level discount).
     * Single source for concierge, catalogue cards, and guest-facing "from" prices.
     */
    public function resolveRoomTypePrice(RoomType $type): float
    {
        return $this->roomTypePricing($type)['discounted_price'];
    }

    public function taxRate(): float
    {
        try {
            return GeneralSetting::getTaxRate();
        } catch (\Throwable) {
            return (float) config('pricing.tax_rate', 0.10);
        }
    }

    public function serviceChargeRate(): float
    {
        try {
            return GeneralSetting::getServiceChargeRate();
        } catch (\Throwable) {
            return (float) config('pricing.service_charge_rate', 0.10);
        }
    }

    public function clampPercent(float $percent): float
    {
        $max = (float) config('pricing.max_discount_percent', 100);

        return round(max(0.0, min($max, $percent)), 2);
    }

    /** Percentage of an integer-cent amount, rounded half-up to the cent. */
    protected function percentOf(int $cents, float $percent): int
    {
        if ($cents <= 0 || $percent <= 0) {
            return 0;
        }

        // Basis points keep the arithmetic in integers: 0.07 * 100 is 7.000000000000001
        // as a float, which could tip an exact half-cent the wrong way.
        $basisPoints = (int) round($percent * 100);

        return intdiv(($cents * $basisPoints) + 5000, 10000);
    }

    protected function toCents(mixed $value): int
    {
        return (int) round(((float) $value) * 100);
    }

    protected function toMoney(int $cents): float
    {
        return round($cents / 100, 2);
    }
}
