<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Hash;

class EmailVerificationOtp extends Model
{
    protected $fillable = [
        'email',
        'otp',
        'attempts',
        'is_used',
        'expires_at',
    ];

    protected $casts = [
        'expires_at' => 'datetime',
        'is_used' => 'boolean',
        'attempts' => 'integer',
    ];

    public function isExpired(): bool
    {
        return $this->expires_at->isPast();
    }

    public function isValid(string $otp): bool
    {
        if ($this->is_used || $this->isExpired()) {
            return false;
        }

        return Hash::check($otp, $this->otp);
    }

    public function isLocked(): bool
    {
        return $this->attempts >= 5;
    }

    public function user()
    {
        return $this->belongsTo(User::class, 'email', 'email');
    }
}