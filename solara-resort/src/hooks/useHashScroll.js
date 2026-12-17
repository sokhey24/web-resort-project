import { useCallback, useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Smooth-scroll to in-page anchors when the route hash matches (cross-page deep links).
 * @param {string[]} [allowedIds] — when set, only these element ids trigger scroll
 */
export function useHashScroll(allowedIds) {
  const { hash } = useLocation();

  const scrollToId = useCallback(
    (explicitId) => {
      const id =
        typeof explicitId === 'string' && explicitId
          ? explicitId
          : Array.isArray(allowedIds) && allowedIds.length === 1
            ? allowedIds[0]
            : null;
      if (!id) return;
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [allowedIds]
  );

  useEffect(() => {
    if (!hash) return undefined;
    const id = hash.replace(/^#/, '');
    if (allowedIds?.length && !allowedIds.includes(id)) return undefined;

    let cancelled = false;
    const run = () => {
      if (!cancelled) scrollToId(id);
    };
    const raf = requestAnimationFrame(() => requestAnimationFrame(run));
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [hash, allowedIds, scrollToId]);

  return scrollToId;
}
