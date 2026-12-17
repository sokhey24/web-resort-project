import { useCallback, useEffect, useRef, useState } from "react";
import { message } from "antd";
import { fetchGeneralSettings } from "../util/request";
import {
  cacheIdleTimeoutMinutes,
  getIdleTimeoutMs,
  logoutDueToIdle,
  isAuthenticated,
} from "../util/auth";

const IDLE_EVENTS = ["mousemove", "keydown", "mousedown", "touchstart", "scroll"];
const WARN_BEFORE_MS = 60_000;
const POLL_MS = 1000;
const ACTIVITY_DEBOUNCE_MS = 400;

/**
 * Client-side idle logout for unattended staff terminals.
 * @param {object} options
 * @param {boolean} [options.enabled=true]
 * @param {number} [options.timeoutMs] — override idle duration (ms)
 * @param {boolean} [options.warn=true] — toast 60s before logout
 */
export default function useIdleTimer({ enabled = true, timeoutMs, warn = true } = {}) {
  const [resolvedTimeoutMs, setResolvedTimeoutMs] = useState(
    () => timeoutMs ?? getIdleTimeoutMs()
  );
  const lastActiveRef = useRef(Date.now());
  const warnedRef = useRef(false);
  const logoutFiredRef = useRef(false);
  const debounceRef = useRef(null);

  useEffect(() => {
    if (timeoutMs != null) {
      setResolvedTimeoutMs(timeoutMs);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetchGeneralSettings();
        if (cancelled || res?.errors) return;
        const row = res?.data ?? res;
        const minutes = Number(row?.session_timeout);
        if (Number.isFinite(minutes) && minutes >= 5) {
          cacheIdleTimeoutMinutes(minutes);
          setResolvedTimeoutMs(minutes * 60 * 1000);
        }
      } catch {
        // keep default / cached
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [timeoutMs]);

  const recordActivity = useCallback(() => {
    if (logoutFiredRef.current) return;
    if (debounceRef.current) return;
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null;
      lastActiveRef.current = Date.now();
      warnedRef.current = false;
    }, ACTIVITY_DEBOUNCE_MS);
  }, []);

  useEffect(() => {
    if (!enabled || !resolvedTimeoutMs) return undefined;

    const onEvent = () => recordActivity();
    IDLE_EVENTS.forEach((ev) => window.addEventListener(ev, onEvent, { passive: true }));

    return () => {
      IDLE_EVENTS.forEach((ev) => window.removeEventListener(ev, onEvent));
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [enabled, resolvedTimeoutMs, recordActivity]);

  useEffect(() => {
    if (!enabled || !resolvedTimeoutMs) return undefined;

    lastActiveRef.current = Date.now();
    warnedRef.current = false;
    logoutFiredRef.current = false;

    const warnAt = Math.max(0, resolvedTimeoutMs - WARN_BEFORE_MS);

    const tick = () => {
      if (logoutFiredRef.current) return;
      if (!isAuthenticated()) return;

      const idleMs = Date.now() - lastActiveRef.current;

      if (idleMs >= resolvedTimeoutMs) {
        logoutFiredRef.current = true;
        message.destroy("idle-warn");
        logoutDueToIdle();
        return;
      }

      if (warn && warnAt > 0 && idleMs >= warnAt && !warnedRef.current) {
        warnedRef.current = true;
        const secondsLeft = Math.max(1, Math.ceil((resolvedTimeoutMs - idleMs) / 1000));
        message.warning({
          key: "idle-warn",
          content: `Session will expire in ${secondsLeft} seconds due to inactivity.`,
          duration: 8,
        });
      }
    };

    const id = window.setInterval(tick, POLL_MS);
    return () => {
      clearInterval(id);
      message.destroy("idle-warn");
    };
  }, [enabled, resolvedTimeoutMs, warn]);

  return { timeoutMs: resolvedTimeoutMs, ping: recordActivity };
}