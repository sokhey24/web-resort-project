const CART_KEY_PREFIX = 'solara-dining-cart';

export function diningCartStorageKey(userId) {
  return userId ? `${CART_KEY_PREFIX}:${userId}` : `${CART_KEY_PREFIX}:anonymous`;
}

export function readDiningCartFromStorage(userId) {
  try {
    const raw = sessionStorage.getItem(diningCartStorageKey(userId));
    if (!raw) return { branchId: null, branchName: '', items: [] };
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return { branchId: null, branchName: '', items: parsed };
    }
    if (parsed && typeof parsed === 'object') {
      return {
        branchId: parsed.branchId ?? null,
        branchName: parsed.branchName ?? '',
        items: Array.isArray(parsed.items) ? parsed.items : [],
      };
    }
    return { branchId: null, branchName: '', items: [] };
  } catch {
    return { branchId: null, branchName: '', items: [] };
  }
}

export function clearAllDiningCartSessionKeys() {
  try {
    const keys = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith(CART_KEY_PREFIX)) {
        keys.push(key);
      }
    }
    keys.forEach((key) => sessionStorage.removeItem(key));
    // Legacy single-key cart (pre user-scoping)
    sessionStorage.removeItem('solara-dining-cart');
  } catch {
    // ignore
  }
}

export const CUSTOMER_SESSION_FLUSH_EVENT = 'solara:customer-session-flush';
