import { useEffect, useRef, useState } from 'react';

/**
 * Keeps loading UI visible for at least `minMs` and avoids abrupt hide/show flicker
 * when API responses return very quickly.
 */
export function useSmoothLoadingGate(loading, { minMs = 500 } = {}) {
  const [visible, setVisible] = useState(Boolean(loading));
  const activeSinceRef = useRef(loading ? Date.now() : 0);

  useEffect(() => {
    if (loading) {
      activeSinceRef.current = Date.now();
      setVisible(true);
      return undefined;
    }

    const elapsed = Date.now() - activeSinceRef.current;
    const remaining = Math.max(0, minMs - elapsed);
    const timer = window.setTimeout(() => setVisible(false), remaining);
    return () => window.clearTimeout(timer);
  }, [loading, minMs]);

  return visible;
}