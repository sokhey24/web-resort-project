import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { useMotionPresets } from '../../motion/useMotionPresets.js';
import { StaggerItem } from '../../components/motion/StaggerItem.jsx';
import {
  User,
  Calendar,
  Bell,
  Settings,
  Sparkles,
  CheckCircle2,
  Clock,
  LogOut,
  Heart,
  MapPin,
  Camera,
  Loader2,
  ShoppingBag,
  MessageSquare,
} from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { SignOutConfirmDialog } from '../../components/auth/SignOutConfirmDialog.jsx';
import { FavoriteButton } from '../../components/catalog/FavoriteButton.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { useFavoriteCatalog } from '../../hooks/useFavoriteCatalog.js';
import { getFavoriteDishesByIds } from '../../data/diningData.js';
import { useDiningMenu } from '../../hooks/useDiningMenu.js';
import { ROUTES } from '../../config/routes.js';
import { MARKETING_IMAGES } from '../../constants/marketingImages.js';
import { formatCurrency } from '../../util/currency.js';
import { resolveStorageUrl } from '../../util/media.js';
import { bookingNeedsPayment } from '../../util/mapBooking.js';
import { pickUpcomingBooking } from '../../util/bookingNotifications.js';
import { paginateItems } from '../../util/paginateList.js';
import { formatNights } from '../../util/formatters.js';
import { ListPagination } from '../../components/ui/ListPagination.jsx';
import { ReviewFormModal } from '../../components/reviews/ReviewFormModal.jsx';
import { DishReviewFormModal } from '../../components/reviews/DishReviewFormModal.jsx';
import { AccountMessageCard } from '../../components/account/AccountMessageCard.jsx';
import { useMyGuestReviews } from '../../hooks/useMyGuestReviews.js';
import { deleteGuestReview, deleteMyDishReview } from '../../services/api/reviewsApi.js';
import { useGuestMessages } from '../../hooks/useGuestMessages.js';
import { getApiErrorMessage } from '../../services/api/errors.js';
import GuestLiveBill from '../../components/account/GuestLiveBill.jsx';
import { RescheduleBookingModal } from '../../components/booking/RescheduleBookingModal.jsx';
import {
  CardlistSummaryOrder,
  DINING_CART_OPEN_EVENT,
} from '../Dining/CardlistSummaryOrder.jsx';
import { useGuestFoodOrders } from '../../hooks/useGuestFoodOrders.js';
import { useDiningCart } from '../Dining/useDiningCart.js';
import { useDiningCheckout } from '../../hooks/useDiningCheckout.js';
import { SITE_PAGE_TOP_STYLE } from '../../util/layoutMetrics.js';
import { PageDataGate } from '../../components/common/PageDataGate.jsx';
import { useDocumentMeta } from '../../hooks/useDocumentMeta.js';
import { formatMemberSinceDate, formatOrderDate } from '../../util/accountLocale.js';

const BOOKING_ROOM_IMAGE_FALLBACK = MARKETING_IMAGES.villa;

function bookingRoomImageSrc(roomImage) {
  return roomImage || BOOKING_ROOM_IMAGE_FALLBACK;
}

function userAvatarSrc(avatar) {
  if (!avatar) return null;
  return resolveStorageUrl(avatar) || avatar;
}

function guestHasStoredProfilePhoto(user) {
  return Boolean(user?.raw?.profile_image);
}

const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
const AVATAR_ACCEPT = 'image/jpeg,image/jpg,image/png';

function validateAvatarFile(file, t) {
  if (!file) return null;
  const type = (file.type || '').toLowerCase();
  if (!['image/jpeg', 'image/jpg', 'image/png'].includes(type)) {
    return t('account.profilePhotoInvalidType', 'Please choose a JPG or PNG image.');
  }
  if (file.size > AVATAR_MAX_BYTES) {
    return t('account.profilePhotoTooLarge', 'Image must be 2 MB or smaller.');
  }
  return null;
}

function bookingStatusBadgeClass(status) {
  switch (status) {
    case 'confirmed':
    case 'checked_in':
      return 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30';
    case 'completed':
      return 'bg-surface-elevated text-text border border-border';
    case 'cancelled':
      return 'bg-rose-500/15 text-rose-400 border border-rose-500/30';
    case 'pending':
      return 'bg-amber-500/15 text-amber-300 border border-amber-500/30';
    default:
      return 'bg-surface-elevated text-muted border border-border';
  }
}

function canGuestRescheduleOnline(booking) {
  return booking && ['pending', 'confirmed'].includes(booking.status);
}

function foodOrderStatusBadgeClass(status) {
  switch (status) {
    case 'completed':
    case 'served':
    case 'paid':
      return 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30';
    case 'preparing':
    case 'ready':
      return 'bg-amber-500/15 text-amber-300 border border-amber-500/30';
    case 'cancelled':
      return 'bg-rose-500/15 text-rose-400 border border-rose-500/30';
    default:
      return 'bg-surface-elevated text-muted border border-border';
  }
}

function DiningOrderLineRow({
  line,
  currency,
  imageSrc,
  fallbackImage,
  t,
  orderStatus,
  showDishLink = false,
}) {
  const unitPrice = Number(line.unitPrice ?? line.price ?? 0);
  const quantity = Number(line.quantity) || 1;
  const lineTotal = unitPrice * quantity;
  const menuItemId = line.menuItemId ?? line.id;
  const reviewableStatuses = ['paid', 'completed', 'served', 'preparing', 'ready'];
  const canLink =
    showDishLink && menuItemId != null && String(menuItemId).trim() !== '';
  const dishLinkLabel = reviewableStatuses.includes(orderStatus)
    ? t('account.viewAndReview', 'View & Review')
    : t('dining.viewDish', 'View dish');

  return (
    <li className="flex gap-3 p-2.5 rounded-lg border border-border/80 bg-bg/50">
      <img
        src={imageSrc || fallbackImage}
        alt=""
        className="w-14 h-14 rounded-md object-cover shrink-0 border border-border bg-surface"
        onError={(e) => {
          e.currentTarget.onerror = null;
          e.currentTarget.src = fallbackImage;
        }}
      />
      <div className="flex-1 min-w-0 space-y-1.5">
        <p className="text-xs font-serif font-bold text-text line-clamp-2 leading-snug">{line.name}</p>
        <p className="text-[11px] text-muted tabular-nums">
          {formatCurrency(unitPrice, currency)}
          <span className="text-muted/80"> / {quantity > 1 ? 'ea.' : 'item'}</span>
        </p>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-text-secondary tabular-nums">
            × {quantity}
          </span>
          <span className="font-semibold text-gold tabular-nums">{formatCurrency(lineTotal, currency)}</span>
        </div>
        {canLink && (
          <Link
            to={ROUTES.menuDetail(menuItemId)}
            className="inline-block text-[11px] font-medium text-gold hover:underline"
          >
            {dishLinkLabel}
          </Link>
        )}
      </div>
    </li>
  );
}

function bookingStatusLabel(status, t) {
  return t(`account.statusLabel.${status}`, status);
}

export const AccountPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    user,
    logout,
    bookings,
    bookingsLoading,
    bookingsError,
    cancelBooking,
    notifications,
    markNotificationRead,
    unreadCount,
    currency,
    toggleCurrency,
    theme,
    toggleTheme,
    language,
    setLanguage,
    updateUser,
    saveCustomerProfile,
    uploadCustomerAvatar,
    removeCustomerAvatar,
    changeCustomerPassword,
    t,
    addToast,
    refreshMyBookings,
    favorites,
    localize,
  } = useApp();

  useDocumentMeta({
    title: t('nav.account', 'Account Dashboard'),
    description: t('account.dashboard', 'Dashboard'),
    canonicalPath: `${location.pathname}${location.search}`,
    noindex: true,
  });

  const { reduced, fadeUp, transition, duration } = useMotionPresets();
  const tabPanelMotion = {
    ...fadeUp(8),
    transition: transition(duration.page),
  };

  const path = location.pathname;
  let currentTab = 'dashboard';
  if (path.includes('/bookings')) currentTab = 'bookings';
  else if (path.includes('/notifications')) currentTab = 'notifications';
  else if (path.includes('/settings')) currentTab = 'settings';
  else if (path.includes('/favorites')) currentTab = 'favorites';
  else if (path.includes('/orders')) currentTab = 'orders';
  else if (path.includes('/messages')) currentTab = 'messages';

  const favoriteResortIds = favorites?.resorts ?? [];
  const favoriteRoomIds = favorites?.rooms ?? [];
  const favoriteDishIds = favorites?.dishes ?? [];
  const favoritesTotal =
    favoriteResortIds.length + favoriteRoomIds.length + favoriteDishIds.length;

  const { menuItems: liveMenuItems } = useDiningMenu();

  const {
    items: diningCartItems,
    increment: incrementDiningCart,
    decrement: decrementDiningCart,
    removeItem: removeDiningCartItem,
    clearCart: clearDiningCart,
    total: diningCartTotal,
    totalCount: diningCartCount,
  } = useDiningCart();

  const {
    checkoutLoading: diningCheckoutLoading,
    handleCheckoutConfirm: handleDiningCheckoutConfirm,
    activeBooking: diningActiveBooking,
  } = useDiningCheckout({
    cartItems: diningCartItems,
    clearCart: clearDiningCart,
    addToast,
    t,
    user,
    bookings,
  });

  const {
    orders: diningOrderHistory,
    loading: diningOrdersLoading,
    error: diningOrdersError,
  } = useGuestFoodOrders(user);

  const openFloatingDiningCart = () => {
    window.dispatchEvent(new CustomEvent(DINING_CART_OPEN_EVENT));
  };

  const menuImageById = useMemo(() => {
    const map = new Map();
    for (const dish of liveMenuItems) {
      if (dish?.id != null && dish.image) {
        map.set(String(dish.id), dish.image);
      }
    }
    return map;
  }, [liveMenuItems]);

  const diningLineImage = useCallback(
    (line) => {
      if (line?.image) return line.image;
      const id = line?.menuItemId ?? line?.id;
      if (id != null) {
        return menuImageById.get(String(id)) ?? BOOKING_ROOM_IMAGE_FALLBACK;
      }
      return MARKETING_IMAGES.dining ?? BOOKING_ROOM_IMAGE_FALLBACK;
    },
    [menuImageById]
  );

  const favoriteDishes = useMemo(
    () => getFavoriteDishesByIds(favoriteDishIds, liveMenuItems),
    [favoriteDishIds, liveMenuItems]
  );

  const {
    resorts: favoriteResorts,
    rooms: favoriteRooms,
    loading: favoritesLoading,
  } = useFavoriteCatalog(favoriteResortIds, favoriteRoomIds);

  const favoritePreviewEntries = useMemo(() => {
    const entries = [];
    favoriteResorts.slice(0, 2).forEach((item) => entries.push({ type: 'resort', item }));
    favoriteRooms.slice(0, 2).forEach((item) => entries.push({ type: 'room', item }));
    favoriteDishes.slice(0, 2).forEach((item) => entries.push({ type: 'dish', item }));
    return entries.slice(0, 4);
  }, [favoriteResorts, favoriteRooms, favoriteDishes]);

  const memberSinceDate = useMemo(() => {
    const raw = user?.raw?.created_at || user?.created_at;
    return formatMemberSinceDate(raw, language);
  }, [user?.raw?.created_at, user?.created_at, language]);

  const loyaltyTierLabel = user?.memberTier ?? null;
  const loyaltyPoints = typeof user?.points === 'number' ? user.points : null;
  const loyaltyTarget =
    typeof user?.pointsTarget === 'number' && user.pointsTarget > 0 ? user.pointsTarget : null;
  const loyaltyProgressPercent =
    loyaltyPoints !== null && loyaltyTarget !== null
      ? Math.min(100, Math.round((loyaltyPoints / loyaltyTarget) * 100))
      : null;
  const loyaltyPointsRemaining =
    loyaltyPoints !== null && loyaltyTarget !== null && loyaltyTarget > loyaltyPoints
      ? loyaltyTarget - loyaltyPoints
      : null;
  const hasLoyaltyData =
    loyaltyTierLabel || loyaltyPoints !== null || loyaltyTarget !== null;

  const uniqueDestinations = new Set(
    (bookings || [])
      .map((b) => b.branchName || b.branchId || b.resortName || b.resortId)
      .filter(Boolean)
  ).size;

  const [bookingFilter, setBookingFilter] = useState('all');
  const [bookingsPage, setBookingsPage] = useState(1);
  const [notificationsPage, setNotificationsPage] = useState(1);
  const [diningOrdersPage, setDiningOrdersPage] = useState(1);
  const [selectedBookingForDetail, setSelectedBookingForDetail] = useState(null);
  const [bookingForReview, setBookingForReview] = useState(null);
  const [editingReview, setEditingReview] = useState(null);
  const [editingDishMessage, setEditingDishMessage] = useState(null);
  const [messagesCategory, setMessagesCategory] = useState('all');
  const [messagesPage, setMessagesPage] = useState(1);
  const [deletingMessageId, setDeletingMessageId] = useState(null);
  const { reload: reloadMyGuestReviews } = useMyGuestReviews(
    { per_page: 20 },
    { enabled: Boolean(user) }
  );

  const {
    messages: guestMessages,
    counts: messageCounts,
    pagination: messagesPagination,
    loading: messagesLoading,
    error: messagesError,
    reload: reloadMessages,
    invalidate: invalidateMessages,
  } = useGuestMessages({
    user,
    category: messagesCategory,
    page: messagesPage,
    perPage: 10,
    enabled: Boolean(user),
  });

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileFieldErrors, setProfileFieldErrors] = useState({});
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState(null);
  const avatarInputRef = useRef(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordFieldErrors, setPasswordFieldErrors] = useState({});
  const [paymentNavigatingId, setPaymentNavigatingId] = useState(null);
  const [rescheduleBooking, setRescheduleBooking] = useState(null);

  useEffect(() => {
    refreshMyBookings();
  }, [refreshMyBookings, location.pathname]);

  useEffect(() => {
    setPaymentNavigatingId(null);
  }, [location.pathname]);

  const filteredBookings = useMemo(
    () =>
      bookingFilter === 'all'
        ? bookings
        : bookingFilter === 'unpaid'
          ? bookings.filter((b) => bookingNeedsPayment(b))
          : bookings.filter((b) => b.status === bookingFilter),
    [bookings, bookingFilter]
  );

  const paginatedBookings = useMemo(
    () => paginateItems(filteredBookings, bookingsPage),
    [filteredBookings, bookingsPage]
  );

  const paginatedNotifications = useMemo(
    () => paginateItems(notifications, notificationsPage),
    [notifications, notificationsPage]
  );

  const paginatedDiningOrders = useMemo(
    () => paginateItems(diningOrderHistory, diningOrdersPage),
    [diningOrderHistory, diningOrdersPage]
  );

  useEffect(() => {
    setBookingsPage(1);
  }, [bookingFilter]);

  useEffect(() => {
    setDiningOrdersPage(1);
  }, [diningOrderHistory.length]);

  useEffect(() => {
    if (currentTab === 'orders') return;
    setDiningOrdersPage(1);
  }, [currentTab]);

  useEffect(() => {
    if (bookingsPage > paginatedBookings.totalPages) {
      setBookingsPage(paginatedBookings.totalPages);
    }
  }, [bookingsPage, paginatedBookings.totalPages]);

  useEffect(() => {
    if (notificationsPage > paginatedNotifications.totalPages) {
      setNotificationsPage(paginatedNotifications.totalPages);
    }
  }, [notificationsPage, paginatedNotifications.totalPages]);

  useEffect(() => {
    if (diningOrdersPage > paginatedDiningOrders.totalPages) {
      setDiningOrdersPage(paginatedDiningOrders.totalPages);
    }
  }, [diningOrdersPage, paginatedDiningOrders.totalPages]);

  useEffect(() => {
    setNotificationsPage(1);
  }, [currentTab]);

  const goToCompletePayment = (booking) => {
    const apiId = booking?.apiId;
    if (!apiId || paymentNavigatingId != null || !bookingNeedsPayment(booking)) return;
    setPaymentNavigatingId(apiId);
    navigate(`/payment?bookingId=${apiId}`);
  };

  useEffect(() => {
    return () => {
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    };
  }, [avatarPreview]);

  useEffect(() => {
    if (!user?.id) return;
    setName(user.name || '');
    setPhone(user.phone || '');
    setSelectedBookingForDetail(null);
    setBookingFilter('all');
    setProfileFieldErrors({});
    setPasswordFieldErrors({});
    setPasswordError('');
    setCurrentPassword('');
    setNewPassword('');
    setNewPasswordConfirm('');
  }, [user?.id, user?.name, user?.phone]);

  const displayAvatarUrl = avatarPreview || userAvatarSrc(user?.avatar);

  const handleAvatarImgError = (e) => {
    e.currentTarget.onerror = null;
    const label = encodeURIComponent(user?.name || 'Guest');
    e.currentTarget.src = `https://ui-avatars.com/api/?name=${label}&background=d4af37&color=1a1a1a&size=128`;
  };

  const openAvatarPicker = () => {
    if (!avatarUploading) avatarInputRef.current?.click();
  };

  const handleAvatarFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validationError = validateAvatarFile(file, t);
    if (validationError) {
      addToast(validationError, 'error');
      return;
    }

    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    const previewUrl = URL.createObjectURL(file);
    setAvatarPreview(previewUrl);
    setAvatarUploading(true);

    const result = await uploadCustomerAvatar(file);
    setAvatarUploading(false);

    if (!result.ok) {
      URL.revokeObjectURL(previewUrl);
      setAvatarPreview(null);
      if (result.error) addToast(result.error, 'error');
      return;
    }

    URL.revokeObjectURL(previewUrl);
    setAvatarPreview(null);
  };

  const handleRemoveProfilePhoto = async () => {
    if (!guestHasStoredProfilePhoto(user) || avatarUploading) return;
    setAvatarUploading(true);
    const result = await removeCustomerAvatar();
    setAvatarUploading(false);
    if (!result.ok) {
      if (result.error) addToast(result.error, 'error');
      return;
    }
    if (avatarPreview) {
      URL.revokeObjectURL(avatarPreview);
      setAvatarPreview(null);
    }
  };

  const hasStoredProfilePhoto = guestHasStoredProfilePhoto(user);

  const handleEditMessage = useCallback((item) => {
    if (item.kind === 'stay_review') {
      setEditingReview({
        id: item.source_id,
        rating: item.rating,
        title: item.title,
        comment: item.body,
        roomLabel: item.meta?.room_label,
      });
      return;
    }
    if (item.kind === 'dish_review') {
      setEditingDishMessage({
        review: {
          id: item.source_id,
          rating: item.rating,
          title: item.title,
          comment: item.body,
        },
        dish: { name: item.meta?.menu_item_name || item.context_label },
        dishId: item.meta?.menu_item_id,
      });
    }
  }, []);

  const handleDeleteMessage = useCallback(
    async (item) => {
      if (item.kind !== 'stay_review' && item.kind !== 'dish_review') return;

      let confirmMsg = t('account.deleteReviewConfirm', 'Delete this review?');
      if (item.kind === 'dish_review' && item.status === 'approved') {
        confirmMsg = t(
          'account.deletePublishedDishReviewConfirm',
          'Delete this published review? It will remove your rating from the dish on the menu.'
        );
      }
      if (!window.confirm(confirmMsg)) return;

      setDeletingMessageId(item.id);
      try {
        if (item.kind === 'stay_review') {
          await deleteGuestReview(item.source_id);
          await reloadMyGuestReviews();
          await refreshMyBookings();
        } else {
          await deleteMyDishReview(item.source_id);
        }
        addToast(t('account.reviewDeleted', 'Review removed.'), 'info');
        invalidateMessages();
        await reloadMessages();
      } catch (err) {
        addToast(
          getApiErrorMessage(err, t('account.reviewDeleteFailed', 'Unable to delete review.')),
          'error'
        );
      } finally {
        setDeletingMessageId(null);
      }
    },
    [
      t,
      addToast,
      reloadMyGuestReviews,
      refreshMyBookings,
      invalidateMessages,
      reloadMessages,
    ]
  );

  if (!user) {
    return (
      <div
        className="min-h-screen pb-16 flex flex-col items-center justify-center px-4 bg-bg text-center"
        style={SITE_PAGE_TOP_STYLE}
      >
        <h2 className="text-2xl font-serif font-bold text-text mb-2">
          {t('account.signInRequiredTitle', 'Resident Portal Sign In Required')}
        </h2>
        <p className="text-xs text-muted mb-6">
          {t('account.signInRequiredDesc', 'Please sign in to access your sanctuary reservations and member tier privileges.')}
        </p>
        <Button variant="gold" size="md" onClick={() => navigate('/login?next=/account')}>
          {t('nav.signIn', 'Sign In to Portal')}
        </Button>
      </div>
    );
  }

  const unpaidBookingsCount = bookings.filter((b) => bookingNeedsPayment(b)).length;
  const upcomingBooking = pickUpcomingBooking(bookings);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setProfileSaving(true);
    setProfileFieldErrors({});
    const result = await saveCustomerProfile({ name, phone });
    setProfileSaving(false);
    if (!result.ok) {
      setProfileFieldErrors(result.fieldErrors || {});
      if (result.error) addToast(result.error, 'error');
      return;
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordSaving(true);
    setPasswordError('');
    setPasswordFieldErrors({});
    const result = await changeCustomerPassword({
      current_password: currentPassword,
      password: newPassword,
      password_confirmation: newPasswordConfirm,
    });
    setPasswordSaving(false);
    if (!result.ok) {
      setPasswordFieldErrors(result.fieldErrors || {});
      setPasswordError(result.error || 'Unable to change password.');
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setNewPasswordConfirm('');
  };

  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOutConfirm = async () => {
    setSigningOut(true);
    await logout();
    setSigningOut(false);
    setSignOutConfirmOpen(false);
    navigate('/', { replace: true });
  };

  return (
    <PageDataGate
      loading={(bookingsLoading && bookings.length === 0 && !bookingsError) || diningOrdersLoading}
      message={t('account.loadingDashboard', 'Opening your guest dashboard…')}
    >
    <div className="w-full min-h-screen min-w-0 overflow-x-hidden pb-page-safe bg-bg relative" style={SITE_PAGE_TOP_STYLE}>
      <CardlistSummaryOrder
        items={diningCartItems}
        currency={currency}
        t={t}
        onIncrement={incrementDiningCart}
        onDecrement={decrementDiningCart}
        onRemove={removeDiningCartItem}
        onCheckoutConfirm={handleDiningCheckoutConfirm}
        onCartClear={clearDiningCart}
        checkoutLoading={diningCheckoutLoading}
        total={diningCartTotal}
        totalCount={diningCartCount}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* User Card */}
        <div className="bg-surface border border-border p-6 sm:p-8 rounded-[var(--radius-card)] shadow-lg mb-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('/account/settings')}
              className="relative shrink-0 rounded-full group cursor-pointer"
              aria-label={t('account.changePhoto', 'Change photo')}
            >
              <img
                src={displayAvatarUrl}
                alt={user.name}
                className="w-16 h-16 rounded-full object-cover border-2 border-gold shadow-md"
                onError={handleAvatarImgError}
              />
              {avatarUploading && (
                <span className="absolute inset-0 rounded-full bg-slate-950/55 flex items-center justify-center">
                  <Loader2 className="w-5 h-5 text-gold animate-spin" aria-hidden />
                </span>
              )}
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-serif font-bold text-text">{user.name}</h1>
                {user.memberTier && (
                  <span className="text-[10px] font-bold text-gold bg-gold/15 px-2.5 py-0.5 rounded border border-gold/40 uppercase tracking-widest">
                    {user.memberTier}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted mt-0.5">{user.email} · {user.phone}</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs text-text-secondary">
                {typeof user.points === 'number' && (
                  <>
                    <span className="flex items-center gap-1 text-gold font-semibold">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {user.points.toLocaleString()} {t('account.solaraPoints', 'Solara Points')}
                      </span>
                    </span>
                    <span>·</span>
                  </>
                )}
                {memberSinceDate && (
                  <span className="inline-flex items-center">
                    {t('account.memberSince', 'Member since {date}', { date: memberSinceDate })}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col xs:flex-row sm:flex-row items-stretch sm:items-center gap-2 sm:gap-3 w-full md:w-auto shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="w-full sm:w-auto justify-center"
              onClick={() => navigate('/rooms')}
            >
              {t('account.reserveNewStay', 'Reserve New Stay')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-rose-400 w-full sm:w-auto justify-center"
              onClick={() => setSignOutConfirmOpen(true)}
              leftIcon={<LogOut className="w-3.5 h-3.5" />}
            >
              {t('nav.signOut', 'Sign Out')}
            </Button>
          </div>
        </div>

        <SignOutConfirmDialog
          isOpen={signOutConfirmOpen}
          onClose={() => !signingOut && setSignOutConfirmOpen(false)}
          onConfirm={handleSignOutConfirm}
          confirming={signingOut}
        />

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          {/* Navigation Sidebar */}
          <aside className="lg:col-span-1 space-y-2 min-w-0">
            <nav className="bg-surface border border-border p-2 rounded-[var(--radius-card)] space-y-1">
              <Link
                to="/account"
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-[var(--radius-button)] text-xs font-medium transition-colors ${currentTab === 'dashboard'
                    ? 'bg-gold/15 text-gold border border-gold/30 font-semibold'
                    : 'text-text hover:bg-surface-hover hover:text-gold'
                  }`}
              >
                <User className="w-4 h-4 text-gold shrink-0" />
                <span>{t('account.dashboard', 'Dashboard')}</span>
              </Link>

              <Link
                to="/account/bookings"
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-[var(--radius-button)] text-xs font-medium transition-colors ${currentTab === 'bookings'
                    ? 'bg-gold/15 text-gold border border-gold/30 font-semibold'
                    : 'text-text hover:bg-surface-hover hover:text-gold'
                  }`}
              >
                <div className="flex items-center gap-3">
                  <Calendar className="w-4 h-4 text-gold shrink-0" />
                  <span>{t('account.myReservations', 'My Reservations')}</span>
                </div>
                <span className="text-[10px] text-muted bg-surface-elevated px-1.5 py-0.5 rounded">
                  {bookings.length}
                </span>
              </Link>

              <Link
                to="/account/notifications"
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-[var(--radius-button)] text-xs font-medium transition-colors ${currentTab === 'notifications'
                    ? 'bg-gold/15 text-gold border border-gold/30 font-semibold'
                    : 'text-text hover:bg-surface-hover hover:text-gold'
                  }`}
              >
                <div className="flex items-center gap-3">
                  <Bell className="w-4 h-4 text-gold shrink-0" />
                  <span>{t('account.alerts', 'Notifications')}</span>
                </div>
                {unreadCount > 0 && (
                  <span className="w-4 h-4 rounded-full bg-gold text-slate-950 font-bold text-[10px] flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </Link>

              <Link
                to="/account/favorites"
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-[var(--radius-button)] text-xs font-medium transition-colors ${currentTab === 'favorites'
                    ? 'bg-gold/15 text-gold border border-gold/30 font-semibold'
                    : 'text-text hover:bg-surface-hover hover:text-gold'
                  }`}
              >
                <div className="flex items-center gap-3">
                  <Heart className="w-4 h-4 text-gold shrink-0" />
                  <span>{t('account.myFavorites', 'Saved Favorites')}</span>
                </div>
                <span className="text-[10px] text-muted bg-surface-elevated px-1.5 py-0.5 rounded">
                  {favoritesTotal}
                </span>
              </Link>

              <Link
                to={ROUTES.accountOrders}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-[var(--radius-button)] text-xs font-medium transition-colors ${currentTab === 'orders'
                    ? 'bg-gold/15 text-gold border border-gold/30 font-semibold'
                    : 'text-text hover:bg-surface-hover hover:text-gold'
                  }`}
              >
                <div className="flex items-center gap-3">
                  <ShoppingBag className="w-4 h-4 text-gold shrink-0" />
                  <span>{t('account.storeHistory', 'Store History')}</span>
                </div>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded tabular-nums ${
                    diningCartCount > 0
                      ? 'bg-gold/20 text-gold font-semibold'
                      : 'text-muted bg-surface-elevated'
                  }`}
                >
                  {diningCartCount > 0 ? diningCartCount : diningOrderHistory.length}
                </span>
              </Link>

              <Link
                to={ROUTES.accountMessages}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-[var(--radius-button)] text-xs font-medium transition-colors ${currentTab === 'messages'
                    ? 'bg-gold/15 text-gold border border-gold/30 font-semibold'
                    : 'text-text hover:bg-surface-hover hover:text-gold'
                  }`}
              >
                <div className="flex items-center gap-3">
                  <MessageSquare className="w-4 h-4 text-gold shrink-0" />
                  <span>{t('account.messages', 'Messages')}</span>
                </div>
                <span className="text-[10px] text-muted bg-surface-elevated px-1.5 py-0.5 rounded tabular-nums">
                  {messageCounts?.all ?? 0}
                </span>
              </Link>

              <Link
                to="/account/settings"
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-[var(--radius-button)] text-xs font-medium transition-colors ${currentTab === 'settings'
                    ? 'bg-gold/15 text-gold border border-gold/30 font-semibold'
                    : 'text-text hover:bg-surface-hover hover:text-gold'
                  }`}
              >
                <Settings className="w-4 h-4 text-gold shrink-0" />
                <span>{t('account.settings', 'Preferences & Profile')}</span>
              </Link>
            </nav>

            <div className="bg-surface border border-border p-5 rounded-[var(--radius-card)] space-y-3">
              <span className="text-[10px] uppercase tracking-wider text-muted font-bold block">
                {t('account.loyaltyTier', 'Loyalty Tier Status')}
              </span>
              {hasLoyaltyData ? (
                <>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-text">
                      {loyaltyTierLabel ||
                        t('account.memberTierFallback', 'Member tier')}
                    </span>
                    {loyaltyPoints !== null && loyaltyTarget !== null && (
                      <span className="text-gold font-bold">
                        {loyaltyPoints.toLocaleString()} / {loyaltyTarget.toLocaleString()} pts
                      </span>
                    )}
                    {loyaltyPoints !== null && loyaltyTarget === null && (
                      <span className="text-gold font-bold">
                        {loyaltyPoints.toLocaleString()} pts
                      </span>
                    )}
                  </div>
                  {loyaltyProgressPercent !== null && (
                    <div className="w-full bg-bg rounded-full h-1.5 overflow-hidden">
                      <div
                        className="bg-gold h-full rounded-full"
                        style={{ width: `${loyaltyProgressPercent}%` }}
                      />
                    </div>
                  )}
                  {loyaltyPointsRemaining !== null && loyaltyPointsRemaining > 0 && (
                    <p className="text-[11px] text-muted leading-relaxed font-light">
                      {t('account.loyaltyPointsToNext', 'Earn {count} more points to reach the next tier.', { count: loyaltyPointsRemaining.toLocaleString() })}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-[11px] text-muted leading-relaxed font-light">
                  {t('account.loyaltyUnavailable', 'Loyalty program details are not available for this account yet.')}
                </p>
              )}
            </div>
          </aside>

          {/* Main Tab Area */}
          <main className="lg:col-span-3 space-y-8 min-w-0">
            <AnimatePresence mode="wait">
              {currentTab === 'dashboard' && (
                <motion.div key="account-dashboard" {...tabPanelMotion} className="space-y-8">
                  {upcomingBooking && (
                    <div className="bg-surface border border-border p-6 rounded-[var(--radius-card)] shadow-md space-y-4">
                      <div className="flex items-center justify-between pb-3 border-b border-border">
                        <span className="text-xs uppercase tracking-wider text-gold font-semibold flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5" />
                          <span>{t('account.upcomingResidency', 'Upcoming Sanctuary Residency')}</span>
                        </span>
                        <span className="text-xs font-mono font-semibold text-text">
                          #{upcomingBooking.id}
                        </span>
                      </div>

                      <div className="flex flex-col md:flex-row gap-6 items-start">
                        <img
                          src={bookingRoomImageSrc(upcomingBooking.roomImage)}
                          alt={upcomingBooking.roomName}
                          className="w-full md:w-44 aspect-[16/10] rounded-[var(--radius-button)] object-cover border border-border shrink-0"
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = BOOKING_ROOM_IMAGE_FALLBACK;
                          }}
                        />
                        <div className="space-y-2 flex-1 text-left">
                          <h3 className="text-xl font-serif font-bold text-text">
                            {upcomingBooking.roomName}
                          </h3>
                          <p className="text-xs text-gold-light">{upcomingBooking.resortName}</p>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-muted pt-1">
                            <div>
                              <span className="text-[10px] block uppercase">{t('search.checkIn', 'Check-In')}</span>
                              <span className="font-medium text-text">{upcomingBooking.checkIn}</span>
                            </div>
                            <div>
                              <span className="text-[10px] block uppercase">{t('search.checkOut', 'Check-Out')}</span>
                              <span className="font-medium text-text">{upcomingBooking.checkOut}</span>
                            </div>
                            <div>
                              <span className="text-[10px] block uppercase">{t('common.totalDue', 'Total Paid')}</span>
                              <span className="font-medium text-gold font-serif">
                                {formatCurrency(upcomingBooking.pricing.totalUSD, currency)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-border flex flex-wrap items-center justify-between gap-3 text-xs">
                        {bookingNeedsPayment(upcomingBooking) ? (
                          <span className="text-amber-400 font-medium flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            <span>
                              {t('account.paymentOutstanding', 'Payment outstanding')}
                            </span>
                          </span>
                        ) : (
                          <span className="text-emerald-400 font-medium flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{t('confirm.verified', 'Confirmed & Guaranteed')}</span>
                          </span>
                        )}
                        <div className="flex items-center gap-2">
                          {bookingNeedsPayment(upcomingBooking) && (
                            <Button
                              variant="gold"
                              size="sm"
                              disabled={paymentNavigatingId === upcomingBooking.apiId}
                              onClick={() => goToCompletePayment(upcomingBooking)}
                            >
                              {t('account.completePayment', 'Complete Payment')}
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setSelectedBookingForDetail(upcomingBooking)}
                          >
                            {t('account.viewVoucher', 'View Full Voucher')}
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}

                  <div
                    className={`grid grid-cols-1 gap-4 ${
                      typeof user.points === 'number' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                    }`}
                  >
                    <div className="bg-surface border border-border p-5 rounded-[var(--radius-card)]">
                      <span className="text-[10px] uppercase text-muted tracking-wider block">
                        {t('account.totalStays', 'Total Stays')}
                      </span>
                      <span className="text-2xl font-bold font-serif text-text mt-1 block">
                        {bookings.length}
                      </span>
                      <span className="text-[11px] text-muted">
                        {uniqueDestinations > 0 ? t(uniqueDestinations > 1 ? 'account.destinationsAcross_plural' : 'account.destinationsAcross', 'Across {count} destinations', { count: uniqueDestinations }) : t('account.noDestinationsYet', 'No destinations yet')}
                      </span>
                    </div>

                    {typeof user.points === 'number' && (
                      <div className="bg-surface border border-border p-5 rounded-[var(--radius-card)]">
                        <span className="text-[10px] uppercase text-muted tracking-wider block">
                          {t('account.loyaltyPointsLabel', 'Loyalty Points')}
                        </span>
                        <span className="text-2xl font-bold font-serif text-gold mt-1 block">
                          {user.points.toLocaleString()}
                        </span>
                        <span className="text-[11px] text-muted">
                          {t('account.readyForRoomUpgrade', 'Ready for room upgrade')}
                        </span>
                      </div>
                    )}

                    <div className="bg-surface border border-border p-5 rounded-[var(--radius-card)]">
                      <span className="text-[10px] uppercase text-muted tracking-wider block">
                        {t('account.savedCount', 'Saved items')}
                      </span>
                      <span className="text-2xl font-bold font-serif text-text mt-1 block">
                        {favoritesTotal}
                      </span>
                      <Link to="/account/favorites" className="text-[11px] text-gold hover:underline">
                        {t('account.myFavorites', 'Saved Favorites')}
                      </Link>
                    </div>
                  </div>

                  {favoritesTotal > 0 && (
                    <div className="bg-surface border border-border p-6 rounded-[var(--radius-card)] space-y-4">
                      <div className="flex items-center justify-between pb-3 border-b border-border">
                        <span className="text-xs font-semibold uppercase tracking-wider text-text font-serif flex items-center gap-1.5">
                          <Heart className="w-3.5 h-3.5 text-gold" />
                          {t('account.myFavorites', 'Saved Favorites')}
                        </span>
                        <Link to="/account/favorites" className="text-xs text-gold hover:underline">
                          {t('account.viewAll', 'View All')}
                        </Link>
                      </div>
                      {favoritesLoading && favoritePreviewEntries.length === 0 ? (
                        <p className="text-xs text-muted">{t('account.loadingSavedItems', 'Loading saved items…')}</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {favoritePreviewEntries.map(({ type, item }) => {
                            if (type === 'dish') {
                              return (
                                <Link
                                  key={`dish-${item.id}`}
                                  to={ROUTES.menuDetail(item.id)}
                                  className="flex gap-3 p-3 rounded-[var(--radius-button)] border border-border hover:border-gold/40 transition-colors"
                                >
                                  <div className="w-20 aspect-[4/3] rounded overflow-hidden bg-slate-900 shrink-0 border border-border">
                                    <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                                  </div>
                                  <div className="min-w-0 flex-1 text-left">
                                    <p className="text-xs font-serif font-semibold text-text truncate">{item.name}</p>
                                    <p className="text-[10px] text-muted truncate">
                                      {formatCurrency(item.price, currency)}
                                    </p>
                                  </div>
                                  <FavoriteButton kind="dish" id={item.id} size="sm" />
                                </Link>
                              );
                            }
                            const isRoom = type === 'room';
                            const localized = localize ? localize(item) : item;
                            const href = isRoom ? `/room/${item.id}` : `/resort/${item.id}`;
                            const image = localized.featuredImage;
                            return (
                              <Link
                                key={`${type}-${item.id}`}
                                to={href}
                                className="flex gap-3 p-3 rounded-[var(--radius-button)] border border-border hover:border-gold/40 transition-colors"
                              >
                                <div className="w-20 aspect-[4/3] rounded overflow-hidden bg-slate-900 shrink-0 border border-border">
                                  {image ? (
                                    <img src={image} alt={localized.name} className="w-full h-full object-cover" />
                                  ) : null}
                                </div>
                                <div className="min-w-0 flex-1 text-left">
                                  <p className="text-xs font-serif font-semibold text-text truncate">{localized.name}</p>
                                  <p className="text-[10px] text-muted truncate">
                                    {isRoom ? localized.resortName : localized.location}
                                  </p>
                                </div>
                                <FavoriteButton kind={isRoom ? 'room' : 'resort'} id={item.id} size="sm" />
                              </Link>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="bg-surface border border-border p-6 rounded-[var(--radius-card)] space-y-4">
                    <div className="flex items-center justify-between pb-3 border-b border-border">
                      <span className="text-xs font-semibold uppercase tracking-wider text-text font-serif">
                        {t('account.recentActivityAlerts', 'Recent Activity & Alerts')}
                      </span>
                      <Link to="/account/notifications" className="text-xs text-gold hover:underline">
                        {t('account.viewAll', 'View All')}
                      </Link>
                    </div>
                    <div className="space-y-3">
                      {notifications.length === 0 ? (
                        <p className="text-xs text-muted py-2">
                          {t(
                            'account.noAlertsYet',
                            'No alerts yet. Reservation and payment updates will appear here.'
                          )}
                        </p>
                      ) : (
                        notifications.slice(0, 3).map((n) => (
                          <div
                            key={n.id}
                            role={n.bookingApiId ? 'button' : undefined}
                            tabIndex={n.bookingApiId ? 0 : undefined}
                            onClick={() => n.bookingApiId && navigate('/account/bookings')}
                            onKeyDown={(e) => {
                              if (n.bookingApiId && (e.key === 'Enter' || e.key === ' ')) {
                                e.preventDefault();
                                navigate('/account/bookings');
                              }
                            }}
                            className={`p-3.5 rounded-[var(--radius-button)] border text-xs flex items-start justify-between gap-3 ${n.read
                                ? 'bg-surface border-border/50 text-muted'
                                : 'bg-surface-elevated border-gold/30 text-text'
                              } ${n.bookingApiId ? 'cursor-pointer hover:border-gold/50' : ''}`}
                          >
                            <div className="space-y-0.5">
                              <p className="font-semibold text-text">{n.title}</p>
                              <p className="text-muted leading-relaxed font-light whitespace-pre-line">{n.message}</p>
                            </div>
                            <span className="text-[10px] text-muted shrink-0">{n.date}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </motion.div>
              )}

              {currentTab === 'bookings' && (
                <motion.div key="account-bookings" {...tabPanelMotion} className="space-y-6">
                  {bookingsError && (
                    <div className="rounded-[var(--radius-card)] border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-text">
                      <p className="font-medium text-rose-200/90">{bookingsError}</p>
                      <button
                        type="button"
                        className="text-gold hover:underline mt-2 cursor-pointer"
                        onClick={() => refreshMyBookings()}
                      >
                        {t('common.tryAgain', 'Try again')}
                      </button>
                    </div>
                  )}

                  {bookingsLoading && bookings.length === 0 && !bookingsError && (
                    <p className="text-xs text-muted text-center py-8">
                      {t('account.loadingReservations', 'Loading your reservations…')}
                    </p>
                  )}

                  {unpaidBookingsCount > 0 && (
                    <div className="rounded-[var(--radius-card)] border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-text">
                      <p className="font-medium text-amber-200/90">
                        {unpaidBookingsCount === 1 ? t('account.unpaidReservationsBanner', '{count} reservation awaiting payment', { count: unpaidBookingsCount }) : t('account.unpaidReservationsBanner_plural', '{count} reservations awaiting payment', { count: unpaidBookingsCount })}
                      </p>
                      <p className="text-muted mt-1">
                        {t(
                          'account.unpaidBookingsHint',
                          'You have reservations waiting for payment. Use Complete Payment to continue with KHQR.'
                        )}
                      </p>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-4 pb-4 border-b border-border">
                    <div>
                      <h2 className="text-xl font-serif font-bold text-text">
                        {t('account.myReservations', 'Sanctuary Reservations')}
                      </h2>
                      <p className="text-xs text-muted">
                        {t('account.reservationsSubtitle', 'Manage your upcoming and past Solara residencies')}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 p-1 bg-surface border border-border rounded-[var(--radius-button)]">
                      {[
                        { key: 'all', label: t('account.filterAll', 'All') },
                        ...(unpaidBookingsCount > 0
                          ? [
                            {
                              key: 'unpaid',
                              label: t('account.filterUnpaid', 'Awaiting payment'),
                            },
                          ]
                          : []),
                        { key: 'pending', label: t('account.filterPending', 'Pending') },
                        { key: 'confirmed', label: t('account.filterConfirmed', 'Confirmed') },
                        { key: 'completed', label: t('account.filterCompleted', 'Completed') },
                        { key: 'cancelled', label: t('account.filterCancelled', 'Cancelled') },
                      ].map((filter) => (
                        <button
                          key={filter.key}
                          onClick={() => setBookingFilter(filter.key)}
                          className={`px-3 py-1 text-xs font-medium rounded capitalize cursor-pointer transition-colors ${bookingFilter === filter.key
                              ? 'bg-gold text-slate-950 font-semibold'
                              : 'text-muted hover:text-text'
                            }`}
                        >
                          {filter.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-4">
                    {filteredBookings.length === 0 ? (
                      <div className="text-center py-12 bg-surface/50 border border-border rounded-[var(--radius-card)]">
                        <p className="text-xs text-muted">
                          {t('account.noReservationsInCategory', 'No reservations found in this category.')}
                        </p>
                      </div>
                    ) : (
                      paginatedBookings.items.map((b, index) => (
                        <StaggerItem key={b.id} index={index}>
                          <div
                            className="bg-surface border border-border p-6 rounded-[var(--radius-card)] shadow-sm flex flex-col md:flex-row items-start justify-between gap-6"
                          >
                            <div className="flex flex-col sm:flex-row gap-5 items-start">
                              <img
                                src={bookingRoomImageSrc(b.roomImage)}
                                alt={b.roomName}
                                className="w-full sm:w-36 aspect-[16/10] rounded-[var(--radius-button)] object-cover border border-border shrink-0"
                                onError={(e) => {
                                  e.currentTarget.onerror = null;
                                  e.currentTarget.src = BOOKING_ROOM_IMAGE_FALLBACK;
                                }}
                              />
                              <div className="space-y-1.5 text-left">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-mono font-semibold text-gold">#{b.id}</span>
                                  <span
                                    className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded ${bookingStatusBadgeClass(
                                      b.status
                                    )}`}
                                  >
                                    {bookingStatusLabel(b.status, t)}
                                  </span>
                                </div>
                                <h3 className="text-lg font-serif font-bold text-text">{b.roomName}</h3>
                                {b.rooms?.length > 1 && (
                                  <p className="text-[11px] text-muted">
                                    {b.rooms.map((r) => r.label).join(' · ')}
                                  </p>
                                )}
                                <p className="text-xs text-muted">{b.resortName}</p>
                                <p className="text-xs text-text-secondary pt-1">
                                  {b.checkIn} — {b.checkOut} ({formatNights(b.nights, language)})
                                </p>
                                <GuestLiveBill
                                  bookingApiId={b.apiId}
                                  bookingStatus={b.status}
                                  currency={currency}
                                  t={t}
                                />
                                {bookingNeedsPayment(b) && (
                                  <p className="text-[10px] font-semibold uppercase text-amber-400/90 pt-0.5">
                                    {t('account.paymentUnpaid', 'Payment required')}
                                    {b.paymentStatus && b.paymentStatus !== 'unpaid'
                                      ? ` · ${b.paymentStatus}`
                                      : ''}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="w-full md:w-auto flex md:flex-col items-center md:items-end justify-between gap-3 border-t md:border-t-0 pt-4 md:pt-0 border-border">
                              <div className="text-left md:text-right">
                                <span className="text-[10px] uppercase text-muted block">
                                  {bookingNeedsPayment(b)
                                    ? t('account.balanceDue', 'Balance due')
                                    : t('common.totalDue', 'Total Paid')}
                                </span>
                                <span className="text-lg font-bold font-serif text-gold">
                                  {formatCurrency(
                                    bookingNeedsPayment(b) ? b.balanceDue : b.pricing.totalUSD,
                                    currency
                                  )}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center justify-end gap-2">
                                {bookingNeedsPayment(b) && (
                                  <Button
                                    variant="gold"
                                    size="sm"
                                    className="text-xs"
                                    disabled={paymentNavigatingId === b.apiId}
                                    onClick={() => goToCompletePayment(b)}
                                  >
                                    {t('account.completePayment', 'Complete Payment')}
                                  </Button>
                                )}
                                {canGuestRescheduleOnline(b) && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="text-xs"
                                    onClick={() => setRescheduleBooking(b)}
                                  >
                                    {t('reschedule.changeDates', 'Change dates')}
                                  </Button>
                                )}
                                {b.status === 'confirmed' && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="text-rose-400 border-rose-500/30 hover:bg-rose-500/10 text-xs"
                                    onClick={() => cancelBooking(b.id)}
                                  >
                                    {t('account.cancelBooking', 'Cancel')}
                                  </Button>
                                )}
                                {b.reviewEligibility?.can_review && (
                                  <Button
                                    variant="gold"
                                    size="sm"
                                    className="text-xs"
                                    onClick={() => setBookingForReview(b)}
                                  >
                                    {t('home.writeReview', 'Write a Review')}
                                  </Button>
                                )}
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="text-xs"
                                  onClick={() => setSelectedBookingForDetail(b)}
                                >
                                  {t('account.voucherShort', 'Voucher')}
                                </Button>
                              </div>
                            </div>
                          </div>
                        </StaggerItem>
                      ))
                    )}
                  </div>

                  {paginatedBookings.showPagination && (
                    <ListPagination
                      page={paginatedBookings.page}
                      totalPages={paginatedBookings.totalPages}
                      total={paginatedBookings.total}
                      startIndex={paginatedBookings.startIndex}
                      endIndex={paginatedBookings.endIndex}
                      onPageChange={setBookingsPage}
                      language={language}
                    />
                  )}
                </motion.div>
              )}

              {currentTab === 'notifications' && (
                <motion.div key="account-notifications" {...tabPanelMotion} className="space-y-6">
                  <div className="flex items-center justify-between pb-4 border-b border-border">
                    <div>
                      <h2 className="text-xl font-serif font-bold text-text">
                        {t('account.alerts', 'Sanctuary Alerts')}
                      </h2>
                      <p className="text-xs text-muted">
                        {t('account.alertsSubtitle', 'Stay updates, payment confirmations, and concierge invitations')}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {notifications.length === 0 ? (
                      <div className="text-center py-12 bg-surface/50 border border-border rounded-[var(--radius-card)]">
                        <p className="text-xs text-muted max-w-sm mx-auto">
                          {t(
                            'account.noAlertsYet',
                            'No alerts yet. Reservation and payment updates will appear here.'
                          )}
                        </p>
                      </div>
                    ) : (
                      paginatedNotifications.items.map((n, index) => (
                        <motion.div
                          key={n.id}
                          layout
                          initial={{ opacity: 0, x: reduced ? 0 : 10 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ ...transition(duration.card), delay: reduced ? 0 : Math.min(index, 4) * 0.05 }}
                          onClick={() => {
                            markNotificationRead(n.id);
                            if (n.bookingApiId) navigate('/account/bookings');
                          }}
                          className={`p-5 rounded-[var(--radius-card)] border transition-colors cursor-pointer flex items-start justify-between gap-4 ${n.read
                              ? 'bg-surface border-border text-muted'
                              : 'bg-surface-elevated border-gold/40 shadow-sm text-text'
                            }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <p className="font-semibold text-text text-sm font-serif">{n.title}</p>
                              {!n.read && (
                                <span className="w-2 h-2 rounded-full bg-gold shrink-0" />
                              )}
                            </div>
                            <p className="text-xs text-muted leading-relaxed font-light whitespace-pre-line">{n.message}</p>
                          </div>
                          <span className="text-[11px] text-muted shrink-0">{n.date}</span>
                        </motion.div>
                      ))
                    )}
                  </div>

                  {paginatedNotifications.showPagination && (
                    <ListPagination
                      page={paginatedNotifications.page}
                      totalPages={paginatedNotifications.totalPages}
                      total={paginatedNotifications.total}
                      startIndex={paginatedNotifications.startIndex}
                      endIndex={paginatedNotifications.endIndex}
                      onPageChange={setNotificationsPage}
                      language={language}
                    />
                  )}
                </motion.div>
              )}

              {currentTab === 'messages' && (
                <motion.div key="account-messages" {...tabPanelMotion} className="space-y-6">
                  <div className="flex flex-col gap-4 pb-4 border-b border-border">
                    <div>
                      <h2 className="text-xl font-serif font-bold text-text">
                        {t('account.messagesTitle', 'Messages & Reviews')}
                      </h2>
                      <p className="text-xs text-muted mt-1">
                        {t(
                          'account.messagesSubtitle',
                          'Track everything you have written — reviews, inquiries, and reservation notes.'
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 p-1 bg-surface border border-border rounded-[var(--radius-button)] w-fit max-w-full">
                      {[
                        {
                          key: 'all',
                          label: t('account.messageFilterAll', 'All ({count})', {
                            count: messageCounts?.all ?? 0,
                          }),
                        },
                        {
                          key: 'reviews',
                          label: t('account.messageFilterReviews', 'Reviews ({count})', {
                            count: messageCounts?.reviews ?? 0,
                          }),
                        },
                        {
                          key: 'requests',
                          label: t('account.messageFilterRequests', 'Requests ({count})', {
                            count: messageCounts?.requests ?? 0,
                          }),
                        },
                      ].map((filter) => (
                        <button
                          key={filter.key}
                          type="button"
                          onClick={() => {
                            setMessagesCategory(filter.key);
                            setMessagesPage(1);
                          }}
                          className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                            messagesCategory === filter.key
                              ? 'bg-gold text-slate-950 font-semibold'
                              : 'text-muted hover:text-text'
                          }`}
                        >
                          {filter.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {messagesError && (
                    <div className="rounded-[var(--radius-card)] border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-text">
                      <p className="font-medium text-rose-200/90">{messagesError}</p>
                      <button
                        type="button"
                        className="text-gold hover:underline mt-2 cursor-pointer"
                        onClick={() => reloadMessages()}
                      >
                        {t('common.tryAgain', 'Try again')}
                      </button>
                    </div>
                  )}

                  {messagesLoading && guestMessages.length === 0 && !messagesError && (
                    <p className="text-xs text-muted flex items-center gap-2 py-8 justify-center">
                      <Loader2 className="w-4 h-4 animate-spin text-gold" aria-hidden />
                      {t('account.loadingMessages', 'Loading your messages…')}
                    </p>
                  )}

                  {!messagesLoading && !messagesError && guestMessages.length === 0 && (
                    <div className="text-center py-16 bg-surface/50 border border-border rounded-[var(--radius-card)] px-6">
                      <MessageSquare className="w-10 h-10 text-gold/50 mx-auto mb-3" aria-hidden />
                      <p className="text-xs text-muted max-w-md mx-auto leading-relaxed">
                        {t(
                          'account.messagesEmpty',
                          'You have not submitted any reviews or guest messages yet. Reviews, inquiries, and reservation notes will appear here.'
                        )}
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-4"
                        onClick={() => navigate(ROUTES.accountBookings)}
                      >
                        {t('account.myReservations', 'My Reservations')}
                      </Button>
                    </div>
                  )}

                  {guestMessages.length > 0 && (
                    <ul className="space-y-4">
                      {guestMessages.map((item) => (
                        <li key={item.id}>
                          <AccountMessageCard
                            item={item}
                            user={user}
                            language={language}
                            t={t}
                            onEdit={handleEditMessage}
                            onDelete={handleDeleteMessage}
                            deleteLoading={deletingMessageId === item.id}
                          />
                        </li>
                      ))}
                    </ul>
                  )}

                  {messagesPagination && messagesPagination.last_page > 1 && (
                    <ListPagination
                      page={messagesPagination.current_page}
                      totalPages={messagesPagination.last_page}
                      total={messagesPagination.total}
                      startIndex={
                        (messagesPagination.current_page - 1) * messagesPagination.per_page + 1
                      }
                      endIndex={Math.min(
                        messagesPagination.current_page * messagesPagination.per_page,
                        messagesPagination.total
                      )}
                      onPageChange={setMessagesPage}
                      language={language}
                    />
                  )}
                </motion.div>
              )}

              {currentTab === 'orders' && (
                <motion.div key="account-orders" {...tabPanelMotion} className="space-y-8">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-border">
                    <div>
                      <h2 className="text-xl font-serif font-bold text-text">
                        {t('account.storeHistoryTitle', 'Dining store history')}
                      </h2>
                      <p className="text-xs text-muted mt-1">
                        {t(
                          'account.storeHistorySubtitle',
                          'Past food orders and your current floating cart from the resort menu'
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {diningCartCount > 0 && (
                        <Button variant="gold" size="sm" onClick={openFloatingDiningCart}>
                          {t('account.openFloatingCart', 'Open cart')} ({diningCartCount})
                        </Button>
                      )}
                      <Button variant="outline" size="sm" onClick={() => navigate(ROUTES.menuList)}>
                        {t('account.browseMenu', 'Browse menu')}
                      </Button>
                    </div>
                  </div>

                  {diningCartCount > 0 && (
                    <section className="bg-surface border border-gold/30 rounded-[var(--radius-card)] shadow-md overflow-hidden">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-b border-border bg-surface-elevated/80">
                        <div className="flex items-center gap-2 min-w-0">
                          <ShoppingBag className="w-4 h-4 text-gold shrink-0" aria-hidden />
                          <h3 className="text-sm font-serif font-bold text-text">
                            {t('account.currentCartTitle', 'Current cart')}
                          </h3>
                          <span className="text-[10px] font-semibold uppercase tracking-wide bg-gold/15 text-gold px-2 py-0.5 rounded-full tabular-nums">
                            {diningCartCount}
                          </span>
                        </div>
                        <Button variant="gold" size="sm" onClick={openFloatingDiningCart}>
                          {t('account.checkoutCart', 'Review & checkout')}
                        </Button>
                      </div>
                      <ul className="p-3 space-y-3 max-h-[min(50vh,24rem)] overflow-y-auto">
                        {diningCartItems.map((line) => (
                          <DiningOrderLineRow
                            key={line.id}
                            line={{
                              name: line.name,
                              quantity: line.quantity,
                              unitPrice: line.price,
                              price: line.price,
                            }}
                            currency={currency}
                            imageSrc={diningLineImage(line)}
                            fallbackImage={MARKETING_IMAGES.dining ?? BOOKING_ROOM_IMAGE_FALLBACK}
                          />
                        ))}
                      </ul>
                      <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-border bg-bg/40 text-sm">
                        <span className="text-xs text-muted uppercase tracking-wide">
                          {t('dining.cartTotal', 'Total')}
                        </span>
                        <span className="font-serif font-bold text-gold tabular-nums">
                          {formatCurrency(diningCartTotal, currency)}
                        </span>
                      </div>
                    </section>
                  )}

                  {diningOrdersLoading ? (
                    <p className="text-xs text-muted flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-gold" aria-hidden />
                      {t('account.loadingOrders', 'Loading order history…')}
                    </p>
                  ) : diningOrdersError && diningOrderHistory.length === 0 ? (
                    <div className="text-center py-12 bg-surface/50 border border-border rounded-[var(--radius-card)] px-6">
                      <p className="text-xs text-muted">{t('account.ordersLoadError', 'Could not load orders. Try again later.')}</p>
                    </div>
                  ) : diningOrderHistory.length === 0 ? (
                    <div className="text-center py-16 bg-surface/50 border border-border rounded-[var(--radius-card)] px-6">
                      <ShoppingBag className="w-10 h-10 text-gold/50 mx-auto mb-3" aria-hidden />
                      <p className="text-xs text-muted max-w-md mx-auto leading-relaxed">
                        {t(
                          'account.storeHistoryEmpty',
                          'No dining orders yet. Add dishes from the menu — your orders will appear here after checkout.'
                        )}
                      </p>
                    </div>
                  ) : (
                    <>
                    <ul className="space-y-4">
                      {paginatedDiningOrders.items.map((order) => {
                        const itemCount = (order.items ?? []).reduce(
                          (sum, line) => sum + (line.quantity || 0),
                          0
                        );
                        return (
                          <li
                            key={order.orderCode}
                            className="bg-surface border border-border rounded-[var(--radius-card)] p-5 shadow-sm space-y-3"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/80 pb-3">
                              <div>
                                <p className="text-sm font-serif font-bold text-text">
                                  #{order.orderCode}
                                </p>
                                <p className="text-[11px] text-muted mt-0.5">
                                  {formatOrderDate(order.createdAt, language)}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full ${foodOrderStatusBadgeClass(order.status)}`}
                                >
                                  {order.status}
                                </span>
                                <span className="text-sm font-semibold text-gold tabular-nums">
                                  {formatCurrency(order.total, currency)}
                                </span>
                              </div>
                            </div>
                            <ul className="space-y-2">
                              {(order.items ?? []).map((line, idx) => (
                                <DiningOrderLineRow
                                  key={`${order.orderCode}-${line.menuItemId ?? idx}`}
                                  line={line}
                                  currency={currency}
                                  imageSrc={diningLineImage(line)}
                                  fallbackImage={MARKETING_IMAGES.dining ?? BOOKING_ROOM_IMAGE_FALLBACK}
                                  t={t}
                                  orderStatus={order.status}
                                  showDishLink
                                />
                              ))}
                            </ul>
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/80">
                              <p className="text-[10px] text-muted uppercase tracking-wide">
                                {itemCount} {t('account.orderItems', 'items')} · {order.paymentMethod} ·{' '}
                                {order.fulfillmentType}
                              </p>
                              <p className="text-xs text-muted">
                                {t('dining.cartTotal', 'Total')}:{' '}
                                <span className="font-semibold text-gold tabular-nums">
                                  {formatCurrency(order.total, currency)}
                                </span>
                              </p>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    {paginatedDiningOrders.showPagination && (
                      <ListPagination
                        page={paginatedDiningOrders.page}
                        totalPages={paginatedDiningOrders.totalPages}
                        total={paginatedDiningOrders.total}
                        startIndex={paginatedDiningOrders.startIndex}
                        endIndex={paginatedDiningOrders.endIndex}
                        onPageChange={setDiningOrdersPage}
                        language={language}
                      />
                    )}
                    </>
                  )}
                </motion.div>
              )}

              {currentTab === 'favorites' && (
                <motion.div key="account-favorites" {...tabPanelMotion} className="space-y-8">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-border">
                    <div>
                      <h2 className="text-xl font-serif font-bold text-text">
                        {t('account.favoritesTitle', 'Saved Resorts & Rooms')}
                      </h2>
                      <p className="text-xs text-muted mt-1">
                        {t(
                          'account.favoritesSubtitle',
                          'Sanctuaries and accommodations you have marked with the heart icon'
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" onClick={() => navigate('/resorts')}>
                        {t('account.browseResorts', 'Browse resorts')}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => navigate('/rooms')}>
                        {t('account.browseRooms', 'Browse rooms')}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => navigate(ROUTES.dining)}>
                        {t('account.browseDining', 'Browse dining')}
                      </Button>
                    </div>
                  </div>

                  {favoritesTotal === 0 ? (
                    <div className="text-center py-16 bg-surface/50 border border-border rounded-[var(--radius-card)] px-6">
                      <Heart className="w-10 h-10 text-gold/50 mx-auto mb-3" />
                      <p className="text-xs text-muted max-w-md mx-auto leading-relaxed">
                        {t(
                          'account.favoritesEmpty',
                          'You have not saved any resorts or rooms yet. Explore the catalog and tap the heart to save them here.'
                        )}
                      </p>
                    </div>
                  ) : favoritesLoading ? (
                    <p className="text-xs text-muted">{t('account.loadingSavedItems', 'Loading saved items…')}</p>
                  ) : (
                    <>
                      {favoriteResorts.length > 0 && (
                        <section className="space-y-4">
                          <h3 className="text-sm font-semibold uppercase tracking-wider text-gold">
                            {t('account.favoriteResorts', 'Favorite resorts')} ({favoriteResorts.length})
                          </h3>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {favoriteResorts.map((resort) => {
                              const item = localize ? localize(resort) : resort;
                              return (
                                <div
                                  key={resort.id}
                                  className="bg-surface border border-border rounded-[var(--radius-card)] overflow-hidden flex flex-col sm:flex-row shadow-sm"
                                >
                                  <Link
                                    to={`/resort/${resort.id}`}
                                    className="relative sm:w-40 aspect-[16/10] sm:aspect-auto bg-slate-900 shrink-0"
                                  >
                                    {item.featuredImage ? (
                                      <img
                                        src={item.featuredImage}
                                        alt={item.name}
                                        className="w-full h-full object-cover min-h-[120px]"
                                      />
                                    ) : (
                                      <div className="w-full h-full min-h-[120px] flex items-center justify-center text-[10px] text-muted">
                                        {t('catalog.noImage', 'Image not provided')}
                                      </div>
                                    )}
                                  </Link>
                                  <div className="p-4 flex flex-col justify-between flex-1 gap-3">
                                    <div>
                                      <Link
                                        to={`/resort/${resort.id}`}
                                        className="text-base font-serif font-bold text-text hover:text-gold transition-colors line-clamp-1"
                                      >
                                        {item.name}
                                      </Link>
                                      {item.location && (
                                        <p className="text-[11px] text-muted flex items-center gap-1 mt-1">
                                          <MapPin className="w-3 h-3 text-gold shrink-0" />
                                          <span className="truncate">{item.location}</span>
                                        </p>
                                      )}
                                    </div>
                                    <div className="flex items-center justify-between gap-2">
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => navigate(`/resort/${resort.id}`)}
                                      >
                                        {t('common.explore', 'Explore')}
                                      </Button>
                                      <FavoriteButton kind="resort" id={resort.id} size="sm" />
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </section>
                      )}

                      {favoriteRooms.length > 0 && (
                        <section className="space-y-4">
                          <h3 className="text-sm font-semibold uppercase tracking-wider text-gold">
                            {t('account.favoriteRooms', 'Favorite rooms')} ({favoriteRooms.length})
                          </h3>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {favoriteRooms.map((room) => {
                              const item = localize ? localize(room) : room;
                              return (
                                <div
                                  key={room.id}
                                  className="bg-surface border border-border rounded-[var(--radius-card)] overflow-hidden flex flex-col sm:flex-row shadow-sm"
                                >
                                  <Link
                                    to={`/room/${room.id}`}
                                    className="relative sm:w-40 aspect-[16/10] sm:aspect-auto bg-slate-900 shrink-0"
                                  >
                                    {item.featuredImage ? (
                                      <img
                                        src={item.featuredImage}
                                        alt={item.name}
                                        className="w-full h-full object-cover min-h-[120px]"
                                      />
                                    ) : (
                                      <div className="w-full h-full min-h-[120px] flex items-center justify-center text-[10px] text-muted">
                                        {t('catalog.noImage', 'Image not provided')}
                                      </div>
                                    )}
                                  </Link>
                                  <div className="p-4 flex flex-col justify-between flex-1 gap-3">
                                    <div>
                                      <Link
                                        to={`/room/${room.id}`}
                                        className="text-base font-serif font-bold text-text hover:text-gold transition-colors line-clamp-1"
                                      >
                                        {item.name}
                                      </Link>
                                      <p className="text-[11px] text-muted mt-1 truncate">{item.resortName}</p>
                                      {item.type && (
                                        <span className="inline-block mt-1 text-[10px] uppercase tracking-wider text-gold border border-gold/30 px-2 py-0.5 rounded">
                                          {item.type}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center justify-between gap-2">
                                      <Button
                                        variant="gold"
                                        size="sm"
                                        onClick={() => navigate(`/room/${room.id}`)}
                                      >
                                        {t('common.details', 'Details')}
                                      </Button>
                                      <FavoriteButton kind="room" id={room.id} size="sm" />
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </section>
                      )}

                      {favoriteDishes.length > 0 && (
                        <section className="space-y-4">
                          <h3 className="text-sm font-semibold uppercase tracking-wider text-gold">
                            {t('account.favoriteDishes', 'Favorite dishes')} ({favoriteDishes.length})
                          </h3>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {favoriteDishes.map((dish) => (
                              <div
                                key={dish.id}
                                className="bg-surface border border-border rounded-[var(--radius-card)] overflow-hidden flex flex-col sm:flex-row shadow-sm"
                              >
                                <Link
                                  to={ROUTES.menuDetail(dish.id)}
                                  className="relative sm:w-40 aspect-[4/3] sm:aspect-auto bg-slate-900 shrink-0"
                                >
                                  <img
                                    src={dish.image}
                                    alt={dish.name}
                                    className="w-full h-full object-cover min-h-[120px]"
                                  />
                                </Link>
                                <div className="p-4 flex flex-col justify-between flex-1 gap-3">
                                  <div>
                                    <Link
                                      to={ROUTES.menuDetail(dish.id)}
                                      className="text-base font-serif font-bold text-text hover:text-gold transition-colors line-clamp-1"
                                    >
                                      {dish.name}
                                    </Link>
                                    <p className="text-[11px] text-gold mt-1">
                                      {formatCurrency(dish.price, currency)}
                                    </p>
                                  </div>
                                  <div className="flex items-center justify-between gap-2">
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => navigate(ROUTES.menuDetail(dish.id))}
                                    >
                                      {t('dining.viewDish', 'View')}
                                    </Button>
                                    <FavoriteButton kind="dish" id={dish.id} size="sm" />
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </section>
                      )}
                    </>
                  )}
                </motion.div>
              )}

              {currentTab === 'settings' && (
                <motion.div key="account-settings" {...tabPanelMotion} className="space-y-8">
                  <div>
                    <h2 className="text-xl font-serif font-bold text-text">
                      {t('account.settings', 'Preferences & Profile')}
                    </h2>
                    <p className="text-xs text-muted">
                      {t('account.settingsSubtitle', 'Manage your personal information and application preferences')}
                    </p>
                  </div>

                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept={AVATAR_ACCEPT}
                    className="hidden"
                    onChange={handleAvatarFileChange}
                    aria-hidden
                    tabIndex={-1}
                  />

                  <div className="bg-surface border border-border p-6 rounded-[var(--radius-card)] space-y-4">
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-text font-serif pb-2 border-b border-border">
                      {t('account.profilePhoto', 'Profile photo')}
                    </h3>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                      <div className="relative shrink-0 mx-auto sm:mx-0">
                        <img
                          src={displayAvatarUrl}
                          alt={user.name}
                          className="w-24 h-24 rounded-full object-cover border-2 border-gold/60 shadow-md"
                          onError={handleAvatarImgError}
                        />
                        {avatarUploading && (
                          <span className="absolute inset-0 rounded-full bg-slate-950/55 flex items-center justify-center">
                            <Loader2 className="w-6 h-6 text-gold animate-spin" aria-hidden />
                          </span>
                        )}
                      </div>
                      <div className="flex-1 space-y-3 text-center sm:text-left">
                        <p className="text-xs text-muted leading-relaxed">
                          {t(
                            'account.profilePhotoHint',
                            'JPG or PNG, up to 2 MB. Minimum 100×100 pixels.'
                          )}
                        </p>
                        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                          <Button
                            type="button"
                            variant="gold"
                            size="sm"
                            disabled={avatarUploading}
                            onClick={openAvatarPicker}
                            leftIcon={<Camera className="w-4 h-4" />}
                          >
                            {avatarUploading
                              ? t('account.profilePhotoUploading', 'Uploading photo…')
                              : hasStoredProfilePhoto
                                ? t('account.changePhoto', 'Change photo')
                                : t('account.uploadPhoto', 'Upload photo')}
                          </Button>
                          {hasStoredProfilePhoto && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={avatarUploading}
                              onClick={handleRemoveProfilePhoto}
                            >
                              {t('account.removePhoto', 'Remove photo')}
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <form onSubmit={handleSaveSettings} className="bg-surface border border-border p-6 rounded-[var(--radius-card)] space-y-4">
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-text font-serif pb-2 border-b border-border">
                      {t('account.residentInformation', 'Resident Information')}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Input
                        label={t('account.fullLegalName', 'Full Legal Name')}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        error={profileFieldErrors.name}
                      />
                      <Input
                        label={t('contact.phone', 'Contact Telephone')}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        error={profileFieldErrors.phone}
                      />
                    </div>
                    <Input
                      label={t('contact.email', 'Email Address')}
                      value={user.email}
                      disabled
                      helperText={t('account.emailBoundHelper', 'Email is bound to your {tier} account.', { tier: user?.memberTier || t('account.residentAccountTier', 'resident') })}
                    />
                    <div className="pt-2">
                      <Button type="submit" variant="gold" size="sm" disabled={profileSaving}>
                        {profileSaving ? t('account.saving', 'Saving…') : t('account.saveProfileChanges', 'Save Profile Changes')}
                      </Button>
                    </div>
                  </form>

                  <form
                    onSubmit={handleChangePassword}
                    className="bg-surface border border-border p-6 rounded-[var(--radius-card)] space-y-4"
                  >
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-text font-serif pb-2 border-b border-border">
                      {t('account.accountSecurity', 'Account Security')}
                    </h3>
                    <p className="text-[11px] text-muted">
                      <Link
                        to="/forgot-password?next=/account/settings"
                        className="text-gold font-medium hover:underline"
                      >
                        {t('auth.forgotPassword', 'Forgot password?')}
                      </Link>
                      {' · '}
                      {t('account.passwordResetHint', 'Send a verification code to your email to reset your password')}
                    </p>
                    {passwordError && (
                      <div className="p-3 rounded-[var(--radius-button)] bg-error/10 border border-error/30 text-xs text-error">
                        {passwordError}
                      </div>
                    )}
                    <Input
                      label={t('account.currentPassword', 'Current password')}
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      error={passwordFieldErrors.current_password}
                      autoComplete="current-password"
                      required
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Input
                        label={t('account.newPassword', 'New password')}
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        error={passwordFieldErrors.password}
                        autoComplete="new-password"
                        required
                      />
                      <Input
                        label={t('auth.confirmPassword', 'Confirm password')}
                        type="password"
                        value={newPasswordConfirm}
                        onChange={(e) => setNewPasswordConfirm(e.target.value)}
                        error={passwordFieldErrors.password_confirmation}
                        autoComplete="new-password"
                        required
                      />
                    </div>
                    <Button type="submit" variant="outline" size="sm" disabled={passwordSaving}>
                      {passwordSaving ? t('account.updating', 'Updating…') : t('account.changePassword', 'Change Password')}
                    </Button>
                  </form>

                  <div className="bg-surface border border-border p-6 rounded-[var(--radius-card)] space-y-4">
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-text font-serif pb-2 border-b border-border">
                      {t('account.applicationDisplaySettings', 'Application Display Settings')}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="p-4 rounded-[var(--radius-button)] bg-bg border border-border flex items-center justify-between">
                        <div className="space-y-0.5">
                          <span className="text-xs font-semibold text-text block">
                            {t('account.displayTheme', 'Display Theme')}
                          </span>
                          <span className="text-[11px] text-muted capitalize">{theme} Mode</span>
                        </div>
                        <Button variant="outline" size="sm" onClick={toggleTheme}>
                          {t('account.toggleTheme', 'Toggle')}
                        </Button>
                      </div>

                      <div className="p-4 rounded-[var(--radius-button)] bg-bg border border-border flex items-center justify-between">
                        <div className="space-y-0.5">
                          <span className="text-xs font-semibold text-text block">
                            {t('account.currency', 'Currency')}
                          </span>
                          <span className="text-[11px] text-muted">{currency}</span>
                        </div>
                        <Button variant="outline" size="sm" onClick={toggleCurrency}>
                          {t('account.switchCurrency', 'Switch')}
                        </Button>
                      </div>

                      <div className="p-4 rounded-[var(--radius-button)] bg-bg border border-border flex items-center justify-between">
                        <div className="space-y-0.5">
                          <span className="text-xs font-semibold text-text block">
                            {t('account.language', 'Language')}
                          </span>
                          <span className="text-[11px] text-muted uppercase">
                            {t(`account.languageDisplay.${language}`, 'English (EN)')}
                          </span>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setLanguage(language === 'en' ? 'km' : 'en')}
                        >
                          {t(`account.languageSwitch.${language}`, 'English')}
                        </Button>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </main>
        </div>
      </div>

      {selectedBookingForDetail && (
        <Modal
          isOpen={true}
          onClose={() => setSelectedBookingForDetail(null)}
          title={`${t('account.voucherModalTitle', 'Reservation Voucher')} #${selectedBookingForDetail.id}`}
          subtitle={t('account.voucherModalSubtitle', 'Official Solara Guest Receipt')}
          maxWidth="2xl"
        >
          <div className="space-y-6 text-xs text-left">
            <div className="p-4 rounded-[var(--radius-button)] bg-bg border border-border flex flex-col sm:flex-row justify-between items-start gap-4">
              <div>
                <h4 className="text-base font-serif font-bold text-text">
                  {selectedBookingForDetail.roomName}
                </h4>
                <p className="text-xs text-gold">{selectedBookingForDetail.resortName}</p>
                <p className="text-muted mt-1">
                  {t('common.date', 'Dates')}: {selectedBookingForDetail.checkIn} {t('common.dateRangeTo', 'to')} {selectedBookingForDetail.checkOut} ({formatNights(selectedBookingForDetail.nights, language)})
                </p>
                <p className="text-muted">
                  {t('search.guestsRooms', 'Guests')}: {selectedBookingForDetail.guests.adults} {t('search.adults', 'Adults')}, {selectedBookingForDetail.guests.children} {t('search.children', 'Children')}
                </p>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-muted block uppercase">{t('common.status', 'Status')}</span>
                <span className="font-bold text-emerald-400 uppercase tracking-wider">
                  {selectedBookingForDetail.paymentStatus === 'paid' ? t('account.paid', 'paid') : selectedBookingForDetail.paymentStatus}
                </span>
              </div>
            </div>

            <div className="space-y-2 py-3 border-y border-border">
              <div className="flex justify-between text-muted">
                <span>{t('booking.roomCharges', 'Room Base Charges')}</span>
                <span>{formatCurrency(selectedBookingForDetail.pricing.nightsTotal, currency)}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>{t('booking.serviceFee', 'Resort Service Fee')}</span>
                <span>{formatCurrency(selectedBookingForDetail.pricing.serviceFee, currency)}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>{t('booking.tax', 'Government Tax & Levies')}</span>
                <span>{formatCurrency(selectedBookingForDetail.pricing.tax, currency)}</span>
              </div>
              <div className="flex justify-between text-text font-bold text-sm pt-2 border-t border-border/60">
                <span>{t('common.totalDue', 'Total Settled')}</span>
                <span className="text-gold font-serif text-base">
                  {formatCurrency(selectedBookingForDetail.pricing.totalUSD, currency)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-3 pt-2">
              {bookingNeedsPayment(selectedBookingForDetail) && (
                <Button
                  variant="gold"
                  size="sm"
                  disabled={paymentNavigatingId === selectedBookingForDetail.apiId}
                  onClick={() => goToCompletePayment(selectedBookingForDetail)}
                >
                  {t('account.completePayment', 'Complete Payment')}
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  window.print();
                }}
              >
                {t('account.printVoucher', 'Print Voucher')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedBookingForDetail(null)}
              >
                {t('common.close', 'Close')}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      <RescheduleBookingModal
        open={Boolean(rescheduleBooking)}
        booking={rescheduleBooking}
        currency={currency}
        t={t}
        language={language}
        onClose={() => setRescheduleBooking(null)}
        onSuccess={async () => {
          addToast(t('reschedule.success', 'Your stay dates have been updated.'), 'success');
          await refreshMyBookings();
        }}
        onPaymentRequired={(mapped, hint) => {
          addToast(
            t('reschedule.payBalance', 'Please complete the updated balance to confirm your new dates.'),
            'info'
          );
          const apiId = mapped?.apiId ?? rescheduleBooking?.apiId;
          const path =
            typeof hint === 'string' && hint.startsWith('/')
              ? hint
              : apiId
                ? `/payment?bookingId=${apiId}`
                : null;
          if (path) navigate(path);
        }}
      />

      <ReviewFormModal
        isOpen={Boolean(bookingForReview)}
        booking={bookingForReview}
        onClose={() => setBookingForReview(null)}
        t={t}
        language={language}
        onSubmitted={async () => {
          addToast(t('home.reviewSubmitted', 'Thank you for your review. It has been submitted and is awaiting approval.'), 'success');
          await refreshMyBookings();
          await reloadMyGuestReviews();
        }}
      />

      <ReviewFormModal
        isOpen={Boolean(editingReview)}
        editingReview={editingReview}
        onClose={() => setEditingReview(null)}
        t={t}
        language={language}
        onSubmitted={async () => {
          addToast(t('account.reviewUpdated', 'Review updated.'), 'success');
          await reloadMyGuestReviews();
          invalidateMessages();
          await reloadMessages();
        }}
      />

      <DishReviewFormModal
        isOpen={Boolean(editingDishMessage)}
        onClose={() => setEditingDishMessage(null)}
        dish={editingDishMessage?.dish}
        editingReview={editingDishMessage?.review}
        dishId={editingDishMessage?.dishId}
        t={t}
        language={language}
        onSubmitted={async () => {
          addToast(t('account.reviewUpdated', 'Review updated.'), 'success');
          invalidateMessages();
          await reloadMessages();
        }}
      />
    </div>
    </PageDataGate>
  );
};
