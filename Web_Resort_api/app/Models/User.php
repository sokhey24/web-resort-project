<?php

namespace App\Models;

use App\Models\PasswordResetOtp;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Facades\Cache;
use Laravel\Sanctum\HasApiTokens;
use Laravel\Sanctum\NewAccessToken;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable, SoftDeletes;

    protected $fillable = [
        'name', 'email', 'phone', 'password',
        'gender', 'date_of_birth', 'address',
        'status', 'profile_image', 'preferences',
        'last_login_at', 'login_otp_required',
    ];

    protected $hidden = [
        'password',
        'remember_token',
        'google_token',
        'two_factor_secret',
        'two_factor_recovery_codes',
    ];

    protected $casts = [
        'email_verified_at' => 'datetime',
        'login_otp_required' => 'boolean',
        'date_of_birth' => 'date',
        'preferences' => 'array',
        'last_login_at' => 'datetime',
        'two_factor_confirmed_at' => 'datetime',
    ];

    /**
     * Persist emails in lowercase for new/updated rows. Login still uses case-insensitive
     * lookup so legacy mixed-case rows remain reachable until data is normalized.
     */
    protected function email(): \Illuminate\Database\Eloquent\Casts\Attribute
    {
        return \Illuminate\Database\Eloquent\Casts\Attribute::make(
            set: fn (?string $value) => $value === null ? null : strtolower(trim($value)),
        );
    }

    public function roles()
    {
        return $this->belongsToMany(Role::class);
    }

    public function guestProfile()
    {
        return $this->hasOne(Guest::class);
    }

    public function resorts()
    {
        return $this->belongsToMany(Resort::class, 'user_resort')
            ->withPivot(['role', 'is_primary', 'assigned_at']);
    }

    public function branches()
    {
        return $this->belongsToMany(Branch::class, 'user_branch')
            ->withPivot(['role', 'is_primary', 'assigned_at']);
    }

    public function userPermissions()
    {
        return $this->hasMany(UserPermission::class);
    }

    public function permissionCacheKey(): string
    {
        return 'user_perms_'.$this->id;
    }

    /**
     * Cached snapshot of RBAC state. Bumped off the cache by bumpTokenVersion().
     *
     * @return array{is_admin: bool, permissions: array<int, string>}
     */
    public function cachedPermissionSnapshot(): array
    {
        return Cache::remember($this->permissionCacheKey(), 3600, function () {
            $isAdmin = $this->roles()->whereIn('name', ['admin', 'super_admin'])->exists();

            return [
                'is_admin' => $isAdmin,
                'permissions' => $this->resolveEffectivePermissions($isAdmin),
            ];
        });
    }

    /**
     * Effective permissions applying priority:
     * 1. Explicit user DENY  (overrides everything)
     * 2. Explicit user ALLOW (grants beyond role)
     * 3. Role permission
     * 4. No permission
     *
     * Returns flat array of allowed permission name strings.
     */
    public function resolveEffectivePermissions(?bool $isAdmin = null): array
    {
        if ($isAdmin ?? $this->roles()->whereIn('name', ['admin', 'super_admin'])->exists()) {
            return Permission::query()->pluck('name')->all();
        }

        $rolePerms = $this->roles()
            ->with('permissions')
            ->get()
            ->flatMap(fn ($role) => $role->permissions->pluck('name'))
            ->unique()
            ->values()
            ->toArray();

        $overrides = $this->userPermissions()->with('permission')->get();
        $userAllow = $overrides->where('effect', 'allow')->pluck('permission.name')->filter()->toArray();
        $userDeny = $overrides->where('effect', 'deny')->pluck('permission.name')->filter()->toArray();

        $effective = array_unique(array_merge($rolePerms, $userAllow));

        return array_values(array_diff($effective, $userDeny));
    }

    public function permissions(): array
    {
        return $this->cachedPermissionSnapshot()['permissions'];
    }

    public function hasPermission(string $permission): bool
    {
        if ($this->isAdmin()) {
            return true;
        }

        return in_array($permission, $this->permissions(), true);
    }

    /**
     * @param  list<string>  $permissions
     */
    public function hasAnyPermission(array $permissions): bool
    {
        if ($this->isAdmin()) {
            return true;
        }

        foreach ($permissions as $permission) {
            if ($this->hasPermission($permission)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Whether this user opted in to email notifications for a group
     * (bookings|dining|activities|inquiries|system). Defaults to true.
     */
    public function wantsEmailNotification(string $group = 'system'): bool
    {
        return app(\App\Services\NotificationService::class)->userWantsEmail($this, $group);
    }

    public function isAdmin(): bool
    {
        return (bool) $this->cachedPermissionSnapshot()['is_admin'];
    }

    public function isSuperAdmin(): bool
    {
        return $this->roles()->where('name', 'super_admin')->exists();
    }

    /** Only super administrators may grant platform roles. */
    public function assertCanAssignRole(string $roleName): void
    {
        if (in_array($roleName, ['super_admin', 'admin'], true) && ! $this->isSuperAdmin()) {
            abort(403, 'Only a super administrator can assign the admin or super_admin role.');
        }
    }

    /**
     * Platform admin or resort manager may authorize city-ledger / credit departures.
     */
    public function canAuthorizeBalanceOverride(): bool
    {
        if ($this->isAdmin()) {
            return true;
        }

        return $this->roles()->where('name', 'resort_manager')->exists();
    }

    /** Stamp a Sanctum token with the current token_version so stale sessions can be rejected. */
    public function tokenVersionAbility(): string
    {
        return 'tv:'.(int) ($this->token_version ?: 1);
    }

    public function issueAccessToken(string $name = 'auth_token'): NewAccessToken
    {
        return $this->createToken($name, ['*', $this->tokenVersionAbility()]);
    }

    public function accessTokenVersionIsCurrent($token): bool
    {
        $claimed = 1;
        foreach ($token->abilities ?? [] as $ability) {
            if (is_string($ability) && str_starts_with($ability, 'tv:')) {
                $claimed = (int) substr($ability, 3);
                break;
            }
        }

        return $claimed === (int) ($this->token_version ?: 1);
    }

    /**
     * Instantly invalidate cached RBAC and every issued access token (next request 401s).
     */
    public function bumpTokenVersion(): void
    {
        if (! array_key_exists('token_version', $this->getAttributes()) && ! $this->exists) {
            return;
        }

        $this->increment('token_version');
        Cache::forget($this->permissionCacheKey());
    }

    /** Delete Sanctum tokens and bump version so permission/RBAC changes apply immediately. */
    public function revokeAllSessions(): void
    {
        $this->tokens()->delete();
        $this->bumpTokenVersion();
    }

    /** Admin / admin-panel users can read data across all resorts. */
    public function canViewAllResortData(): bool
    {
        return app(\App\Services\ResortAccessService::class)->bypassesResortScope($this);
    }

    public function isCustomer(): bool
    {
        return $this->roles()->where('name', 'customer')->exists();
    }

    /** Resort management panel — not website-only guest (customer) accounts. */
    public function canAccessAdminPanel(): bool
    {
        if ($this->isAdmin()) {
            return true;
        }

        $roleNames = $this->relationLoaded('roles')
            ? $this->roles->pluck('name')->all()
            : $this->roles()->pluck('name')->all();

        if ($roleNames === []) {
            return false;
        }

        foreach ($roleNames as $name) {
            if (! in_array($name, ['customer', 'guest'], true)) {
                return true;
            }
        }

        return false;
    }

    public function hasOnlyGuestRoles(): bool
    {
        $roleNames = $this->roles()->pluck('name')->all();
        if ($roleNames === []) {
            return true;
        }

        return array_diff($roleNames, ['customer', 'guest']) === [];
    }

    /**
     * @param  list<string>  $names
     */
    public function hasAnyRole(array $names): bool
    {
        return $this->roles()->whereIn('name', $names)->exists();
    }

    /**
     * Whether the guest has a verified email (or equivalent contact proof).
     * Used to gate auto-confirmation of pay-at-resort website bookings.
     */
    public function hasVerifiedContact(): bool
    {
        return $this->email_verified_at !== null;
    }

    public function hasVerifiedEmail(): bool
    {
        return $this->hasVerifiedContact();
    }

    public function emailVerificationOtps()
    {
        return $this->hasMany(EmailVerificationOtp::class, 'email', 'email');
    }

    /** Website guests — not admin-panel users who can see all resorts without assignment. */
    public function isGuestAccount(): bool
    {
        if ($this->isAdmin()) {
            return false;
        }

        if ($this->canViewAllResortData()) {
            return false;
        }

        return $this->assignedResortIds() === [];
    }

    public function assignedResortIds(): array
    {
        return $this->resorts()->pluck('resorts.id')->map(fn ($id) => (int) $id)->all();
    }

    public function assignedBranchIds(): array
    {
        return app(\App\Services\BranchAccessService::class)->assignedBranchIds($this);
    }

    public function passwordResetOtps()
    {
        return $this->hasMany(PasswordResetOtp::class, 'email', 'email');
    }

    public function customerLoyalty()
    {
        return $this->hasOne(CustomerLoyalty::class);
    }

    public function bookings()
    {
        return $this->hasMany(Booking::class);
    }

    public function payments()
    {
        return $this->hasMany(Payment::class);
    }

    /** Most recent non-cancelled booking (for guest list / CRM). */
    public function latestBooking()
    {
        return $this->hasOne(Booking::class)->ofMany(
            ['created_at' => 'max'],
            fn ($query) => $query->whereNotIn('status', ['cancelled'])
        );
    }

    public function reviews()
    {
        return $this->hasMany(Review::class);
    }

    public function activityLogs()
    {
        return $this->hasMany(ActivityLog::class);
    }
}
