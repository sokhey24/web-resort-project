<?php

namespace App\Models;

use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Booking extends Model
{
    use SoftDeletes;

    public const STATUSES = ['pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'completed'];

    /** @deprecated Use scopeAvailabilityBlocking() for inventory overlap checks. */
    public const BLOCKING_STATUSES = ['pending', 'confirmed', 'checked_in'];

    public const TRANSITIONS = [
        'pending'     => ['confirmed', 'checked_in', 'cancelled'],
        'confirmed'   => ['checked_in', 'cancelled'],
        'checked_in'  => ['checked_out', 'cancelled'],
        'checked_out' => ['completed', 'cancelled'],
        'cancelled'   => [],
        'completed'   => [],
    ];

    protected $fillable = [
        'user_id', 'guest_id', 'resort_id', 'branch_id', 'coupon_id', 'booking_code', 'source',
        'check_in', 'check_out', 'adults', 'children', 'nights',
        'subtotal', 'discount', 'room_discount_total', 'tax_amount', 'service_charge_amount',
        'total_amount', 'deposit_amount', 'balance_due',
        'status', 'special_requests', 'internal_notes',
        'confirmed_at', 'hold_expires_at', 'checked_in_at', 'checked_out_at', 'completed_at',
        'cancelled_at', 'cancelled_by', 'cancellation_reason', 'created_by',
        'needs_reconciliation', 'reconciliation_reason',
    ];

    protected $casts = [
        'needs_reconciliation' => 'boolean',
        'check_in' => 'datetime',
        'check_out' => 'datetime',
        'confirmed_at' => 'datetime',
        'hold_expires_at' => 'datetime',
        'checked_in_at' => 'datetime',
        'checked_out_at' => 'datetime',
        'completed_at' => 'datetime',
        'cancelled_at' => 'datetime',
        'subtotal' => 'decimal:2',
        'discount' => 'decimal:2',
        'room_discount_total' => 'decimal:2',
        'tax_amount' => 'decimal:2',
        'service_charge_amount' => 'decimal:2',
        'total_amount' => 'decimal:2',
        'deposit_amount' => 'decimal:2',
        'balance_due' => 'decimal:2',
    ];

    protected $appends = ['payment_status', 'has_verified_payment', 'checkout_hold_active', 'checkout_hold_expired'];

    /**
     * True only when at least one settled payment row exists (status = paid, money received).
     * A zero balance alone never proves settlement.
     */
    public function getHasVerifiedPaymentAttribute(): bool
    {
        if ($this->relationLoaded('payments')) {
            return $this->payments->contains(
                fn ($p) => $p->status === 'paid' && (float) $p->paid_amount > 0.009
            );
        }

        if (! $this->exists) {
            return false;
        }

        return $this->payments()
            ->where('status', 'paid')
            ->where('paid_amount', '>', 0.009)
            ->exists();
    }

    /**
     * Bookings that block room availability for overlapping stay dates.
     */
    public function scopeAvailabilityBlocking(Builder $query): Builder
    {
        return $query->where(function (Builder $q) {
            // Confirmed and checked-in stays always block inventory.
            $q->whereIn('status', ['confirmed', 'checked_in'])
                ->orWhere(function (Builder $pending) {
                    $pending->where('status', 'pending')
                        ->where(function (Builder $sub) {
                            // Online checkout: block while temporary hold is active.
                            $sub->where(function (Builder $hold) {
                                $hold->whereNotNull('hold_expires_at')
                                    ->where('hold_expires_at', '>', now());
                            })
                                // Staff / PMS pendings without hold block until confirmed or cancelled.
                                ->orWhereNull('hold_expires_at');
                        });
                });
        });
    }

    /**
     * UTC instants for day-level stay overlap against resort calendar dates.
     * Stays are stored as UTC but represent resort check-in / check-out days.
     *
     * @return array{0: Carbon, 1: Carbon} [requestedCheckOutDayStartUtc, requestedCheckInNextDayStartUtc]
     */
    public static function resortStayOverlapBoundsUtc(Carbon|string $checkIn, Carbon|string $checkOut): array
    {
        $tz = (string) config('resort.timezone', 'Asia/Phnom_Penh');

        $inDate = $checkIn instanceof Carbon
            ? $checkIn->copy()->timezone($tz)->toDateString()
            : Carbon::parse((string) $checkIn, $tz)->toDateString();
        $outDate = $checkOut instanceof Carbon
            ? $checkOut->copy()->timezone($tz)->toDateString()
            : Carbon::parse((string) $checkOut, $tz)->toDateString();

        $requestedCheckOutDayStartUtc = Carbon::parse($outDate, $tz)->startOfDay()->setTimezone('UTC');
        $requestedCheckInNextDayStartUtc = Carbon::parse($inDate, $tz)->startOfDay()->addDay()->setTimezone('UTC');

        return [$requestedCheckOutDayStartUtc, $requestedCheckInNextDayStartUtc];
    }

    /**
     * Bookings whose stay overlaps [checkIn, checkOut) at date granularity:
     * existing_in < requested_out AND existing_out > requested_in.
     */
    public function scopeOverlappingStay(Builder $query, $checkIn, $checkOut): Builder
    {
        [$requestedCheckOutDayStartUtc, $requestedCheckInNextDayStartUtc] = static::resortStayOverlapBoundsUtc($checkIn, $checkOut);

        return $query
            ->whereNotNull('check_in')
            ->whereNotNull('check_out')
            // Compare raw UTC timestamps (sargable); bounds are resort calendar days converted to UTC.
            ->where('check_in', '<', $requestedCheckOutDayStartUtc)
            ->where('check_out', '>=', $requestedCheckInNextDayStartUtc);
    }

    /** Bookings that include at least one of the given rooms. */
    public function scopeForRooms(Builder $query, array $roomIds): Builder
    {
        return $query->whereHas('rooms', fn ($q) => $q->whereIn('rooms.id', $roomIds));
    }

    public function hasActiveCheckoutHold(): bool
    {
        if ($this->status !== 'pending') {
            return false;
        }
        if ($this->hold_expires_at === null) {
            return false;
        }

        return $this->hold_expires_at->isFuture();
    }

    public function getCheckoutHoldActiveAttribute(): bool
    {
        return $this->hasActiveCheckoutHold();
    }

    public function getCheckoutHoldExpiredAttribute(): bool
    {
        return $this->status === 'pending'
            && $this->hold_expires_at !== null
            && $this->hold_expires_at->isPast();
    }

    public function getPaymentStatusAttribute(): string
    {
        $balance = (float) ($this->attributes['balance_due'] ?? 0);
        $total = (float) ($this->attributes['total_amount'] ?? 0);
        $paid = (float) ($this->attributes['deposit_amount'] ?? 0);

        // Legacy rows: balance_due defaulted to 0 while total_amount > 0 — never report paid without settlement.
        if ($balance <= 0.009 && $total > 0.009 && $paid <= 0.009) {
            return 'unpaid';
        }

        if ($balance <= 0.009) {
            return 'paid';
        }
        if ($paid > 0.009) {
            return 'partially_paid';
        }

        return 'unpaid';
    }

    /**
     * Outstanding guest balance; coalesce with total when a pending booking was saved with zero balance.
     */
    public function getBalanceDueAttribute($value): float
    {
        $balance = (float) ($value ?? 0);
        $total = (float) ($this->attributes['total_amount'] ?? 0);
        $deposit = (float) ($this->attributes['deposit_amount'] ?? 0);

        if ($this->status === 'pending' && $balance <= 0.009 && $total > 0.009 && $deposit <= 0.009) {
            return $total;
        }

        return $balance;
    }

    public function user()       { 
        return $this->belongsTo(User::class); 
    }
    public function guest()      {
        return $this->belongsTo(Guest::class);
    }
    public function resort()     { 
        return $this->belongsTo(Resort::class); 
    }
    public function branch()     { 
        return $this->belongsTo(Branch::class); 
    }
    public function coupon()     {
         return $this->belongsTo(Coupon::class);
         }
    public function rooms()      { 
        return $this->belongsToMany(Room::class, 'booking_rooms')
        ->withPivot('price_per_night', 'nights', 'discount_percent', 'discount_amount', 'subtotal', 'net_subtotal');
    }
    public function payment()    { 
        return $this->hasOne(Payment::class)->latestOfMany();
     }
    public function payments()   { 
        return $this->hasMany(Payment::class);
     }
    public function invoice()    {
         return $this->hasOne(Invoice::class); 
        }
    public function statusLogs() { 
        return $this->hasMany(BookingStatusLog::class); 
    }
    public function foodOrders() {
         return $this->hasMany(FoodOrder::class); 
        }
    public function guestFolio() {
        return $this->hasOne(GuestFolio::class);
    }

    public function dateChanges()
    {
        return $this->hasMany(BookingDateChange::class)->latest();
    }
}
