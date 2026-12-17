import { useEffect, useState } from 'react';

const settledSources = new Set();

/**
 * Resolves once `src` has loaded, failed, or `timeoutMs` elapsed — never blocks indefinitely.
 * Returns true immediately when there is no source or it was already preloaded this session.
 */
export function useImagePreload(src, { timeoutMs = 2800 } = {}) {
  const [settledSrc, setSettledSrc] = useState(() => (!src || settledSources.has(src) ? src : null));

  useEffect(() => {
    if (!src || settledSources.has(src)) {
      setSettledSrc(src);
      return undefined;
    }

    let done = false;
    const settle = () => {
      if (done) return;
      done = true;
      settledSources.add(src);
      setSettledSrc(src);
    };

    const img = new Image();
    img.onload = settle;
    img.onerror = settle;
    img.src = src;
    const timer = window.setTimeout(settle, timeoutMs);

    return () => {
      done = true;
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
    };
  }, [src, timeoutMs]);

  return !src || settledSrc === src;
}
