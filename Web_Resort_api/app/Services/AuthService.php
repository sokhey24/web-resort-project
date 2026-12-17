<?php

namespace App\Services;

use App\Mail\WelcomeVerificationMail;
use App\Models\EmailVerificationOtp;
use App\Models\GeneralSetting;
use App\Models\Resort;
use App\Models\Role;
use App\Models\User;
use App\Support\MediaDisk;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\ValidationException;

class AuthService
{
    public const REGISTRATION_OTP_EXPIRY_MINUTES = 10;

    public const REGISTRATION_OTP_RESEND_SECONDS = 60;

    public function __construct(
        protected GuestProfileService $guestProfiles,
        protected LoyaltyService $loyalty,
    ) {}

    public function login(array $credentials): array
    {
        if (!Auth::attempt($credentials)) {
            throw ValidationException::withMessages([
                'email' => ['The provided credentials are incorrect.'],
            ]);
        }

        $user  = Auth::user();
        if ($user->isGuestAccount()) {
            $this->guestProfiles->syncFromUser($user);
        }
        $token = $user->issueAccessToken('auth_token')->plainTextToken;

        return [
            'user'         => $this->formatUser($user),
            'access_token' => $token,
            'token_type'   => 'Bearer',
        ];
    }

    public function register(array $data): array
    {
        $profileImage = null;
        if (isset($data['profile_image'])) {
            $profileImage = $data['profile_image']->store('profile_images', MediaDisk::DISK);
        }

        $user = User::create([
            'name'              => $data['name'],
            'email'             => $data['email'],
            'phone'             => $data['phone'] ?? null,
            'password'          => Hash::make($data['password']),
            'gender'            => $data['gender']        ?? null,
            'date_of_birth'     => $data['date_of_birth'] ?? null,
            'address'           => $data['address']       ?? null,
            'profile_image'     => $profileImage,
            'email_verified_at' => null,
        ]);

        $customerRole = Role::where('name', 'customer')->first();
        if ($customerRole) {
            $user->roles()->syncWithoutDetaching([$customerRole->id]);
        }
        $user->load('roles');
        $this->guestProfiles->syncFromUser($user);
        $this->loyalty->ensureForUser($user);

        $this->sendRegistrationOtp($user);

        return [
            'requires_verification' => true,
            'email'                 => $user->email,
            'message'               => 'Registration successful. Please verify your email.',
        ];
    }

    public function sendRegistrationOtp(User $user): void
    {
        EmailVerificationOtp::where('email', $user->email)
            ->where('is_used', false)
            ->delete();

        $otp = str_pad((string) random_int(100000, 999999), 6, '0', STR_PAD_LEFT);

        $record = EmailVerificationOtp::create([
            'email'      => $user->email,
            'otp'        => Hash::make($otp),
            'expires_at' => now()->addMinutes(self::REGISTRATION_OTP_EXPIRY_MINUTES),
            'attempts'   => 0,
            'is_used'    => false,
        ]);

        $branding = $this->resolveMailBranding();

        try {
            Mail::to($user->email)->queue(new WelcomeVerificationMail(
                userName:         $user->name,
                otp:              $otp,
                resortName:       $branding['resort_name'],
                logoUrl:          $branding['logo_url'],
                expiresInMinutes: self::REGISTRATION_OTP_EXPIRY_MINUTES,
                resortAddress:    $branding['resort_address'],
                resortEmail:      $branding['resort_email'],
                resortPhone:      $branding['resort_phone'],
            ));
        } catch (\Throwable $e) {
            $record->delete();
            throw $e;
        }
    }

    public function verifyRegistrationOtp(string $email, string $otp): array
    {
        $record = EmailVerificationOtp::where('email', $email)
            ->where('is_used', false)
            ->latest()
            ->first();

        if (!$record || $record->isExpired() || $record->isLocked()) {
            if ($record && !$record->is_used) {
                $record->increment('attempts');
            }

            return [
                'verified' => false,
                'message'  => 'Invalid or expired verification code.',
            ];
        }

        if (!$record->isValid($otp)) {
            $record->increment('attempts');

            return [
                'verified' => false,
                'message'  => 'Invalid or expired verification code.',
            ];
        }

        $user = User::where('email', $email)->first();
        if (!$user) {
            return [
                'verified' => false,
                'message'  => 'Invalid or expired verification code.',
            ];
        }

        $user->forceFill(['email_verified_at' => now()])->save();
        $record->update(['is_used' => true]);

        EmailVerificationOtp::where('email', $email)
            ->where('id', '!=', $record->id)
            ->where('is_used', false)
            ->delete();

        return [
            'verified' => true,
            'message'  => 'Email verified successfully. You may now sign in.',
        ];
    }

    public function secondsUntilRegistrationOtpResend(string $email): int
    {
        $latest = EmailVerificationOtp::where('email', $email)->latest()->first();
        if (!$latest) {
            return 0;
        }

        $elapsed = $latest->created_at->diffInSeconds(now());
        $wait = self::REGISTRATION_OTP_RESEND_SECONDS - $elapsed;

        return max(0, (int) $wait);
    }

    /**
     * @return array{resort_name: string, logo_url: ?string, resort_address: ?string, resort_email: ?string, resort_phone: ?string}
     */
    private function resolveMailBranding(): array
    {
        $settings = GeneralSetting::current();
        $resort = Resort::query()
            ->whereNotNull('logo')
            ->orderByDesc('featured')
            ->orderBy('id')
            ->first();

        return [
            'resort_name'    => $settings->resort_name ?: config('app.name', 'Resort'),
            'logo_url'       => $resort?->logo ? MediaDisk::url($resort->logo) : null,
            'resort_address' => $settings->resort_address,
            'resort_email'   => $settings->resort_email,
            'resort_phone'   => $settings->resort_phone,
        ];
    }

    private function formatUser(User $user): array
    {
        $data = $user->toArray();
        $data['profile_image_url'] = MediaDisk::url($user->profile_image);
        return $data;
    }
}