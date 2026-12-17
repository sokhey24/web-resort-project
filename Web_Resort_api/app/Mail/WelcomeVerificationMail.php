<?php

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class WelcomeVerificationMail extends Mailable implements ShouldQueue
{
    use Queueable, SerializesModels;

    public function __construct(
        public readonly string $userName,
        public readonly string $otp,
        public readonly string $resortName,
        public readonly ?string $logoUrl = null,
        public readonly int $expiresInMinutes = 10,
        public readonly ?string $resortAddress = null,
        public readonly ?string $resortEmail = null,
        public readonly ?string $resortPhone = null,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: "Welcome to {$this->resortName} — Verify your email",
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.welcome-verification-otp',
        );
    }
}