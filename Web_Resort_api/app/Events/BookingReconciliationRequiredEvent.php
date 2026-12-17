<?php

namespace App\Events;

use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/**
 * Money was captured that cannot be applied to its booking automatically
 * (late payment on a cancelled/expired booking, amount mismatch, ...).
 * Finance/admins must audit it; the payment is never silently discarded.
 */
class BookingReconciliationRequiredEvent
{
    use Dispatchable, SerializesModels;

    public function __construct(
        public readonly int $bookingId,
        public readonly ?int $paymentId,
        public readonly string $reason,
    ) {}
}
