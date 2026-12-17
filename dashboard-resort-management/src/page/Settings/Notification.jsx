import { useEffect, useMemo, useState } from "react";
import { MdSave, MdNotificationsActive, MdVolumeUp } from "react-icons/md";
import { Button, Skeleton, message } from "antd";
import { useDarkMode } from "../../util/DarkModeContext";
import {
  useNotificationStore,
  DEFAULT_NOTIFICATION_PREFERENCES,
} from "../../store/NotificationStore";
import { playNotificationChime } from "../../util/notificationSound";

const CHANNELS = [
  {
    key: "in_app",
    label: "In-App Alerts",
    desc: "Bell icon notifications inside the dashboard. Disabling in-app alerts silences future dashboard notifications. Previous notifications remain in your archive.",
  },
  {
    key: "email",
    label: "Email Notifications",
    desc: "Instant emails for new bookings and daily digests",
  },
  {
    key: "sound",
    label: "Audio Chimes",
    desc: "Play a sound when a new notification arrives",
  },
];

const CATEGORIES = [
  { key: "bookings", label: "\u{1F3E8} Room Bookings & Check-ins", desc: "New, paid, confirmed and cancelled room bookings" },
  { key: "dining", label: "\u{1F37D}\uFE0F Restaurant & In-Room Dining", desc: "Food orders and table reservations" },
  { key: "activities", label: "\u{1F6A3} Activities & Resort Tours", desc: "Activity and tour booking requests" },
  { key: "inquiries", label: "\u{1F4AC} Guest Messages & Inquiries", desc: "Contact forms and guest messages" },
  { key: "system", label: "\u2699\uFE0F System, Security & Audit Logs", desc: "Operational alerts and security events" },
];

function Toggle({ checked, onChange, dark, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00]/50 ${
        checked ? "bg-[#FF6B00]" : dark ? "bg-gray-600" : "bg-gray-300"
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-4" : "translate-x-1"
        }`}
      />
    </button>
  );
}

export default function Notification() {
  const dark = useDarkMode();
  const preferences = useNotificationStore((s) => s.preferences);
  const isLoading = useNotificationStore((s) => s.isPreferencesLoading);
  const isSaving = useNotificationStore((s) => s.isPreferencesSaving);
  const fetchPreferences = useNotificationStore((s) => s.fetchPreferences);
  const savePreferences = useNotificationStore((s) => s.savePreferences);

  const [draft, setDraft] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);

  // Always load the persisted state from the database on mount.
  useEffect(() => {
    let cancelled = false;
    fetchPreferences().then((prefs) => {
      if (cancelled) return;
      setLoadFailed(!prefs);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchPreferences]);

  useEffect(() => {
    if (preferences) setDraft(preferences);
  }, [preferences]);

  const dirty = useMemo(
    () => Boolean(draft && preferences && JSON.stringify(draft) !== JSON.stringify(preferences)),
    [draft, preferences]
  );

  const setChannel = (key, value) => setDraft((d) => ({ ...d, [key]: value }));
  const setCategory = (key, value) =>
    setDraft((d) => ({ ...d, categories: { ...d.categories, [key]: value } }));

  const handleSave = async () => {
    if (!draft) return;
    const result = await savePreferences({
      email: Boolean(draft.email),
      in_app: Boolean(draft.in_app),
      sound: Boolean(draft.sound),
      categories: Object.fromEntries(
        Object.keys(DEFAULT_NOTIFICATION_PREFERENCES.categories).map((k) => [k, Boolean(draft.categories?.[k])])
      ),
    });
    if (result.ok) message.success("Notification settings saved!");
    else message.error(result.message);
  };

  const handleTestSound = () => {
    if (!playNotificationChime()) message.warning("Your browser blocked audio playback.");
  };

  const card = dark ? "bg-gray-800 border-gray-700" : "bg-white border-[#D9E2EC]";
  const titleCls = dark ? "text-gray-100" : "text-[#102A43]";
  const subText = dark ? "text-gray-400" : "text-[#829AB1]";
  const rowHover = dark ? "hover:bg-gray-700/30" : "hover:bg-[#F5F8FC]";
  const divider = dark ? "divide-gray-700" : "divide-gray-100";
  const headBorder = dark ? "border-gray-700" : "border-[#D9E2EC]";

  const renderRows = (items, valueOf, onChange) =>
    items.map((item) => (
      <div
        key={item.key}
        className={`px-6 py-3 flex items-center justify-between gap-4 transition-colors ${rowHover}`}
      >
        <div className="min-w-0">
          <p className={`text-sm font-medium ${titleCls}`}>{item.label}</p>
          <p className={`text-xs ${subText}`}>{item.desc}</p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {item.key === "sound" && (
            <Button size="small" icon={<MdVolumeUp size={14} />} onClick={handleTestSound}>
              Test Sound
            </Button>
          )}
          <Toggle
            checked={Boolean(valueOf(item.key))}
            onChange={(v) => onChange(item.key, v)}
            dark={dark}
            label={item.label}
          />
        </div>
      </div>
    ));

  const showSkeleton = !draft && isLoading;

  return (
    <div
      className={`min-h-full rounded-xl p-4 transition-colors duration-200 ${dark ? "bg-gray-900" : "bg-[#F5F8FC]"}`}
      style={{ fontFamily: "Inter, Poppins, sans-serif" }}
    >
      <div className="flex items-center justify-between mb-5">
        <h2 className={`text-[26px] font-bold ${titleCls}`}>Notification Settings</h2>
        <Button
          type="primary"
          loading={isSaving}
          disabled={!draft || !dirty}
          onClick={handleSave}
          icon={<MdSave size={14} />}
          className="!bg-[#FF6B00] !border-[#FF6B00] hover:!bg-[#e05e00]"
        >
          {isSaving ? "Saving\u2026" : "Save Settings"}
        </Button>
      </div>

      {loadFailed && !draft && (
        <div className={`mb-4 rounded-lg border px-4 py-3 text-sm ${card} ${titleCls}`}>
          Could not load your saved preferences.{" "}
          <button
            type="button"
            className="text-[#FF6B00] font-semibold hover:underline"
            onClick={() => {
              setLoadFailed(false);
              fetchPreferences().then((p) => setLoadFailed(!p));
            }}
          >
            Retry
          </button>
        </div>
      )}

      {showSkeleton ? (
        <div className="space-y-5" aria-busy="true">
          {[3, 5].map((rows, i) => (
            <div key={i} className={`rounded-xl border shadow-sm p-6 ${card}`}>
              <Skeleton active title={{ width: "30%" }} paragraph={{ rows }} />
            </div>
          ))}
        </div>
      ) : (
        draft && (
          <div className="space-y-5">
            <div className={`rounded-xl border shadow-sm overflow-hidden ${card}`}>
              <div className={`px-6 py-4 border-b flex items-center gap-2 ${headBorder}`}>
                <span className="text-blue-500">
                  <MdNotificationsActive size={14} />
                </span>
                <span className={`text-sm font-semibold ${titleCls}`}>Delivery Channels</span>
              </div>
              <div className={`divide-y ${divider}`}>{renderRows(CHANNELS, (k) => draft[k], setChannel)}</div>
            </div>

            <div className={`rounded-xl border shadow-sm overflow-hidden ${card}`}>
              <div className={`px-6 py-4 border-b flex items-center gap-2 ${headBorder}`}>
                <span className={`text-sm font-semibold ${titleCls}`}>Functional Areas</span>
              </div>
              <div className={`divide-y ${divider}`}>
                {renderRows(CATEGORIES, (k) => draft.categories?.[k], setCategory)}
              </div>
            </div>
          </div>
        )
      )}
    </div>
  );
}
