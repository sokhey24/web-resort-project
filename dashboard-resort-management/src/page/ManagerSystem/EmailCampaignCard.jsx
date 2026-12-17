import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Button, Divider, Input, Radio, Select, Spin, Switch, Typography, message } from "antd";
import { useDarkMode } from "../../util/DarkModeContext";
import { fetchEmailCampaignSettings, saveEmailCampaignSettings } from "../../util/request";

const DEFAULTS = {
  promo_invoice_enabled: false,
  promo_invoice_trigger: "first_booking_only",
  promo_invoice_coupon_id: null,
  festival_mode_enabled: false,
  festival_campaign_name: "",
  festival_coupon_id: null,
};

function couponLabel(c) {
  const discount = c.type === "percent" ? `${Number(c.value)}% off` : `$${Number(c.value).toFixed(2)} off`;
  return `${c.code} · ${discount}${c.status !== "active" ? " (inactive)" : ""}`;
}

function isExpired(c) {
  return Boolean(c.expires_at) && new Date(c.expires_at).getTime() < Date.now();
}

/**
 * Admin controls for the post-purchase bounce-back voucher embedded in
 * booking confirmation emails, with a seasonal festival override.
 */
export default function EmailCampaignCard({ coupons = [] }) {
  const dark = useDarkMode();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [values, setValues] = useState(DEFAULTS);
  const [errors, setErrors] = useState({});

  const card = dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]";
  const text = dark ? "text-gray-100" : "text-[#102A43]";
  const muted = dark ? "text-gray-400" : "text-[#829AB1]";

  const set = (patch) => {
    setValues((prev) => ({ ...prev, ...patch }));
    setErrors((prev) => {
      const next = { ...prev };
      Object.keys(patch).forEach((k) => delete next[k]);
      return next;
    });
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchEmailCampaignSettings();
      if (res?.errors) {
        message.error(res.errors.message || "Failed to load email campaign settings.");
        return;
      }
      const data = res?.data ?? {};
      setValues({
        ...DEFAULTS,
        ...data,
        festival_campaign_name: data.festival_campaign_name ?? "",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Active (and not expired) coupons are selectable; a currently-linked coupon stays visible even if it lapsed.
  const couponOptions = useMemo(() => {
    const linked = new Set([values.promo_invoice_coupon_id, values.festival_coupon_id].filter(Boolean));
    return coupons
      .filter((c) => (c.status === "active" && !isExpired(c)) || linked.has(c.id))
      .map((c) => ({
        value: c.id,
        label: couponLabel(c),
        disabled: c.status !== "active" || isExpired(c),
      }));
  }, [coupons, values.promo_invoice_coupon_id, values.festival_coupon_id]);

  const validate = () => {
    const next = {};
    if (values.promo_invoice_enabled) {
      if (!values.promo_invoice_coupon_id) {
        next.promo_invoice_coupon_id = "Select a standard coupon to include in confirmation emails.";
      }
      if (values.festival_mode_enabled && !values.festival_coupon_id) {
        next.festival_coupon_id = "Select a festival coupon or turn Festival Holiday Mode off.";
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;

    setSaving(true);
    try {
      const res = await saveEmailCampaignSettings({
        promo_invoice_enabled: values.promo_invoice_enabled,
        promo_invoice_trigger: values.promo_invoice_trigger,
        promo_invoice_coupon_id: values.promo_invoice_coupon_id || null,
        festival_mode_enabled: values.festival_mode_enabled,
        festival_campaign_name: values.festival_campaign_name?.trim() || null,
        festival_coupon_id: values.festival_coupon_id || null,
      });

      if (res?.errors) {
        const fieldErrors = {};
        Object.entries(res.errors).forEach(([key, val]) => {
          if (key !== "message" && val?.help) fieldErrors[key] = val.help;
        });
        setErrors(fieldErrors);
        message.error(res.errors.message || "Could not save email campaign settings.");
        return;
      }

      const data = res?.data ?? {};
      setValues((prev) => ({
        ...prev,
        ...data,
        festival_campaign_name: data.festival_campaign_name ?? "",
      }));
      message.success("Email campaign settings saved. Changes apply to the next confirmation email.");
    } finally {
      setSaving(false);
    }
  };

  const fieldError = (key) =>
    errors[key] ? <p className="text-xs text-red-500 mt-1">{errors[key]}</p> : null;

  const campaignOn = values.promo_invoice_enabled;

  return (
    <div className={`p-4 md:p-6 border rounded-xl mb-6 ${card}`}>
      <div className="mb-4">
        <Typography.Title level={5} className={`!mb-0 ${text}`}>
          Email Invoice Bounce-Back Campaign
        </Typography.Title>
        <p className={`text-sm ${muted}`}>
          Add a return-guest discount code to booking confirmation emails.
        </p>
      </div>

      <Spin spinning={loading}>
        <div className="flex items-center gap-3 mb-4">
          <Switch
            checked={values.promo_invoice_enabled}
            onChange={(checked) => set({ promo_invoice_enabled: checked })}
          />
          <span className={text}>Include Return-Guest Discount in Confirmation Emails</span>
        </div>

        <div className={`grid gap-4 md:grid-cols-2 ${campaignOn ? "" : "opacity-60"}`}>
          <div>
            <label className={`block text-sm font-medium mb-1 ${text}`}>Send the code to</label>
            <Radio.Group
              disabled={!campaignOn}
              value={values.promo_invoice_trigger === "first_booking_only" ? "first_booking_only" : "all_bookings"}
              onChange={(e) => set({ promo_invoice_trigger: e.target.value })}
            >
              <Radio value="first_booking_only">First booking only</Radio>
              <Radio value="all_bookings">Every booking/order</Radio>
            </Radio.Group>
          </div>
          <div>
            <label className={`block text-sm font-medium mb-1 ${text}`}>Standard coupon</label>
            <Select
              className="w-full"
              disabled={!campaignOn}
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="Select an active coupon"
              status={errors.promo_invoice_coupon_id ? "error" : undefined}
              value={values.promo_invoice_coupon_id}
              onChange={(v) => set({ promo_invoice_coupon_id: v ?? null })}
              options={couponOptions}
            />
            {fieldError("promo_invoice_coupon_id")}
          </div>
        </div>

        <Divider orientation="left" className={dark ? "!border-gray-600 !text-gray-300" : ""}>
          Seasonal / Festival Campaign Override
        </Divider>

        <div className="flex items-center gap-3 mb-4">
          <Switch
            checked={values.festival_mode_enabled}
            disabled={!campaignOn}
            onChange={(checked) => set({ festival_mode_enabled: checked })}
          />
          <span className={text}>Enable Festival Holiday Mode</span>
        </div>

        <div className={`grid gap-4 md:grid-cols-2 ${campaignOn && values.festival_mode_enabled ? "" : "opacity-60"}`}>
          <div>
            <label className={`block text-sm font-medium mb-1 ${text}`}>Festival name</label>
            <Input
              maxLength={100}
              disabled={!campaignOn || !values.festival_mode_enabled}
              placeholder="Khmer New Year Festive Special"
              value={values.festival_campaign_name}
              onChange={(e) => set({ festival_campaign_name: e.target.value })}
            />
          </div>
          <div>
            <label className={`block text-sm font-medium mb-1 ${text}`}>Festival coupon</label>
            <Select
              className="w-full"
              disabled={!campaignOn || !values.festival_mode_enabled}
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="Select the festival coupon"
              status={errors.festival_coupon_id ? "error" : undefined}
              value={values.festival_coupon_id}
              onChange={(v) => set({ festival_coupon_id: v ?? null })}
              options={couponOptions}
            />
            {fieldError("festival_coupon_id")}
          </div>
        </div>

        {campaignOn && values.festival_mode_enabled ? (
          <Alert
            className="!mt-4"
            type="info"
            showIcon
            message="While Festival Holiday Mode is on and the festival coupon is active, it replaces the standard coupon in every email. If it expires or is deactivated, emails fall back to the standard coupon."
          />
        ) : null}

        <div className="mt-5 flex justify-end">
          <Button type="primary" loading={saving} onClick={handleSave}>
            Save campaign settings
          </Button>
        </div>
      </Spin>
    </div>
  );
}
