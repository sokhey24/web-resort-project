<?php

namespace Tests\Unit;

use App\Support\OperationalLogger;
use PHPUnit\Framework\TestCase;

class OperationalLoggerTest extends TestCase
{
    public function test_categorizes_validation_fields(): void
    {
        $this->assertSame(
            'stay_dates',
            OperationalLogger::categorizeBookingValidationErrors(['check_out' => ['invalid']])
        );
        $this->assertSame(
            'resort_scope',
            OperationalLogger::categorizeBookingValidationErrors(['resort_id' => ['invalid']])
        );
        $this->assertSame(
            'room_inventory',
            OperationalLogger::categorizeBookingValidationErrors(['room_ids' => ['unavailable']])
        );
        $this->assertSame(
            'guest_capacity',
            OperationalLogger::categorizeBookingValidationErrors(['adults' => ['required']])
        );
    }
}