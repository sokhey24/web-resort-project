import { useEffect, useMemo, useRef, useState } from "react";
import {
  MdSave,
  MdBusiness,
  MdLanguage,
  MdPalette,
  MdSecurity,
  MdRateReview,
  MdImage,
  MdDelete,
} from "react-icons/md";
import { useDarkMode } from "../../util/DarkModeContext";
import { message, Button, Switch, Tabs, Badge, Radio } from "antd";
import UiTextCustomizationTab from "./UiTextCustomizationTab";
import {
  fetchGeneralSettings,
  saveGeneralSettings,
} from "../../util/request";
import usePermission from "../../util/usePermission";
import { useDashboardTranslation } from "../../context/DashboardTranslationContext";
import { useBrandingStore } from "../../store/useBrandingStore";

const EMPTY_FORM = {
  resort_name: "",
  resort_email: "",
  resort_phone: "",
  resort_address: "",
  logo_url: null,
  currency: "USD",
  timezone: "Asia/Phnom_Penh",
  language: "en",
  date_format: "YYYY-MM-DD",
  check_in_time: "14:00",
  check_out_time: "12:00",
  tax_rate: "10",
  service_charge_rate: "10",
  food_tax_inclusive: false,
  khr_rate: "4100",
  maintenance_mode: false,
  online_booking_enabled: true,
  receipt_footer_note: "",
  session_timeout: "60",
  room_review_moderation: "staff_approval",
  dish_review_moderation: "staff_approval",
};

const REVIEW_MODERATION_OPTIONS = [
  {
    value: "auto_publish",
    title: "Option 1 — Auto-publish immediately",
    titleKm: "ជម្រើស ១ — បោះផ្សាយភ្លាមៗ",
    description:
      "No prior staff review; guest submissions appear on the website right away. Staff can still reject or delete inappropriate reviews on the Customer Reviews / Dish Reviews pages.",
    descriptionKm:
      "មិនចាំបាច់អ្នកគ្រប់គ្រងអនុម័តជាមុន — ភ្ញៀវឃើញភ្លាមបន្ទាប់ពីស្នើសុំ។ អ្នកគ្រប់គ្រងនៅតែអាចបដិសេធ ឬលុបការវាយតម្លៃមិនសមរម្យបាន។",
  },
  {
    value: "staff_approval",
    title: "Option 2 — Require staff approval (Recommended)",
    titleKm: "ជម្រើស ២ — ត្រូវការអនុម័តពីបុគ្គលិក (ណែនាំ)",
    description:
      "New reviews stay pending until an admin approves them in the dashboard. Best for strict moderation.",
    descriptionKm: "ការវាយតម្លៃថ្មីនៅស្ថានភាពរង់ចាំរហូតអ្នកគ្រប់គ្រងអនុម័ត — សមរម្យសម្រាប់ការត្រួតពិនិត្យយ៉ាងតឹងរឹង។",
  },
];

function normalizeModerationMode(value, fallback = "staff_approval") {
  return value === "auto_publish" ? "auto_publish" : (value ?? fallback);
}

function numericFieldFromApi(value, fallback = "0") {
  if (value !== undefined && value !== null && value !== "") {
    return String(value);
  }
  return fallback;
}

export default function General_Settings() {
  const dark = useDarkMode();
  const { can, isAdmin } = usePermission();
  const { t: dt } = useDashboardTranslation();
  const canEditSettings =
    isAdmin ||
    can("admin.settings.manage") ||
    can("settings.update") ||
    can("admin.resorts.update");
  const refreshBranding = useBrandingStore((s) => s.refreshBranding);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [baselineForm, setBaselineForm] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [activeTab, setActiveTab] = useState("general");
  const [logoFile, setLogoFile] = useState(null);
  const [logoPreview, setLogoPreview] = useState(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const logoInputRef = useRef(null);

  const hasUnsavedChanges = useMemo(() => {
    if (!baselineForm) return false;
    if (logoFile || removeLogo) return true;
    return JSON.stringify(form) !== JSON.stringify(baselineForm);
  }, [form, baselineForm, logoFile, removeLogo]);

  const normalizeRowToForm = (row, prev = EMPTY_FORM) => ({
    ...EMPTY_FORM,
    ...row,
    logo_url: row.logo_url ?? prev.logo_url ?? null,
    tax_rate: numericFieldFromApi(row.tax_rate, prev.tax_rate ?? EMPTY_FORM.tax_rate),
    service_charge_rate: numericFieldFromApi(
      row.service_charge_rate,
      prev.service_charge_rate ?? EMPTY_FORM.service_charge_rate,
    ),
    session_timeout: numericFieldFromApi(row.session_timeout, prev.session_timeout ?? EMPTY_FORM.session_timeout),
    khr_rate: numericFieldFromApi(row.khr_rate, prev.khr_rate ?? EMPTY_FORM.khr_rate),
    food_tax_inclusive: Boolean(row.food_tax_inclusive ?? prev.food_tax_inclusive),
    maintenance_mode: Boolean(row.maintenance_mode ?? prev.maintenance_mode),
    online_booking_enabled:
      row.online_booking_enabled !== undefined
        ? Boolean(row.online_booking_enabled)
        : (prev.online_booking_enabled ?? EMPTY_FORM.online_booking_enabled),
    receipt_footer_note: row.receipt_footer_note ?? prev.receipt_footer_note ?? "",
    room_review_moderation: normalizeModerationMode(
      row.room_review_moderation,
      prev.room_review_moderation ?? EMPTY_FORM.room_review_moderation,
    ),
    dish_review_moderation: normalizeModerationMode(
      row.dish_review_moderation,
      prev.dish_review_moderation ?? EMPTY_FORM.dish_review_moderation,
    ),
  });

  const displayLogoSrc = logoPreview || (!removeLogo && form.logo_url) || null;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const res = await fetchGeneralSettings();
      if (cancelled) return;
      if (!res?.errors) {
        const row = res?.data ?? res;
        const next = normalizeRowToForm(row);
        setForm(next);
        setBaselineForm(next);
      } else {
        message.error(res.errors?.message ?? "Unable to load settings");
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogoPick = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const okType = ["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(file.type);
    if (!okType) {
      message.error("Logo must be JPG, PNG, or WebP");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      message.error("Logo must be 2MB or smaller");
      return;
    }
    if (logoPreview) URL.revokeObjectURL(logoPreview);
    setLogoFile(file);
    setLogoPreview(URL.createObjectURL(file));
    setRemoveLogo(false);
  };

  const handleRemoveLogo = () => {
    if (logoPreview) URL.revokeObjectURL(logoPreview);
    setLogoFile(null);
    setLogoPreview(null);
    setRemoveLogo(true);
  };

  const handleSave = async () => {
    if (!canEditSettings) {
      message.warning("Read-only settings view");
      return;
    }
    setSaving(true);
    setFieldErrors({});
    const sanitizedPayload = {
      resort_name: form.resort_name,
      resort_email: form.resort_email,
      resort_phone: form.resort_phone,
      resort_address: form.resort_address,
      currency: form.currency,
      timezone: form.timezone,
      language: form.language,
      date_format: form.date_format,
      check_in_time: form.check_in_time,
      check_out_time: form.check_out_time,
      tax_rate:
        form.tax_rate === "" || Number.isNaN(Number(form.tax_rate)) ? 0 : Number(form.tax_rate),
      service_charge_rate:
        form.service_charge_rate === "" || Number.isNaN(Number(form.service_charge_rate))
          ? 0
          : Number(form.service_charge_rate),
      session_timeout: Number(form.session_timeout) || 60,
      food_tax_inclusive: Boolean(form.food_tax_inclusive),
      khr_rate: (() => {
        const n = parseInt(String(form.khr_rate).trim(), 10);
        if (Number.isNaN(n)) return 4100;
        return Math.min(10000, Math.max(1000, n));
      })(),
      maintenance_mode: Boolean(form.maintenance_mode),
      online_booking_enabled: Boolean(form.online_booking_enabled),
      receipt_footer_note: form.receipt_footer_note ?? "",
      room_review_moderation: normalizeModerationMode(form.room_review_moderation),
      dish_review_moderation: normalizeModerationMode(form.dish_review_moderation),
    };

    let payload = sanitizedPayload;
    if (logoFile || removeLogo) {
      const fd = new FormData();
      Object.entries(sanitizedPayload).forEach(([key, value]) => {
        if (typeof value === "boolean") {
          fd.append(key, value ? "1" : "0");
        } else if (value !== null && value !== undefined) {
          fd.append(key, String(value));
        }
      });
      if (logoFile) fd.append("logo", logoFile);
      if (removeLogo && !logoFile) fd.append("remove_logo", "1");
      payload = fd;
    }

    const res = await saveGeneralSettings(payload);
    setSaving(false);
    if (res?.errors) {
      const nextErrors = {};
      for (const key of [
        "tax_rate",
        "service_charge_rate",
        "khr_rate",
        "receipt_footer_note",
        "maintenance_mode",
        "online_booking_enabled",
        "room_review_moderation",
        "dish_review_moderation",
        "logo",
      ]) {
        if (res.errors?.[key]) {
          nextErrors[key] = Array.isArray(res.errors[key]) ? res.errors[key][0] : res.errors[key];
        }
      }
      if (Object.keys(nextErrors).length > 0) {
        setFieldErrors(nextErrors);
      }
      message.error(res.errors?.message ?? "Failed to save settings");
      return;
    }
    message.success("Settings saved successfully!");
    if (logoPreview) URL.revokeObjectURL(logoPreview);
    setLogoFile(null);
    setLogoPreview(null);
    setRemoveLogo(false);
    const row = res?.data ?? res;
    if (row) {
      setForm((prev) => {
        const next = normalizeRowToForm(row, prev);
        setBaselineForm(next);
        return next;
      });
    }
    await refreshBranding({ force: true });
  };

  const card = dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]";
  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const inputCls = `w-full border rounded-[10px] px-5 py-3 text-[15px] focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 ${
    dark ? "bg-gray-700 border-gray-600 text-gray-100 placeholder-[#829AB1]" : "bg-white border-[#D9E2EC] text-[#102A43] placeholder:text-[#829AB1]"
  }`;
  const labelCls = `block text-[14px] font-semibold mb-1 ${dark ? "text-gray-300" : "text-[#486581]"}`;
  const sectionHdr = `flex items-center gap-2 text-[15px] font-bold mb-4 pb-2 border-b ${dark ? "text-gray-200 border-gray-700" : "text-[#102A43] border-[#D9E2EC]"}`;
  const fieldErrorCls = `text-xs mt-1 ${dark ? "text-red-400" : "text-red-600"}`;

  const helperCls = `text-xs mt-1 ${dark ? "text-gray-500" : "text-[#829AB1]"}`;

  const textareaField = (label, key, placeholder) => (
    <div>
      <label className={labelCls}>{label}</label>
      <textarea
        rows={3}
        value={form[key]}
        placeholder={placeholder}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
        className={`${inputCls} resize-y min-h-[80px]`}
        disabled={loading || !canEditSettings}
      />
      {fieldErrors[key] ? <p className={fieldErrorCls}>{fieldErrors[key]}</p> : null}
    </div>
  );

  const moderationField = (label, labelKm, key) => (
    <div>
      <label className={labelCls}>
        {label}
        <span className={`font-normal ms-2 ${dark ? "text-gray-500" : "text-[#829AB1]"}`}>({labelKm})</span>
      </label>
      <Radio.Group
        value={form[key]}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
        disabled={loading || !canEditSettings}
        className="flex flex-col gap-3 mt-2 w-full"
      >
        {REVIEW_MODERATION_OPTIONS.map((opt) => (
          <Radio
            key={opt.value}
            value={opt.value}
            className={`!items-start rounded-[10px] border px-3 py-3 !m-0 w-full ${
              form[key] === opt.value
                ? dark
                  ? "border-[#FF6B00]/50 bg-[#FF6B00]/10"
                  : "border-[#FF6B00]/40 bg-[#FFF7F0]"
                : dark
                  ? "border-gray-600"
                  : "border-[#D9E2EC]"
            }`}
          >
            <div>
              <div className={`text-sm font-semibold ${dark ? "text-gray-100" : "text-[#102A43]"}`}>
                {opt.title}
              </div>
              <div className={`text-xs mt-0.5 ${dark ? "text-gray-500" : "text-[#829AB1]"}`}>{opt.titleKm}</div>
              <p className={`text-xs mt-1.5 mb-0 leading-relaxed ${dark ? "text-gray-400" : "text-[#486581]"}`}>
                {opt.description}
              </p>
              <p className={`text-xs mt-1 mb-0 leading-relaxed ${dark ? "text-gray-500" : "text-[#829AB1]"}`}>
                {opt.descriptionKm}
              </p>
            </div>
          </Radio>
        ))}
      </Radio.Group>
      {fieldErrors[key] ? <p className={fieldErrorCls}>{fieldErrors[key]}</p> : null}
    </div>
  );

  const field = (label, key, type = "text", options = null, inputProps = null) => (
    <div>
      <label className={labelCls}>{label}</label>
      {options ? (
        <select
          value={form[key]}
          onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
          className={inputCls}
          disabled={loading || !canEditSettings}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          type={type}
          value={form[key]}
          onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
          className={inputCls}
          disabled={loading || !canEditSettings}
          {...(inputProps ?? {})}
        />
      )}
      {fieldErrors[key] ? <p className={fieldErrorCls}>{fieldErrors[key]}</p> : null}
    </div>
  );

  return (
    <div
      className={`min-h-full rounded-xl p-4 transition-colors duration-200 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`}
      style={{ fontFamily: "Inter, Poppins, sans-serif" }}
    >
      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <h2 className={`text-[26px] font-bold ${titleCls}`}>General Settings</h2>
        <div className="flex items-center gap-3 flex-wrap">
          {canEditSettings && activeTab === "general" && hasUnsavedChanges && !loading && (
            <Badge status="warning" text="Unsaved changes" className={dark ? "text-amber-300" : "text-amber-800"} />
          )}
          {canEditSettings && activeTab === "general" && (
            <Button
              type="primary"
              onClick={handleSave}
              disabled={saving || loading || !hasUnsavedChanges}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-[10px] !bg-[#FF6B00] hover:!bg-[#e05e00] disabled:opacity-60"
            >
              <MdSave size={14} />{" "}
              {saving ? dt("common.loading", "Saving…") : dt("common.save", "Save Changes")}
            </Button>
          )}
        </div>
      </div>

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        className="mb-4"
        items={[
          { key: "general", label: "Resort & System" },
          {
            key: "ui-text",
            label: "Dashboard Text Customization (កែប្រែអក្សរលើផ្ទាំង Dashboard)",
          },
        ]}
      />

      {activeTab === "ui-text" ? (
        <UiTextCustomizationTab />
      ) : (
        <>
          {!canEditSettings && !loading && (
            <div
              className={`mb-4 rounded-lg border px-4 py-3 text-sm ${
                dark ? "border-amber-700/50 bg-amber-950/30 text-amber-200" : "border-amber-200 bg-amber-50 text-amber-900"
              }`}
              role="status"
            >
              Read-only settings view — you can review configuration but cannot save changes.
            </div>
          )}

          {loading ? (
            <p className={dark ? "text-gray-400" : "text-[#829AB1]"}>Loading settings…</p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className={`rounded-xl border shadow-sm p-5 ${card}`}>
            <div className={sectionHdr}>
              <MdBusiness size={14} className={dark ? "text-blue-400" : "text-[#102A43]"} />
              Resort Information & Print Customization
            </div>
            <div className="space-y-4">
              {field("Resort Name", "resort_name")}
              <div>
                <label className={labelCls}>Dashboard Logo</label>
                <div className="flex items-center gap-4 flex-wrap mt-1">
                  {displayLogoSrc ? (
                    <img
                      src={displayLogoSrc}
                      alt="Resort logo preview"
                      className={`w-16 h-16 rounded-full object-cover border-2 ${
                        dark ? "border-gray-600" : "border-[#D9E2EC]"
                      }`}
                    />
                  ) : (
                    <div
                      className={`w-16 h-16 rounded-full border-2 border-dashed ${
                        dark ? "border-gray-600" : "border-[#D9E2EC]"
                      }`}
                      aria-hidden
                    />
                  )}
                  <div className="flex flex-col gap-2">
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp"
                      className="hidden"
                      onChange={handleLogoPick}
                      disabled={loading || !canEditSettings}
                    />
                    <div className="flex items-center gap-2 flex-wrap">
                      <Button
                        icon={<MdImage size={14} />}
                        onClick={() => logoInputRef.current?.click()}
                        disabled={loading || !canEditSettings}
                      >
                        Upload logo
                      </Button>
                      {(form.logo_url || logoFile) && !removeLogo ? (
                        <Button
                          danger
                          icon={<MdDelete size={14} />}
                          onClick={handleRemoveLogo}
                          disabled={loading || !canEditSettings}
                        >
                          Remove
                        </Button>
                      ) : null}
                    </div>
                    <p className={helperCls}>JPG, PNG, or WebP · max 2MB.</p>
                    {fieldErrors.logo ? <p className={fieldErrorCls}>{fieldErrors.logo}</p> : null}
                  </div>
                </div>
              </div>
              {field("Contact Email", "resort_email", "email")}
              {field("Contact Phone", "resort_phone")}
              {field("Address", "resort_address")}
              {textareaField(
                "Receipt & Bill Footer Note",
                "receipt_footer_note",
                "e.g. Thank you for choosing Solara Resort! Wi-Fi: Solara_Guest",
              )}
            </div>
          </div>

          <div className={`rounded-xl border shadow-sm p-5 ${card}`}>
            <div className={sectionHdr}>
              <MdLanguage size={14} className={dark ? "text-green-400" : "text-green-600"} />
              Localization & Currency Exchange
            </div>
            <div className="space-y-4">
              {field("Currency", "currency", "text", [
                { value: "USD", label: "USD — US Dollar" },
                { value: "KHR", label: "KHR — Cambodian Riel" },
                { value: "EUR", label: "EUR — Euro" },
              ])}
              {field("Timezone", "timezone", "text", [
                { value: "Asia/Phnom_Penh", label: "Asia/Phnom_Penh (UTC+7)" },
                { value: "Asia/Bangkok", label: "Asia/Bangkok (UTC+7)" },
                { value: "UTC", label: "UTC" },
              ])}
              {field("Language", "language", "text", [
                { value: "en", label: "English" },
                { value: "km", label: "Khmer" },
              ])}
              {field("Date Format", "date_format", "text", [
                { value: "YYYY-MM-DD", label: "YYYY-MM-DD" },
                { value: "DD/MM/YYYY", label: "DD/MM/YYYY" },
                { value: "MM/DD/YYYY", label: "MM/DD/YYYY" },
              ])}
              <div>
                {field("KHR Exchange Rate (1 USD = ? KHR)", "khr_rate", "number", null, {
                  min: 1000,
                  max: 10000,
                  step: 50,
                })}
                <p className={helperCls}>
                  Controls USD to KHR conversion across guest booking and restaurant POS billing.
                </p>
              </div>
            </div>
          </div>

          <div className={`rounded-xl border shadow-sm p-5 ${card}`}>
            <div className={sectionHdr}>
              <MdPalette size={14} className={dark ? "text-purple-400" : "text-purple-600"} />
              Booking & Pricing
            </div>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                {field("Check-in Time", "check_in_time", "time")}
                {field("Check-out Time", "check_out_time", "time")}
              </div>
              {field("Tax Rate (%)", "tax_rate", "number")}
              {field("Service Charge (%)", "service_charge_rate", "number")}
              <div>
                <label className={labelCls}>Food menu prices include tax & service</label>
                <div className="flex items-center gap-3 mt-2">
                  <Switch
                    checked={form.food_tax_inclusive}
                    onChange={(checked) => setForm((f) => ({ ...f, food_tax_inclusive: checked }))}
                    disabled={loading || !canEditSettings}
                  />
                  <span className={`text-sm ${dark ? "text-gray-400" : "text-[#829AB1]"}`}>
                    When on, cart totals match menu prices (no extra tax lines).
                  </span>
                </div>
              </div>
              <p className={helperCls}>
                Tax and service charge rates apply to room quotes, dining carts, and restaurant orders. Leave blank to
                save as 0%.
              </p>
            </div>
          </div>

          <div className={`rounded-xl border shadow-sm p-5 ${card}`}>
            <div className={sectionHdr}>
              <MdSecurity size={14} className={dark ? "text-red-400" : "text-red-600"} />
              System Operations & Security
            </div>
            <div className="space-y-4">
              {field("Session Timeout (minutes)", "session_timeout", "number")}
              <p className={helperCls}>
                Sessions expire after this many minutes of inactivity on the dashboard.
              </p>
              <div>
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <label className={labelCls}>Maintenance Mode</label>
                  {form.maintenance_mode ? (
                    <Badge color="red" text="ACTIVE" />
                  ) : (
                    <Badge color="default" text="Off" />
                  )}
                </div>
                <div className="flex items-center gap-3 mt-2">
                  <Switch
                    checked={form.maintenance_mode}
                    onChange={(checked) => setForm((f) => ({ ...f, maintenance_mode: checked }))}
                    disabled={loading || !canEditSettings}
                  />
                  <span className={`text-sm ${dark ? "text-gray-400" : "text-[#829AB1]"}`}>
                    When on, guest-facing apps can show a maintenance notice instead of normal booking flows.
                  </span>
                </div>
                {fieldErrors.maintenance_mode ? (
                  <p className={fieldErrorCls}>{fieldErrors.maintenance_mode}</p>
                ) : null}
              </div>
              <div>
                <label className={labelCls}>Online Booking Gateway</label>
                <div className="flex items-center gap-3 mt-2">
                  <Switch
                    checked={form.online_booking_enabled}
                    onChange={(checked) => setForm((f) => ({ ...f, online_booking_enabled: checked }))}
                    disabled={loading || !canEditSettings}
                  />
                  <span className={`text-sm ${dark ? "text-gray-400" : "text-[#829AB1]"}`}>
                    Allow guests to place new reservations online.
                  </span>
                </div>
                {fieldErrors.online_booking_enabled ? (
                  <p className={fieldErrorCls}>{fieldErrors.online_booking_enabled}</p>
                ) : null}
              </div>
            </div>
          </div>

          <div className={`rounded-xl border shadow-sm p-5 lg:col-span-2 ${card}`}>
            <div className={sectionHdr}>
              <MdRateReview size={14} className={dark ? "text-amber-400" : "text-[#FF6B00]"} />
              Guest Review Moderation
              <span className={`text-xs font-normal ms-2 ${dark ? "text-gray-500" : "text-[#829AB1]"}`}>
                ការគ្រប់គ្រងការវាយតម្លៃរបស់ភ្ញៀវ
              </span>
            </div>
            <div
              className={`mb-4 rounded-lg border px-4 py-3 text-sm leading-relaxed ${
                dark ? "border-amber-700/40 bg-amber-950/20 text-amber-100" : "border-amber-200 bg-amber-50 text-amber-950"
              }`}
              role="note"
            >
              <strong>Option 1</strong> publishes reviews to guest-facing pages immediately after submission.
              Staff can still reject or delete content later from{" "}
              <span className="font-semibold">Customer Reviews</span> or <span className="font-semibold">Dish Reviews</span>.
              <br />
              <span className={dark ? "text-amber-200/80" : "text-amber-900/80"}>
                ជម្រើស ១ បោះផ្សាយភ្លាម — អ្នកគ្រប់គ្រងនៅតែអាចបដិសេធ/លុបក្រោយមកបាននៅទំព័រការវាយតម្លៃ។
              </span>
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {moderationField("Room / Stay Reviews", "ការវាយតម្លៃបន្ទប់/ការស្នាក់នៅ", "room_review_moderation")}
              {moderationField("Food / Dish Reviews", "ការវាយតម្លៃម្ហូប/មុខម្ហូប", "dish_review_moderation")}
            </div>
          </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
