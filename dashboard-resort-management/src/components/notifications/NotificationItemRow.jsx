import { memo } from "react";
import dayjs from "dayjs";
import { useNavigate } from "react-router-dom";
import { useDarkMode } from "../../util/DarkModeContext";
import { useNotificationStore } from "../../store/NotificationStore";
import { safeNotificationRoute } from "../../util/safeNotificationRoute";

const SEP = " \u00b7 ";
const EM_DASH = "\u2014";

const ACTION_STYLES = {
  created: "bg-emerald-500/15 text-emerald-500 border-emerald-500/30",
  confirmed: "bg-green-500/15 text-green-500 border-green-500/30",
  paid: "bg-blue-500/15 text-blue-500 border-blue-500/30",
  cancelled: "bg-rose-500/15 text-rose-500 border-rose-500/30",
  order_placed: "bg-orange-500/15 text-orange-500 border-orange-500/30",
  pending: "bg-amber-500/15 text-amber-500 border-amber-500/30",
};
const ACTION_FALLBACK = "bg-slate-500/15 text-slate-400 border-slate-500/30";

export function getInitials(name) {
  const words = String(name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "G";
  const letters = words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[words.length - 1][0];
  return letters.toUpperCase();
}

export function formatAmount(amount, currency = "USD") {
  const value = Number(amount);
  if (!Number.isFinite(value)) return "";
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(value);
  } catch {
    return `$${value.toFixed(2)}`;
  }
}

/**
 * One notification row, shared by the bell dropdown and the dashboard overview card.
 * Clicking marks the item read and navigates to its (allow-listed) destination.
 */
function NotificationItemRow({ item, darkMode, onAfterClick, compact = false }) {
  const ctxDark = useDarkMode();
  const dark = darkMode ?? ctxDark;
  const navigate = useNavigate();
  const markRead = useNotificationStore((s) => s.markRead);

  if (!item) return null;

  const action = String(item.action ?? "").toLowerCase();
  const detail = [item.booking_code, item.status ? String(item.status).replace(/_/g, " ") : null]
    .filter(Boolean)
    .join(SEP);
  const body = item.message || item.title;
  const hasAmount = item.amount !== null && item.amount !== undefined && Number(item.amount) > 0;

  const handleClick = () => {
    if (!item.read) markRead(item.id);
    const path = safeNotificationRoute(item);
    if (path) navigate(path);
    onAfterClick?.(item);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleClick();
        }
      }}
      className={`flex gap-3 border-b cursor-pointer transition-colors ${compact ? "px-4 py-3" : "p-4 rounded-[10px] border"} ${
        dark
          ? "border-slate-800 hover:bg-slate-800/60"
          : "border-slate-100 hover:bg-slate-50"
      } ${!item.read ? (dark ? "bg-amber-500/5" : "bg-amber-50/70") : ""}`}
    >
      {item.guest_avatar ? (
        <img
          src={item.guest_avatar}
          alt={item.guest_name}
          className="h-10 w-10 rounded-full object-cover border border-amber-500/20 shadow-sm shrink-0"
        />
      ) : (
        <div className="bg-gradient-to-br from-amber-500/20 to-amber-700/30 text-amber-300 font-serif font-bold text-xs flex items-center justify-center h-10 w-10 rounded-full border border-amber-500/30 shadow-sm shrink-0">
          {getInitials(item.guest_name)}
        </div>
      )}

      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span className={`text-sm font-semibold truncate ${dark ? "text-slate-100" : "text-slate-900"}`}>
              {item.guest_name}
            </span>
            <span
              className={`text-[10px] px-2 py-0.5 rounded-full border capitalize ${ACTION_STYLES[action] ?? ACTION_FALLBACK}`}
            >
              {action || "system"}
            </span>
            {item.branch_name && (
              <span className="text-[10px] bg-slate-800 text-slate-400 px-2 py-0.5 rounded">
                {item.branch_name}
              </span>
            )}
          </div>
          <span className={`text-[10px] whitespace-nowrap ${dark ? "text-slate-500" : "text-slate-400"}`}>
            {item.created_at ? dayjs(item.created_at).format("MMM D, HH:mm") : EM_DASH}
          </span>
        </div>

        {body && (
          <p className={`text-xs mt-1 truncate ${dark ? "text-slate-400" : "text-slate-500"}`}>{body}</p>
        )}

        <div className="flex items-center justify-between gap-2 mt-1">
          <span className={`text-[11px] truncate ${dark ? "text-slate-500" : "text-slate-400"}`}>
            {detail || EM_DASH}
          </span>
          <span className="flex items-center gap-2 shrink-0">
            {hasAmount && (
              <span className="text-xs font-semibold text-amber-500">
                {formatAmount(item.amount, item.currency)}
              </span>
            )}
            {!item.read && <span className="w-2 h-2 rounded-full bg-amber-500" aria-label="unread" />}
          </span>
        </div>
      </div>
    </div>
  );
}

export default memo(NotificationItemRow);
