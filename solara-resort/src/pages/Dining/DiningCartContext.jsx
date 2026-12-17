import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getMenuItemById } from '../../data/diningData.js';
import { clampDiningQuantity } from './diningCartLimits.js';
import { useApp } from '../../context/AppContext.jsx';
import {
  CUSTOMER_SESSION_FLUSH_EVENT,
  diningCartStorageKey,
  readDiningCartFromStorage,
} from '../../util/diningCartStorage.js';
import { DINING_AUTH_GATE } from '../../util/customerAuthOptions.js';
import { clearFoodOrderRequestId } from '../../util/diningCheckout.js';
import {
  isChargeToRoomEligibleBooking,
  resolveBookingApiId,
} from '../../util/diningChargeToRoom.js';
import { DiningBranchSwitchDialog } from '../../components/dining/DiningBranchSwitchDialog.jsx';

const DiningCartContext = createContext(null);

const FULFILLMENT_STORAGE_KEY = 'dining_fulfillment';
const ROOM_NUMBER_STORAGE_KEY = 'dining_room_number';
const BOOKING_ID_STORAGE_KEY = 'dining_booking_id';

function readSession(key, fallback = '') {
  try {
    return sessionStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeSession(key, value) {
  try {
    if (value == null || value === '') {
      sessionStorage.removeItem(key);
    } else {
      sessionStorage.setItem(key, String(value));
    }
  } catch {
    // ignore
  }
}

function resolveItemBranchId(dish) {
  if (!dish) return null;
  const id = dish.branchId ?? dish.branch_id ?? dish.category?.branch_id ?? null;
  if (id == null || id === '') return null;
  const n = Number(id);
  return Number.isFinite(n) ? n : null;
}

function resolveItemBranchName(dish) {
  return dish?.branchName || dish?.branch?.name || '';
}

function resolveUserId(user) {
  if (!user) return null;
  const id = user.id ?? user.raw?.id ?? null;
  return id != null ? String(id) : null;
}

export function DiningCartProvider({ children }) {
  const [items, setItems] = useState([]);
  const [cartBranchId, setCartBranchId] = useState(null);
  const [cartBranchName, setCartBranchName] = useState('');
  const [isBranchSwitchModalOpen, setIsBranchSwitchModalOpen] = useState(false);
  const [pendingBranchSwitch, setPendingBranchSwitch] = useState(null);
  const [fulfillmentType, setFulfillmentTypeState] = useState(
    () => readSession(FULFILLMENT_STORAGE_KEY, 'dine_in') || 'dine_in'
  );
  const [roomNumber, setRoomNumberState] = useState(() => readSession(ROOM_NUMBER_STORAGE_KEY, ''));
  const [checkoutBookingId, setCheckoutBookingIdState] = useState(() =>
    readSession(BOOKING_ID_STORAGE_KEY, '')
  );
  const { user, ensureCustomerAuthenticated, t, bookings } = useApp();
  const userId = resolveUserId(user);
  const storageKey = diningCartStorageKey(userId);
  const loadedKeyRef = useRef(null);

  useEffect(() => {
    if (loadedKeyRef.current === storageKey) {
      return;
    }
    loadedKeyRef.current = storageKey;
    const stored = readDiningCartFromStorage(userId);
    setItems(stored.items);
    setCartBranchId(stored.branchId);
    setCartBranchName(stored.branchName || '');
  }, [storageKey, userId]);

  useEffect(() => {
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ branchId: cartBranchId, branchName: cartBranchName, items })
      );
    } catch {
      // ignore
    }
  }, [items, cartBranchId, cartBranchName, storageKey]);

  useEffect(() => {
    const onFlush = () => {
      loadedKeyRef.current = null;
      setItems([]);
      setCartBranchId(null);
      setCartBranchName('');
      setFulfillmentTypeState('dine_in');
      setRoomNumberState('');
      setCheckoutBookingIdState('');
      writeSession(FULFILLMENT_STORAGE_KEY, '');
      writeSession(ROOM_NUMBER_STORAGE_KEY, '');
      writeSession(BOOKING_ID_STORAGE_KEY, '');
      clearFoodOrderRequestId();
    };
    window.addEventListener(CUSTOMER_SESSION_FLUSH_EVENT, onFlush);
    return () => window.removeEventListener(CUSTOMER_SESSION_FLUSH_EVENT, onFlush);
  }, []);

  const activeStayBooking = useMemo(
    () => (bookings || []).find((b) => isChargeToRoomEligibleBooking(b)),
    [bookings]
  );

  useEffect(() => {
    if (!activeStayBooking) return;
    const apiId = resolveBookingApiId(activeStayBooking);
    if (apiId) {
      setCheckoutBookingIdState(String(apiId));
      writeSession(BOOKING_ID_STORAGE_KEY, String(apiId));
    }
    const room =
      activeStayBooking.roomNumber ??
      activeStayBooking.room_number ??
      activeStayBooking.rooms?.[0]?.room_number ??
      '';
    if (room) {
      setRoomNumberState(String(room));
      writeSession(ROOM_NUMBER_STORAGE_KEY, String(room));
    }
  }, [activeStayBooking]);

  const setFulfillmentType = useCallback((next) => {
    const value = next || 'dine_in';
    setFulfillmentTypeState(value);
    writeSession(FULFILLMENT_STORAGE_KEY, value);
  }, []);

  const setRoomNumber = useCallback((next) => {
    const value = next ?? '';
    setRoomNumberState(value);
    writeSession(ROOM_NUMBER_STORAGE_KEY, value);
  }, []);

  const setCheckoutBookingId = useCallback((next) => {
    const value = next ?? '';
    setCheckoutBookingIdState(value === '' ? '' : String(value));
    writeSession(BOOKING_ID_STORAGE_KEY, value === '' ? '' : String(value));
  }, []);

  const ensureAuthenticated = useCallback(() => {
    return ensureCustomerAuthenticated(DINING_AUTH_GATE);
  }, [ensureCustomerAuthenticated]);

  const executeAddToCart = useCallback(
    (dish, options = {}, { resetCart = false, branchIdOverride = null, branchNameOverride = '' } = {}) => {
      const itemBranchId = resolveItemBranchId(dish);
      const itemBranchName = resolveItemBranchName(dish);

      let nextBranchId = branchIdOverride ?? cartBranchId;
      let nextBranchName = branchNameOverride || cartBranchName;

      if (itemBranchId != null && (resetCart || items.length === 0 || cartBranchId == null)) {
        nextBranchId = itemBranchId;
        if (itemBranchName) nextBranchName = itemBranchName;
      }

      setCartBranchId(nextBranchId);
      setCartBranchName(nextBranchName);

      const addQty = clampDiningQuantity(options.quantity ?? 1);
      const branchIdForLine = itemBranchId ?? nextBranchId;
      const branchNameForLine = itemBranchName || nextBranchName;

      setItems((prev) => {
        const base = resetCart ? [] : prev;
        const existing = base.find((line) => String(line.id) === String(dish.id));
        if (existing) {
          return base.map((line) =>
            String(line.id) === String(dish.id)
              ? { ...line, quantity: clampDiningQuantity(line.quantity + addQty) }
              : line
          );
        }
        return [
          ...base,
          {
            id: dish.id,
            name: dish.name,
            image: dish.image,
            price: dish.price,
            quantity: addQty,
            branchId: branchIdForLine,
            branchName: branchNameForLine,
          },
        ];
      });
      return true;
    },
    [cartBranchId, cartBranchName, items.length]
  );

  const addToCart = useCallback(
    (dishOrId, options = {}) => {
      if (!ensureAuthenticated()) return false;

      const dish =
        dishOrId && typeof dishOrId === 'object'
          ? dishOrId
          : getMenuItemById(dishOrId);
      if (!dish?.id) return false;
      if (dish.isAvailable === false) return false;

      const itemBranchId = resolveItemBranchId(dish);
      const itemBranchName = resolveItemBranchName(dish);

      if (
        items.length > 0 &&
        cartBranchId != null &&
        itemBranchId != null &&
        cartBranchId !== itemBranchId
      ) {
        setPendingBranchSwitch({ dish, options, itemBranchName });
        setIsBranchSwitchModalOpen(true);
        return false;
      }

      return executeAddToCart(dish, options);
    },
    [ensureAuthenticated, items.length, cartBranchId, executeAddToCart]
  );

  const confirmBranchSwitch = useCallback(() => {
    if (!pendingBranchSwitch) return;
    const { dish, options } = pendingBranchSwitch;
    executeAddToCart(dish, options, { resetCart: true });
    setPendingBranchSwitch(null);
    setIsBranchSwitchModalOpen(false);
  }, [pendingBranchSwitch, executeAddToCart]);

  const cancelBranchSwitch = useCallback(() => {
    setPendingBranchSwitch(null);
    setIsBranchSwitchModalOpen(false);
  }, []);

  const increment = useCallback(
    (dishId) => {
      if (!ensureAuthenticated()) return;
      setItems((prev) =>
        prev.map((line) =>
          String(line.id) === String(dishId)
            ? { ...line, quantity: clampDiningQuantity(line.quantity + 1) }
            : line
        )
      );
    },
    [ensureAuthenticated]
  );

  const decrement = useCallback((dishId) => {
    setItems((prev) => {
      const next = prev
        .map((line) =>
          String(line.id) === String(dishId) ? { ...line, quantity: line.quantity - 1 } : line
        )
        .filter((line) => line.quantity > 0);
      if (next.length === 0) {
        setCartBranchId(null);
        setCartBranchName('');
      }
      return next;
    });
  }, []);

  const removeItem = useCallback((dishId) => {
    setItems((prev) => {
      const next = prev.filter((line) => String(line.id) !== String(dishId));
      if (next.length === 0) {
        setCartBranchId(null);
        setCartBranchName('');
      }
      return next;
    });
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
    setCartBranchId(null);
    setCartBranchName('');
  }, []);

  const clearCheckoutPaymentSession = useCallback(() => {
    try {
      sessionStorage.removeItem('solara-food-order-request-id');
    } catch {
      // ignore
    }
  }, []);

  const openAuthGate = useCallback(() => {
    ensureAuthenticated();
  }, [ensureAuthenticated]);

  const total = useMemo(
    () => items.reduce((sum, line) => sum + line.price * line.quantity, 0),
    [items]
  );

  const totalCount = useMemo(
    () => items.reduce((sum, line) => sum + line.quantity, 0),
    [items]
  );

  const value = useMemo(
    () => ({
      items,
      cartBranchId,
      cartBranchName,
      addToCart,
      increment,
      decrement,
      removeItem,
      clearCart,
      total,
      totalCount,
      fulfillmentType,
      setFulfillmentType,
      roomNumber,
      setRoomNumber,
      checkoutBookingId,
      setCheckoutBookingId,
      activeStayBooking,
      clearCheckoutPaymentSession,
      openAuthGate,
      ensureAuthenticated,
    }),
    [
      items,
      cartBranchId,
      cartBranchName,
      addToCart,
      increment,
      decrement,
      removeItem,
      clearCart,
      total,
      totalCount,
      fulfillmentType,
      setFulfillmentType,
      roomNumber,
      setRoomNumber,
      checkoutBookingId,
      setCheckoutBookingId,
      activeStayBooking,
      clearCheckoutPaymentSession,
      openAuthGate,
      ensureAuthenticated,
    ]
  );

  return (
    <DiningCartContext.Provider value={value}>
      {children}
      <DiningBranchSwitchDialog
        isOpen={isBranchSwitchModalOpen}
        onCancel={cancelBranchSwitch}
        onConfirm={confirmBranchSwitch}
        currentBranchName={cartBranchName}
        nextBranchName={pendingBranchSwitch?.itemBranchName || ''}
        t={t}
      />
    </DiningCartContext.Provider>
  );
}

export function useDiningCart() {
  const ctx = useContext(DiningCartContext);
  if (!ctx) {
    throw new Error('useDiningCart must be used within DiningCartProvider');
  }
  return ctx;
}
