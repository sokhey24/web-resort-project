<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Coupon;
use App\Models\EmailCampaignSetting;
use App\Models\GeneralSetting;
use App\Support\MediaDisk;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class SettingController extends Controller
{
    public function showGeneral(): JsonResponse
    {
        return response()->json(['data' => $this->formatGeneral(GeneralSetting::current())]);
    }

    public function updateGeneral(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user && ! ($user->cachedPermissionSnapshot()['is_admin'] ?? false)) {
            if (! $user->hasAnyPermission(['admin.settings.manage', 'settings.update', 'admin.resorts.update'])) {
                return response()->json(['message' => 'Forbidden. You do not have permission to perform this action.'], 403);
            }
        }

        $validated = $request->validate([
            'resort_name' => ['nullable', 'string', 'max:255'],
            'resort_email' => ['nullable', 'email', 'max:255'],
            'resort_phone' => ['nullable', 'string', 'max:50'],
            'resort_address' => ['nullable', 'string', 'max:500'],
            'logo' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
            'remove_logo' => ['sometimes', 'boolean'],
            'currency' => ['required', Rule::in(['USD', 'KHR', 'EUR'])],
            'timezone' => ['required', 'string', 'max:64'],
            'language' => ['required', Rule::in(['en', 'km'])],
            'date_format' => ['required', Rule::in(['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY'])],
            'check_in_time' => ['required', 'regex:/^\d{2}:\d{2}$/'],
            'check_out_time' => ['required', 'regex:/^\d{2}:\d{2}$/'],
            'tax_rate' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'service_charge_rate' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'food_tax_inclusive' => ['sometimes', 'boolean'],
            'khr_rate' => ['nullable', 'numeric', 'min:1000', 'max:10000'],
            'maintenance_mode' => ['nullable', 'boolean'],
            'online_booking_enabled' => ['nullable', 'boolean'],
            'receipt_footer_note' => ['nullable', 'string', 'max:500'],
            'session_timeout' => ['required', 'integer', 'min:5', 'max:1440'],
            'room_review_moderation' => ['sometimes', 'required', Rule::in(['auto_publish', 'staff_approval'])],
            'dish_review_moderation' => ['sometimes', 'required', Rule::in(['auto_publish', 'staff_approval'])],
        ]);

        $validated['tax_rate'] = $validated['tax_rate'] ?? 0.0;
        $validated['service_charge_rate'] = $validated['service_charge_rate'] ?? 0.0;

        $settings = GeneralSetting::current();
        $logoPath = $settings->logo_path;

        if ($request->boolean('remove_logo') && ! $request->hasFile('logo')) {
            MediaDisk::delete($logoPath);
            $logoPath = null;
        }

        if ($request->hasFile('logo')) {
            MediaDisk::delete($settings->logo_path);
            $logoPath = $request->file('logo')->store('settings/logos', MediaDisk::DISK);
        }

        $settings->update([
            'resort_name' => $validated['resort_name'] ?? null,
            'resort_email' => $validated['resort_email'] ?? null,
            'resort_phone' => $validated['resort_phone'] ?? null,
            'resort_address' => $validated['resort_address'] ?? null,
            'logo_path' => $logoPath,
            'currency' => $validated['currency'],
            'timezone' => $validated['timezone'],
            'language' => $validated['language'],
            'date_format' => $validated['date_format'],
            'check_in_time' => $validated['check_in_time'],
            'check_out_time' => $validated['check_out_time'],
            'tax_rate_percent' => (float) $validated['tax_rate'],
            'service_charge_rate_percent' => (float) $validated['service_charge_rate'],
            'food_tax_inclusive' => (bool) ($validated['food_tax_inclusive'] ?? $settings->food_tax_inclusive),
            'khr_rate' => array_key_exists('khr_rate', $validated)
                ? (int) $validated['khr_rate']
                : $settings->khr_rate,
            'maintenance_mode' => array_key_exists('maintenance_mode', $validated)
                ? (bool) $validated['maintenance_mode']
                : (bool) $settings->maintenance_mode,
            'online_booking_enabled' => array_key_exists('online_booking_enabled', $validated)
                ? (bool) $validated['online_booking_enabled']
                : (bool) ($settings->online_booking_enabled ?? true),
            'receipt_footer_note' => array_key_exists('receipt_footer_note', $validated)
                ? $validated['receipt_footer_note']
                : $settings->receipt_footer_note,
            'session_timeout_minutes' => (int) $validated['session_timeout'],
            'room_review_moderation' => array_key_exists('room_review_moderation', $validated)
                ? $validated['room_review_moderation']
                : ($settings->room_review_moderation ?? 'staff_approval'),
            'dish_review_moderation' => array_key_exists('dish_review_moderation', $validated)
                ? $validated['dish_review_moderation']
                : ($settings->dish_review_moderation ?? 'staff_approval'),
        ]);

        return response()->json(['data' => $this->formatGeneral($settings->fresh())]);
    }

    /**
     * @return array<string, mixed>
     */
    protected function formatGeneral(GeneralSetting $settings): array
    {
        return [
            'resort_name' => $settings->resort_name,
            'resort_email' => $settings->resort_email,
            'resort_phone' => $settings->resort_phone,
            'resort_address' => $settings->resort_address,
            'address' => $settings->resort_address,
            'phone' => $settings->resort_phone,
            'logo_path' => $settings->logo_path,
            'logo_url' => MediaDisk::url($settings->logo_path),
            'currency' => $settings->currency,
            'timezone' => $settings->timezone,
            'language' => $settings->language,
            'date_format' => $settings->date_format,
            'check_in_time' => $settings->check_in_time,
            'check_out_time' => $settings->check_out_time,
            'tax_rate' => (string) $settings->tax_rate_percent,
            'service_charge_rate' => (string) $settings->service_charge_rate_percent,
            'food_tax_inclusive' => (bool) $settings->food_tax_inclusive,
            'khr_rate' => (int) ($settings->khr_rate ?? 4100),
            'maintenance_mode' => (bool) $settings->maintenance_mode,
            'online_booking_enabled' => (bool) ($settings->online_booking_enabled ?? true),
            'receipt_footer_note' => (string) ($settings->receipt_footer_note ?? ''),
            'session_timeout' => (string) $settings->session_timeout_minutes,
            'room_review_moderation' => (string) ($settings->room_review_moderation ?? 'staff_approval'),
            'dish_review_moderation' => (string) ($settings->dish_review_moderation ?? 'staff_approval'),
            'updated_at' => $settings->updated_at?->toIso8601String(),
        ];
    }

    public function showEmailCampaigns(): JsonResponse
    {
        return response()->json(['data' => $this->format(EmailCampaignSetting::current())]);
    }

    public function updateEmailCampaigns(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'promo_invoice_enabled' => ['required', 'boolean'],
            'promo_invoice_trigger' => ['required', Rule::in(EmailCampaignSetting::TRIGGERS)],
            'promo_invoice_coupon_id' => ['nullable', 'integer', 'exists:coupons,id'],
            'festival_mode_enabled' => ['required', 'boolean'],
            'festival_campaign_name' => ['nullable', 'string', 'max:100'],
            'festival_coupon_id' => ['nullable', 'integer', 'exists:coupons,id'],
        ]);

        $validated['festival_campaign_name'] = isset($validated['festival_campaign_name'])
            ? (trim($validated['festival_campaign_name']) ?: null)
            : null;

        $errors = [];

        if ($validated['promo_invoice_enabled']) {
            if (empty($validated['promo_invoice_coupon_id'])) {
                $errors['promo_invoice_coupon_id'] = ['Select a standard coupon to include in confirmation emails.'];
            }

            if ($validated['festival_mode_enabled'] && empty($validated['festival_coupon_id'])) {
                $errors['festival_coupon_id'] = ['Select a festival coupon or turn Festival Holiday Mode off.'];
            }
        }

        foreach (['promo_invoice_coupon_id', 'festival_coupon_id'] as $field) {
            if (empty($validated[$field]) || isset($errors[$field])) {
                continue;
            }

            $coupon = Coupon::find($validated[$field]);
            if ($coupon && $coupon->status !== 'active') {
                $errors[$field] = ['The selected coupon is inactive.'];
            }
        }

        if ($errors) {
            throw ValidationException::withMessages($errors);
        }

        $settings = EmailCampaignSetting::current();
        $settings->update($validated);

        return response()->json(['data' => $this->format($settings->fresh())]);
    }

    protected function format(EmailCampaignSetting $settings): array
    {
        return [
            'promo_invoice_enabled' => (bool) $settings->promo_invoice_enabled,
            'promo_invoice_trigger' => $settings->promo_invoice_trigger,
            'promo_invoice_coupon_id' => $settings->promo_invoice_coupon_id,
            'festival_mode_enabled' => (bool) $settings->festival_mode_enabled,
            'festival_campaign_name' => $settings->festival_campaign_name,
            'festival_coupon_id' => $settings->festival_coupon_id,
            'updated_at' => $settings->updated_at?->toIso8601String(),
        ];
    }
}
