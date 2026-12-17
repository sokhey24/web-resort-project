import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ROUTES } from '../../config/routes.js';
import { DINING_PAGE_IMAGES, DINING_SPACE_GALLERY } from '../../constants/diningPageImages.js';
import { useApp } from '../../context/AppContext.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { DINING_RESTAURANTS } from '../../data/diningData.js';
import { DiningHero } from '../../components/dining/DiningHero.jsx';
import { DiningLocationBar } from '../../components/dining/DiningLocationBar.jsx';
import { UnifiedMenuGrid } from '../../components/dining/UnifiedMenuGrid.jsx';
import { RestaurantSpace } from '../../components/dining/RestaurantSpace.jsx';
import { DiningReviewsSection } from '../../components/dining/DiningReviewsSection.jsx';
import { useHashScroll } from '../../hooks/useHashScroll.js';
import { ReservationCTA } from '../../components/dining/ReservationCTA.jsx';
import { CardlistSummaryOrder } from './CardlistSummaryOrder.jsx';
import { useDiningCart } from './useDiningCart.js';
import { useDiningCheckout } from '../../hooks/useDiningCheckout.js';
import { useWebsiteContent } from '../../hooks/useWebsiteContent.js';
import { useDiningMenu } from '../../hooks/useDiningMenu.js';
import { useBranches } from '../../hooks/useCatalog.js';
import { PageDataGate } from '../../components/common/PageDataGate.jsx';
import { resolveLiveMarketingList, selectDiningSpaceContent } from '../../util/marketingContent.js';
import { resolveActivityImage } from '../../util/media.js';
import { useDocumentMeta } from '../../hooks/useDocumentMeta.js';

function dishSearchBlob(dish) {
  const parts = [
    dish.name,
    dish.description,
    dish.categoryName,
    dish.categoryLabel,
    ...(Array.isArray(dish.ingredients) ? dish.ingredients : []),
    ...(Array.isArray(dish.dietary) ? dish.dietary : []),
  ];
  return parts.filter(Boolean).join(' ').toLowerCase();
}

function isVegetarianDish(dish) {
  if (dish.is_vegetarian === true || dish.isVegetarian === true) return true;
  const blob = dishSearchBlob(dish);
  if (blob.includes('vegetarian') || blob.includes('vegan')) return true;
  return Array.isArray(dish.dietary) && dish.dietary.some((x) => /vegetarian|vegan/i.test(String(x)));
}

function isSpicyDish(dish) {
  if (dish.is_spicy === true || dish.isSpicy === true) return true;
  const level = Number(dish.spice_level ?? dish.spiceLevel ?? 0);
  if (level > 0) return true;
  const blob = dishSearchBlob(dish);
  return blob.includes('spicy') || blob.includes('chili') || blob.includes('chilli');
}

function isSignatureDish(dish) {
  return Boolean(
    dish.is_signature ||
      dish.isSignature ||
      dish.isChefsPick ||
      dish.is_featured ||
      dish.isFeatured
  );
}

export const DiningPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeDietary, setActiveDietary] = useState('all');
  const { addToast, t, currency, user, bookings, localize, language, bookingDraft } = useApp();
  const { diningVenues: cmsVenues, loading: cmsLoading, grouped } = useWebsiteContent();
  const { branches, loading: branchesLoading } = useBranches({ per_page: 50 });

  const categoryFromUrl = searchParams.get('category') || 'all';

  const diningBranches = useMemo(
    () => branches.filter((b) => b.hasDining !== false),
    [branches]
  );

  const activeBranchId = useMemo(() => {
    const fromUrl = searchParams.get('branch_id');
    if (fromUrl) return String(fromUrl);
    if (bookingDraft?.branchId) return String(bookingDraft.branchId);
    return 'all';
  }, [searchParams, bookingDraft?.branchId]);

  const selectedBranch = useMemo(
    () => branches.find((b) => String(b.id) === String(activeBranchId)),
    [branches, activeBranchId]
  );

  const {
    categories: foodCategories,
    menuItems,
    loading: menuLoading,
    error: menuError,
    reload: reloadMenu,
  } = useDiningMenu({
    branchId: activeBranchId,
    strictBranch: activeBranchId !== 'all',
  });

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

  const cmsVenueList = useMemo(
    () => resolveLiveMarketingList(cmsVenues, cmsLoading).items,
    [cmsVenues, cmsLoading]
  );

  const diningSpace = useMemo(
    () => selectDiningSpaceContent(grouped, { t, language }),
    [grouped, t, language]
  );

  const venueCatalog = useMemo(() => {
    const cms = cmsVenueList;
    if (cms.length > 0) {
      return cms.map((v) => {
        const item = localize ? localize(v) : v;
        return {
          id: v.id,
          label: item.name || v.name,
          image: resolveActivityImage(v.image) || v.image,
          cuisine: item.cuisine,
          description: item.description,
          hours: item.hours,
          priceLevel: v.priceLevel,
        };
      });
    }
    return DINING_RESTAURANTS.map((r) => ({ ...r, image: null, cuisine: '', description: '', hours: '', priceLevel: '' }));
  }, [cmsVenueList, localize]);

  const diningShareImage = useMemo(() => {
    const fromVenue = venueCatalog.find((v) => v.image)?.image;
    if (fromVenue) return resolveActivityImage(fromVenue) || fromVenue;
    return resolveActivityImage(DINING_PAGE_IMAGES.hero) || undefined;
  }, [venueCatalog]);

  useDocumentMeta({
    title: t('dining.pageTitle', 'Gastronomy by the Sea & Forest'),
    description: t(
      'dining.pageSubtitle',
      'Savor wild Andaman seafood, royal court recipes, and hand-foraged botanical cocktails.'
    ),
    canonicalPath: `${location.pathname}${location.search}`,
    ogImage: diningShareImage,
  });

  const scrollToId = useHashScroll(['table-reservation', 'menu-section']);

  const handleAddToCart = useCallback(
    (dish) => {
      const added = addToCart(dish);
      if (added) {
        addToast?.(t('dining.addedToCart', 'Added to your order'), 'success', 1500);
      }
    },
    [addToCart, addToast, t]
  );

  const { checkoutLoading, handleCheckoutConfirm, activeBooking } = useDiningCheckout({
    cartItems,
    clearCart,
    addToast,
    t,
    user,
    bookings,
  });

  const liveMenuDishes = useMemo(
    () => menuItems.filter((d) => d.isAvailable !== false),
    [menuItems]
  );

  const dishCategories = useMemo(() => {
    const allLabel = t('dining.category.all', 'All');
    const fromApi = foodCategories.map((cat) => ({
      id: String(cat.id),
      label: cat.name,
    }));
    return [{ id: 'all', label: allLabel }, ...fromApi];
  }, [foodCategories, t]);

  const resolveCategoryLabel = useCallback(
    (dish) => dish.categoryLabel || dish.categoryName || '',
    []
  );

  const filteredDishes = useMemo(() => {
    let list = liveMenuDishes;

    if (categoryFromUrl !== 'all') {
      list = list.filter(
        (item) =>
          String(item.food_category_id || item.categoryId || item.category) === String(categoryFromUrl)
      );
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (item) =>
          item.name?.toLowerCase().includes(q) || item.description?.toLowerCase().includes(q)
      );
    }

    if (activeDietary === 'vegetarian') list = list.filter(isVegetarianDish);
    if (activeDietary === 'spicy') list = list.filter(isSpicyDish);
    if (activeDietary === 'signature') list = list.filter(isSignatureDish);

    return list;
  }, [liveMenuDishes, categoryFromUrl, searchQuery, activeDietary]);

  useEffect(() => {
    const known = dishCategories.some((c) => c.id === categoryFromUrl);
    if (!known && categoryFromUrl !== 'all') {
      const params = new URLSearchParams(searchParams);
      params.delete('category');
      setSearchParams(params, { replace: true });
    }
  }, [dishCategories, categoryFromUrl, searchParams, setSearchParams]);

  const handleBranchChange = useCallback(
    (newBranchId) => {
      const params = new URLSearchParams(searchParams);
      params.set('branch_id', newBranchId === 'all' ? 'all' : String(newBranchId));
      params.delete('category');
      setSearchParams(params);
    },
    [searchParams, setSearchParams]
  );

  const handleCategoryChange = useCallback(
    (catId) => {
      const params = new URLSearchParams(searchParams);
      if (catId === 'all') {
        params.delete('category');
      } else {
        params.set('category', String(catId));
      }
      setSearchParams(params);
    },
    [searchParams, setSearchParams]
  );

  const handleResetFilters = useCallback(() => {
    setSearchQuery('');
    setActiveDietary('all');
    const params = new URLSearchParams(searchParams);
    params.delete('category');
    setSearchParams(params);
  }, [searchParams, setSearchParams]);

  const handleViewDish = useCallback(
    (dish) => {
      const params = new URLSearchParams();
      if (activeBranchId) params.set('branch_id', String(activeBranchId));
      const query = params.toString();
      navigate(`${ROUTES.menuDetail(dish.id)}${query ? `?${query}` : ''}`);
    },
    [activeBranchId, navigate]
  );

  return (
    <PageDataGate
      loading={cmsLoading || branchesLoading || menuLoading}
      message={t('dining.loadingMenu', 'Setting the table…')}
    >
    <div className="w-full bg-bg relative">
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

      <DiningHero
        image={DINING_PAGE_IMAGES.hero}
        eyebrow={t('dining.heroEyebrow', 'DINING AT SOLARA')}
        title={t(
          'dining.heroTitle',
          'Mark the season and Khmer classics, explore the way Cambodia eats.'
        )}
        bookLabel={t('dining.bookTable', 'Book a table')}
        menuLabel={t('dining.browseFullMenu', 'Browse Full Menu')}
        onBookTable={() => scrollToId('table-reservation')}
        onViewMenu={() => scrollToId('menu-section')}
      />

      {cmsVenueList.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 border-b border-border">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block mb-2">
              {t('home.diningTag', 'Epicurean Artistry')}
            </span>
            <h2 className="text-2xl sm:text-3xl font-serif font-bold text-text">
              {t('home.diningVenuesTitle', 'Our Restaurants & Lounges')}
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {venueCatalog.map((venue) => (
              <article
                key={venue.id}
                className="group bg-surface border border-border hover:border-gold/40 rounded-[var(--radius-card)] overflow-hidden flex flex-col"
              >
                {venue.image && (
                  <div className="relative aspect-[4/3] overflow-hidden bg-slate-900">
                    <img
                      src={venue.image}
                      alt={venue.label}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                      loading="lazy"
                    />
                    {venue.cuisine && (
                      <span className="absolute top-3 left-3 text-[10px] uppercase tracking-wider text-gold-light bg-slate-950/80 px-2 py-1 rounded">
                        {venue.cuisine}
                      </span>
                    )}
                  </div>
                )}
                <div className="p-4 flex-1 flex flex-col gap-2">
                  <h3 className="font-serif font-semibold text-text group-hover:text-gold transition-colors">
                    {venue.label}
                  </h3>
                  {venue.description && (
                    <p className="text-[11px] text-muted line-clamp-3 leading-relaxed">{venue.description}</p>
                  )}
                  <div className="mt-auto pt-2 flex justify-between text-[11px] text-muted border-t border-border">
                    <span>{venue.hours}</span>
                    {venue.priceLevel && <span className="text-gold font-semibold">{venue.priceLevel}</span>}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <DiningLocationBar
        activeBranchId={activeBranchId}
        selectedBranch={selectedBranch}
        diningBranches={diningBranches}
        allBranches={branches}
        onBranchChange={handleBranchChange}
        t={t}
      />

      <UnifiedMenuGrid
        branchId={activeBranchId}
        activeBranch={selectedBranch}
        categories={dishCategories}
        activeCategory={categoryFromUrl}
        onCategoryChange={handleCategoryChange}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        activeDietary={activeDietary}
        onDietaryChange={setActiveDietary}
        dishes={filteredDishes}
        currency={currency}
        language={language}
        t={t}
        loading={menuLoading}
        menuEmpty={!menuLoading && !menuError && liveMenuDishes.length === 0}
        onAddToCart={handleAddToCart}
        onViewDish={handleViewDish}
        resolveCategoryLabel={resolveCategoryLabel}
        onResetFilters={handleResetFilters}
      />

      {menuError && (
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 pb-8">
          <ErrorState
            title={t('dining.menuLoadError', 'Unable to load menu')}
            message={menuError}
            onRetry={reloadMenu}
            retryText={t('common.tryAgain', 'Try Again')}
          />
        </div>
      )}

      <RestaurantSpace
        photos={diningSpace.photos?.length ? diningSpace.photos : DINING_SPACE_GALLERY}
        eyebrow={diningSpace.eyebrow}
        title={diningSpace.title}
        subtitle={diningSpace.subtitle}
        closeLabel={t('common.close', 'Close')}
      />

      <DiningReviewsSection t={t} language={language} user={user} />

      <ReservationCTA
        t={t}
        addToast={addToast}
        activeBranchId={activeBranchId !== 'all' ? activeBranchId : undefined}
        activeBranchName={selectedBranch?.name}
      />

      <div className="pb-page-safe" />
    </div>
    </PageDataGate>
  );
};
