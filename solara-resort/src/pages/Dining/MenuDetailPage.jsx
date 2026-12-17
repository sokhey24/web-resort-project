import React, { useCallback, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { deleteMyDishReview } from '../../services/api/reviewsApi.js';
import { useDishReviews } from '../../hooks/useDishReviews.js';
import { DishReviewFormModal } from '../../components/reviews/DishReviewFormModal.jsx';
import { CustomerAuthGateModal } from '../../components/auth/CustomerAuthGateModal.jsx';
import { getApiErrorMessage } from '../../services/api/errors.js';
import { useDiningCheckout } from '../../hooks/useDiningCheckout.js';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useApp } from '../../context/AppContext.jsx';
import { ROUTES } from '../../config/routes.js';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { FoodDetail } from './FoodDetail.jsx';
import { FoodDetailReviews } from './FoodDetailReviews.jsx';
import { FoodRelated } from './FoodRelated.jsx';
import { CardlistSummaryOrder, DINING_CART_OPEN_EVENT } from './CardlistSummaryOrder.jsx';
import { useDiningCart } from './useDiningCart.js';
import { useDiningMenu, useMenuItem } from '../../hooks/useDiningMenu.js';
import { clampDiningQuantity } from './diningCartLimits.js';
import { SITE_PAGE_TOP_STYLE } from '../../util/layoutMetrics.js';
import { UnifiedPageLoader } from '../../components/common/UnifiedPageLoader.jsx';
import { useDocumentMeta } from '../../hooks/useDocumentMeta.js';
import { resolveActivityImage } from '../../util/media.js';
import { DINING_PAGE_IMAGES } from '../../constants/diningPageImages.js';
import { useReviewPolicy } from '../../hooks/useReviewPolicy.js';

/** Dish view page: FoodDetail + FoodRelated at `/dining/menu/:dishId` */
export const MenuDetailPage = () => {
  const { dishId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { t, currency, addToast, user, bookings, language, localize } = useApp();
  const [addToCartLoading, setAddToCartLoading] = useState(false);
  const [reviewsListPage, setReviewsListPage] = useState(1);
  const [writeReviewOpen, setWriteReviewOpen] = useState(false);
  const [editingDishReview, setEditingDishReview] = useState(null);
  const [authGateOpen, setAuthGateOpen] = useState(false);
  const [deleteReviewLoading, setDeleteReviewLoading] = useState(false);

  const {
    items: cartItems,
    addToCart,
    increment,
    decrement,
    removeItem,
    clearCart,
    total: cartTotal,
    totalCount,
  } = useDiningCart();

  const branchFromUrl = useMemo(
    () => new URLSearchParams(location.search).get('branch_id'),
    [location.search]
  );

  const queryClient = useQueryClient();
  const { isDishAutoPublish } = useReviewPolicy();
  const { dish, loading, error, notFound, reload } = useMenuItem(dishId);

  const relatedBranchId = useMemo(() => {
    if (branchFromUrl && branchFromUrl !== 'all') {
      return branchFromUrl;
    }
    if (dish?.branchId != null) {
      return String(dish.branchId);
    }
    return 'all';
  }, [branchFromUrl, dish?.branchId]);

  const { menuItems } = useDiningMenu({
    branchId: relatedBranchId,
    strictBranch: relatedBranchId !== 'all',
    enabled: Boolean(dish),
  });

  const localizedMenuItems = useMemo(
    () => (localize ? menuItems.map((item) => localize(item)) : menuItems),
    [menuItems, localize]
  );

  const {
    reviews: dishReviewsList,
    summary: dishReviewsSummary,
    distribution: dishReviewsDistribution,
    pagination: dishReviewsPagination,
    myReviews: myDishReviews,
    myReview: myDishReview,
    eligibility: dishReviewEligibility,
    loading: dishReviewsLoading,
    error: dishReviewsError,
    reload: reloadDishReviews,
    invalidate: invalidateDishReviews,
  } = useDishReviews(dishId, {
    user,
    page: reviewsListPage,
    perPage: 10,
    enabled: Boolean(dishId),
    language,
    t,
  });

  const displayDish = useMemo(() => {
    if (!dish) return dish;
    const row = localize ? localize(dish) : dish;
    const totalReviews = dishReviewsSummary?.total_reviews;
    const avg = dishReviewsSummary?.average_rating;
    const hasApprovedReviews =
      Number(totalReviews) > 0 && avg != null && Number.isFinite(Number(avg));
    return {
      ...row,
      reviewSummary: dishReviewsSummary ?? null,
      reviewCount: totalReviews != null ? Number(totalReviews) : null,
      rating: hasApprovedReviews ? Number(avg) : null,
      reviews: dishReviewsList,
    };
  }, [dish, localize, dishReviewsSummary, dishReviewsList]);

  const menuDetailMeta = useMemo(() => {
    if (!dish) {
      return {
        title: t('dining.pageTitle', 'Gastronomy by the Sea & Forest'),
        description: t('dining.pageSubtitle'),
        ogImage: resolveActivityImage(DINING_PAGE_IMAGES.hero) || undefined,
      };
    }
    const row = localize ? localize(dish) : dish;
    const title = row.name || t('dining.pageTitle');
    const rawDesc = row.description || '';
    const description =
      String(rawDesc).trim().slice(0, 200) || t('dining.pageSubtitle');
    const image = row.image || row.imageUrl || row.photo;
    return {
      title,
      description,
      ogImage: resolveActivityImage(image) || resolveActivityImage(DINING_PAGE_IMAGES.hero) || undefined,
    };
  }, [dish, localize, t]);

  useDocumentMeta({
    title: menuDetailMeta.title,
    description: menuDetailMeta.description,
    canonicalPath: `${location.pathname}${location.search}`,
    ogImage: menuDetailMeta.ogImage,
  });

  const handleAddToCart = useCallback(
    (quantityOrTarget, maybeQuantity) => {
      const qty =
        typeof quantityOrTarget === 'number'
          ? clampDiningQuantity(quantityOrTarget)
          : clampDiningQuantity(maybeQuantity ?? 1);

      const payload =
        quantityOrTarget && typeof quantityOrTarget === 'object'
          ? quantityOrTarget
          : menuItems.find((item) => String(item.id) === String(quantityOrTarget)) || dish;

      if (!payload?.id || payload.isAvailable === false) return;

      setAddToCartLoading(true);
      const added = addToCart(payload, { quantity: qty });
      setAddToCartLoading(false);

      if (added) {
        addToast?.(t('dining.addedToCart', 'Added to your order'), 'success', 1500);
        window.dispatchEvent(new CustomEvent(DINING_CART_OPEN_EVENT));
      }
    },
    [addToCart, addToast, t, dish, menuItems]
  );

  const handleReviewSubmitted = useCallback(
    (submittedReview) => {
      const isPublished =
        submittedReview?.status === 'approved' ||
        (submittedReview?.status == null && isDishAutoPublish);

      addToast?.(
        t(
          isPublished ? 'home.reviewPublished' : 'home.reviewSubmitted',
          isPublished
            ? 'Thank you! Your review is now published.'
            : 'Thank you for your review. It has been submitted and is awaiting approval.'
        ),
        'success',
        4000
      );
      invalidateDishReviews();
      if (isPublished && dishId) {
        const idKey = String(dishId);
        queryClient.invalidateQueries({ queryKey: ['dining', 'menu-item', idKey] });
        queryClient.invalidateQueries({ queryKey: ['dining', 'menu-items'] });
        reload();
        reloadDishReviews();
      }
    },
  [addToast, t, invalidateDishReviews, reloadDishReviews, isDishAutoPublish, dishId, queryClient, reload]
  );

  const handleDeletePendingReview = useCallback(
    async (review) => {
      if (!review?.id) return;
      const ok = window.confirm(
        t('dining.dishReviewDeleteConfirm', 'Delete this review? This cannot be undone.')
      );
      if (!ok) return;
      setDeleteReviewLoading(true);
      try {
        await deleteMyDishReview(review.id);
        addToast?.(t('account.reviewDeleted', 'Review removed.'), 'success', 2500);
        invalidateDishReviews();
      } catch (err) {
        addToast?.(getApiErrorMessage(err, t('account.reviewDeleteFailed', 'Unable to delete review.')), 'error');
      } finally {
        setDeleteReviewLoading(false);
      }
    },
    [addToast, invalidateDishReviews, t]
  );

  const { checkoutLoading, handleCheckoutConfirm, activeBooking } = useDiningCheckout({
    cartItems,
    clearCart,
    addToast,
    t,
    user,
    bookings,
  });

  if (loading) {
    return <UnifiedPageLoader message={t('dining.menuLoading', 'Loading menu…')} />;
  }

  if (error) {
    return (
      <div
        className="w-full min-h-screen bg-bg pb-page-safe max-w-3xl mx-auto px-4"
        style={SITE_PAGE_TOP_STYLE}
      >
        <ErrorState
          title={t('dining.menuLoadError', 'Unable to load menu')}
          message={error}
          onRetry={reload}
          retryText={t('common.tryAgain', 'Try again')}
        />
      </div>
    );
  }

  if (notFound || !dish) {
    return (
      <div
        className="w-full min-h-screen bg-bg pb-page-safe max-w-3xl mx-auto px-4"
        style={SITE_PAGE_TOP_STYLE}
      >
        <EmptyState
          title={t('dining.dishNotFoundTitle', 'Dish not found')}
          description={t('dining.dishNotFoundDesc', 'This menu item may have been removed or the link is incorrect.')}
        />
        <div className="text-center mt-8">
          <Button variant="outline" size="sm" onClick={() => navigate(ROUTES.menuList)}>
            {t('dining.backToMenu', 'Back to menu')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-h-screen bg-bg pb-page-safe relative" style={SITE_PAGE_TOP_STYLE}>
      <CardlistSummaryOrder
        items={cartItems}
        currency={currency}
        t={t}
        onIncrement={increment}
        onDecrement={decrement}
        onRemove={removeItem}
        onCheckoutConfirm={handleCheckoutConfirm}
        onCartClear={clearCart}
        checkoutLoading={checkoutLoading}
        total={cartTotal}
        totalCount={totalCount}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => {
            const q = branchFromUrl ? `?branch_id=${encodeURIComponent(branchFromUrl)}` : '';
            navigate(`${ROUTES.dining}${q}`);
          }}
          className="pill-btn-km-safe inline-flex items-center gap-2 min-h-[44px] px-3 py-2 text-xs md:text-sm font-medium leading-normal whitespace-nowrap text-muted hover:text-primary transition-colors cursor-pointer mb-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 rounded-full border border-border/60 bg-surface/80 hover:border-gold/40"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden />
          {t('dining.backToDining', 'Back to Dining')}
        </button>

        {!dish.isAvailable && (
          <div
            className="mb-8 rounded-[var(--radius-card)] border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-text-secondary"
            role="status"
          >
            {t(
              'dining.dishUnavailableDesc',
              'This dish is currently unavailable. Please choose another item from the menu.'
            )}
          </div>
        )}

        <FoodDetail
          dish={displayDish}
          t={t}
          currency={currency}
          headingAs="h1"
          onAddToCart={handleAddToCart}
          onViewMenu={() => navigate(ROUTES.menuList)}
          addToCartLoading={addToCartLoading}
        />

        <FoodDetailReviews
          dish={displayDish}
          t={t}
          language={language}
          reviews={dishReviewsList}
          summary={dishReviewsSummary}
          distribution={dishReviewsDistribution}
          pagination={dishReviewsPagination}
          myReviews={myDishReviews}
          myReview={myDishReview}
          eligibility={dishReviewEligibility}
          isAuthenticated={Boolean(user)}
          loading={dishReviewsLoading}
          error={dishReviewsError}
          onRetry={reloadDishReviews}
          onOpenWriteModal={() => {
            setEditingDishReview(null);
            setWriteReviewOpen(true);
          }}
          onOpenSignIn={() => setAuthGateOpen(true)}
          onEditPendingReview={(review) => {
            setEditingDishReview(review);
            setWriteReviewOpen(true);
          }}
          onDeletePendingReview={handleDeletePendingReview}
          deletePendingLoading={deleteReviewLoading}
          onAllReviewsPageChange={setReviewsListPage}
        />

        <DishReviewFormModal
          isOpen={writeReviewOpen}
          onClose={() => {
            setWriteReviewOpen(false);
            setEditingDishReview(null);
          }}
          dish={displayDish}
          dishId={dishId}
          editingReview={editingDishReview}
          t={t}
          language={language}
          onSubmitted={handleReviewSubmitted}
        />

        <CustomerAuthGateModal
          isOpen={authGateOpen}
          onClose={() => setAuthGateOpen(false)}
          t={t}
          titleKey="dining.dishReviewAuthTitle"
          descKey="dining.dishReviewAuthDesc"
          titleFallback={t('dining.dishReviewSignIn', 'Sign in to write a review')}
          descFallback={t(
            'dining.dishReviewAuthDesc',
            'Sign in or create an account to rate this dish and share your experience.'
          )}
        />

        <FoodRelated
          currentDish={displayDish ?? dish}
          dishes={localizedMenuItems}
          currency={currency}
          t={t}
          language={language}
          branchIdForBrowse={relatedBranchId}
          onSelectDish={(id) => {
            const q = relatedBranchId
              ? `?branch_id=${encodeURIComponent(relatedBranchId)}`
              : '';
            navigate(`${ROUTES.menuDetail(id)}${q}`);
          }}
          onAddToCart={handleAddToCart}
        />
      </div>
    </div>
  );
};
