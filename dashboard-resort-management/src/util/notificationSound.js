const LAST_NOTIFIED_KEY = "rms_notification_last_chime_at";

let audioCtx = null;

export function getLastNotifiedAt() {
  if (typeof window === "undefined") return 0;
  const raw = sessionStorage.getItem(LAST_NOTIFIED_KEY);
  const ts = raw ? Date.parse(raw) : 0;
  return Number.isFinite(ts) ? ts : 0;
}

export function markLastNotifiedAt(date = new Date()) {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(LAST_NOTIFIED_KEY, date.toISOString());
}

/**
 * Play chime only for unread items newer than the last chime timestamp.
 */
export function playChimeForNewItems(items, preferences) {
  if (preferences?.sound === false || preferences?.in_app === false) return false;
  const last = getLastNotifiedAt();
  const fresh = (items || []).filter((n) => {
    if (n.read) return false;
    if (!n.created_at) return false;
    const ts = Date.parse(n.created_at);
    return Number.isFinite(ts) && ts > last;
  });
  if (fresh.length === 0) return false;
  const played = playNotificationChime();
  if (played) {
    const newest = Math.max(...fresh.map((n) => Date.parse(n.created_at)));
    markLastNotifiedAt(new Date(newest));
  }
  return played;
}

/**
 * Plays a short two-tone chime using the Web Audio API (no audio asset required).
 * Fails silently when the browser blocks autoplay before a user gesture.
 */
export function playNotificationChime() {
  if (typeof window === "undefined") return false;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    audioCtx = audioCtx || new Ctx();
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }

    const start = audioCtx.currentTime;
    [
      { freq: 880, at: 0 },
      { freq: 1318.5, at: 0.14 },
    ].forEach(({ freq, at }) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start + at);
      gain.gain.exponentialRampToValueAtTime(0.18, start + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + at + 0.45);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(start + at);
      osc.stop(start + at + 0.5);
    });
    return true;
  } catch {
    return false;
  }
}
