import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
  Phone,
  Mail,
  MapPin,
  CheckCircle2,
  Clock,
  ShieldCheck,
  MessageCircle,
} from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { UnifiedPageLoader } from '../../components/common/UnifiedPageLoader.jsx';
import { CatalogNightlyPrice } from '../../components/catalog/CatalogNightlyPrice.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { useBranchDetail, useRoomTypes } from '../../hooks/useCatalog.js';
import { useGuestReviews } from '../../hooks/useGuestReviews.js';
import { useActivitiesCatalog } from '../../hooks/useActivitiesCatalog.js';
import { FavoriteButton } from '../../components/catalog/FavoriteButton.jsx';
import { BranchRelated } from '../../related/BranchRelated.jsx';
import { MARKETING_IMAGES } from '../../constants/marketingImages.js';
import { BranchConciergeModal } from '../../components/branch/BranchConciergeModal.jsx';
import {
  SECTION_NAV,
  localizedBranchName,
  localizedDescription,
  BranchHeroGallery,
  BranchPrivileges,
  BranchAccommodations,
  BranchDiningShowcase,
  BranchExperiences,
  BranchLocationMap,
  BranchReviews,
} from '../../components/branch/detail/index.js';
import { useBookingDraft } from '../../hooks/useBookingDraft.js';
import { resolveBranchStayCriteria, buildBranchBookingPath } from '../../util/branchBooking.js';
import { BOOKING_AUTH_GATE } from '../../util/customerAuthOptions.js';
import {
  filterBranchRoomsByGuests,
  filterBranchRoomsByType,
  getBranchRoomTypeFilterOptions,
} from '../../components/branch/branchRoomFilters.js';
import { useDocumentMeta } from '../../hooks/useDocumentMeta.js';
import { useHashScroll } from '../../hooks/useHashScroll.js';
import { resolveActivityImage } from '../../util/media.js';
import { BranchDiningMenuSection } from '../../components/branch/detail/BranchDiningMenuSection.jsx';
import { CardlistSummaryOrder } from '../Dining/CardlistSummaryOrder.jsx';
import { useDiningCart } from '../Dining/useDiningCart.js';
import { useDiningCheckout } from '../../hooks/useDiningCheckout.js';

export const BranchDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const locationHash = location.hash;
  useHashScroll(['branch-reviews']);
  const { currency, addToast, t, language, ensureCustomerAuthenticated, user, bookings, refreshMyBookings } =
    useApp();

  const {
    items: cartItems,
    increment,
    decrement,
    removeItem,
    clearCart,
    total: cartTotal,
    totalCount,
  } = useDiningCart();

  const { checkoutLoading, handleCheckoutConfirm, activeBooking } = useDiningCheckout({
    cartItems,
    clearCart,
    addToast,
    t,
    user,
    bookings,
  });
  const { bookingDraft, beginBranchRoomBooking, primeBranchStay } = useBookingDraft();

  const {
    resort: branch,
    rooms: branchRooms,
    roomsLoading,
    branchError,
    branchErrorStatus,
    roomsError,
    roomsErrorStatus,
    refetchBranch,
    refetchRooms,
    reload: reloadFacility,
    isFacilityCriticalLoading,
    isFacilityReady,
  } = useBranchDetail(id);
  const roomTypesParams = useMemo(() => {
    if (!id) return { per_page: 100 };
    const params = { per_page: 100, branch_id: id, assignable_to_branch: 1 };
    if (branch?.resortId) params.resort_id = branch.resortId;
    return params;
  }, [id, branch?.resortId]);
  const { roomTypes: catalogRoomTypes } = useRoomTypes(roomTypesParams);
  const { activities } = useActivitiesCatalog();
  const [reviewsListPage, setReviewsListPage] = useState(1);
  const {
    reviews: branchGuestReviews,
    summary: reviewSummary,
    loading: reviewsLoading,
    error: reviewsError,
    reload: reloadBranchReviews,
    pagination: reviewsPagination,
  } = useGuestReviews(
    {
      status: 'approved',
      branch_id: branch?.id,
      page: reviewsListPage,
      per_page: 8,
    },
    { enabled: Boolean(branch?.id) }
  );

  const [activePhoto, setActivePhoto] = useState('');
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('overview');
  const [roomFilter, setRoomFilter] = useState('all');
  const [stayGuestFilter, setStayGuestFilter] = useState(null);
  const [stayCriteria, setStayCriteria] = useState(() => resolveBranchStayCriteria(null, null));
  const [conciergeModalOpen, setConciergeModalOpen] = useState(false);
  const subNavRef = useRef(null);

  useEffect(() => {
    if (branch?.gallery?.[0]) {
      setActivePhoto(branch.gallery[0]);
    } else if (branch?.featuredImage) {
      setActivePhoto(branch.featuredImage);
    }
  }, [branch?.id, branch?.gallery, branch?.featuredImage]);

  useEffect(() => {
    setRoomFilter('all');
    setStayGuestFilter(null);
    setReviewsListPage(1);
  }, [branch?.id]);

  useEffect(() => {
    if (!user) return;
    refreshMyBookings();
  }, [user, branch?.id, refreshMyBookings]);

  useEffect(() => {
    if (!branch?.id) return;
    const stay = resolveBranchStayCriteria(null, bookingDraft);
    setStayCriteria((prev) => {
      if (
        prev.checkIn === stay.checkIn &&
        prev.checkOut === stay.checkOut &&
        prev.adults === stay.adults &&
        prev.children === stay.children &&
        prev.roomsCount === stay.roomsCount
      ) {
        return prev;
      }
      return stay;
    });
    primeBranchStay(branch, stay);
  }, [branch?.id, bookingDraft, primeBranchStay]);

  useEffect(() => {
    if (roomFilter === 'all') return;
    const options = getBranchRoomTypeFilterOptions(branchRooms, catalogRoomTypes, {
      branchId: branch?.id,
      resortId: branch?.resortId,
    });
    if (!options.some((opt) => opt.value === roomFilter)) {
      setRoomFilter('all');
    }
  }, [branchRooms, catalogRoomTypes, branch?.id, branch?.resortId, roomFilter]);

  const sectionElementId = useCallback((sectionKey) => {
    if (sectionKey === 'accommodations') return 'available-rooms';
    return `branch-${sectionKey}`;
  }, []);

  // Honour deep links such as /facilities/3#available-rooms once the branch content has rendered.
  useEffect(() => {
    if (!branch?.id || !locationHash) return undefined;
    const rawTarget = locationHash.replace(/^#/, '');
    let targetId = rawTarget;
    try {
      targetId = decodeURIComponent(rawTarget);
    } catch {
      /* keep raw hash */
    }
    const timer = window.setTimeout(() => {
      document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [branch?.id, locationHash]);

  useEffect(() => {
    if (!branch?.id) return undefined;

    const sectionIds = SECTION_NAV.map((item) => sectionElementId(item.id));
    const observers = [];

    sectionIds.forEach((sectionId) => {
      const el = document.getElementById(sectionId);
      if (!el) return;

      const observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) {
            const navKey =
              sectionId === 'available-rooms' ? 'accommodations' : sectionId.replace('branch-', '');
            setActiveSection(navKey);
          }
        },
        { rootMargin: '-35% 0px -55% 0px', threshold: 0 }
      );

      observer.observe(el);
      observers.push(observer);
    });

    return () => observers.forEach((observer) => observer.disconnect());
  }, [branch?.id, sectionElementId]);

  const handleShare = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href);
      addToast(t('toast.linkCopied', 'Location link copied to clipboard'), 'success');
    }
  };

  const scrollToSection = useCallback(
    (sectionId) => {
      const el = document.getElementById(sectionElementId(sectionId));
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [sectionElementId]
  );

  const filteredRooms = useMemo(() => {
    let list = filterBranchRoomsByType(branchRooms, roomFilter);
    if (stayGuestFilter) {
      list = filterBranchRoomsByGuests(
        list,
        stayGuestFilter.adults,
        stayGuestFilter.children
      );
    }
    return list;
  }, [branchRooms, roomFilter, stayGuestFilter]);

  const handleQuickBookApply = useCallback((criteria) => {
    setStayCriteria({
      checkIn: criteria.checkIn,
      checkOut: criteria.checkOut,
      adults: criteria.adults,
      children: criteria.children,
      roomsCount: criteria.roomsCount,
    });
    setStayGuestFilter({
      adults: criteria.adults,
      children: criteria.children,
    });
  }, []);

  const handleReserveRoom = useCallback(
    (room) => {
      if (!branch?.id) return;
      const returnPath = buildBranchBookingPath({
        room,
        stay: stayCriteria,
        bookingDraft,
        couponCode: bookingDraft.couponCode,
      });
      if (
        !ensureCustomerAuthenticated({
          ...BOOKING_AUTH_GATE,
          returnPath,
        })
      ) {
        return;
      }
      const path = beginBranchRoomBooking({ branch, room, stay: stayCriteria });
      addToast(
        `${t('toast.roomSelected', 'Selected for reservation')}: ${room.name}`,
        'success'
      );
      navigate(path);
    },
    [
      branch,
      stayCriteria,
      bookingDraft,
      beginBranchRoomBooking,
      addToast,
      t,
      navigate,
      ensureCustomerAuthenticated,
    ]
  );

  const handleCheckAvailability = useCallback(() => {
    if (branchRooms.length === 0) {
      setConciergeModalOpen(true);
      return;
    }
    scrollToSection('accommodations');
  }, [branchRooms.length, scrollToSection]);

  const previewGallery = useMemo(() => {
    if (!branch) return [];
    return (branch.gallery?.length ? branch.gallery : [branch.featuredImage]).filter(Boolean);
  }, [branch]);

  const branchDocumentMeta = useMemo(() => {
    if (!branch) {
      return {
        title: t('nav.branches', 'Our Locations'),
        description: t(
          'resorts.defaultBranchStory',
          'Experience bespoke luxury hospitality crafted to harmonize with the landscape—nature, gastronomy, and holistic wellness in quiet balance.'
        ),
        ogImage: undefined,
      };
    }
    const cover =
      branch.featuredImage || (branch.gallery?.length ? branch.gallery[0] : null) || MARKETING_IMAGES.spa;
    return {
      title: localizedBranchName(branch, language),
      description:
        localizedDescription(branch, language) ||
        t(
          'resorts.defaultBranchStory',
          'Experience bespoke luxury hospitality crafted to harmonize with the landscape—nature, gastronomy, and holistic wellness in quiet balance.'
        ),
      ogImage: resolveActivityImage(cover) || undefined,
    };
  }, [branch, language, t]);

  useDocumentMeta({
    title: branchDocumentMeta.title,
    description: branchDocumentMeta.description,
    canonicalPath: `${location.pathname}${location.search}`,
    ogImage: branchDocumentMeta.ogImage,
  });

  const experienceCards = useMemo(() => {
    return (activities || []).slice(0, 3).map((item, index) => ({
      id: item.id || `exp-${index}`,
      title: language === 'km' && item.title_km ? item.title_km : item.title || item.name,
      subtitle:
        language === 'km' && item.subtitle_km
          ? item.subtitle_km
          : item.subtitle || item.description || '',
      image:
        item.image || item.featuredImage || previewGallery[index % previewGallery.length] || MARKETING_IMAGES.spa,
      href: item.href || '/activities',
    }));
  }, [activities, previewGallery, language]);

  if (isFacilityCriticalLoading || (isFacilityReady && roomsLoading)) {
    return <UnifiedPageLoader message={t('common.loadingBranch')} />;
  }

  if (branchError && branchErrorStatus === 404) {
    // Guest-facing "not found" card: never surface the raw backend message.
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center px-4 py-16 text-center bg-stone-950">
        <div className="max-w-md rounded-[var(--radius-card)] border border-amber-500/20 bg-stone-900/60 px-8 py-12 shadow-xl">
          <MapPin className="mx-auto mb-5 h-8 w-8 text-amber-400" aria-hidden />
          <h2 className="mb-3 font-serif text-2xl text-stone-100">
            {t('resorts.notFoundTitle', 'Sanctuary Not Found')}
          </h2>
          <p className="mb-8 text-sm leading-relaxed text-stone-400">
            {t(
              'resorts.notFoundBody',
              'This location may have been moved, renamed, or is currently unavailable.'
            )}
          </p>
          <Button variant="gold" size="md" onClick={() => navigate('/facilities')}>
            {t('resorts.exploreAllSanctuaries', 'Explore All Sanctuaries')}
          </Button>
        </div>
      </div>
    );
  }

  if (branchError) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center px-4 text-center bg-stone-950">
        <h2 className="mb-2 font-serif text-xl text-stone-100">
          {t('resorts.detailErrorTitle', 'Unable to load sanctuary')}
        </h2>
        <p className="mb-6 text-sm text-stone-400">
          {branchErrorStatus && branchErrorStatus < 500
            ? t('resorts.detailErrorBody', 'We could not retrieve the details for this sanctuary.')
            : branchError}
        </p>
        <button
          type="button"
          onClick={() => refetchBranch()}
          className="rounded-full bg-amber-500 px-6 py-2.5 text-xs font-medium uppercase tracking-wider text-stone-950 transition-all hover:bg-amber-400"
        >
          {t('common.tryAgain', 'Try Again')}
        </button>
        <Button
          variant="outline"
          size="sm"
          className="mt-4"
          onClick={() => navigate('/facilities')}
        >
          {t('resorts.backToList', 'Back to all locations')}
        </Button>
      </div>
    );
  }

  if (roomsError && branch) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center px-4 text-center bg-bg">
        <h2 className="mb-2 font-serif text-xl text-text">
          {t('resorts.roomsErrorTitle', 'Unable to load accommodations')}
        </h2>
        <p className="mb-6 text-sm text-muted max-w-md">
          {roomsErrorStatus && roomsErrorStatus < 500
            ? t(
                'resorts.roomsErrorBody',
                'We could not load room availability for this sanctuary. Please try again.'
              )
            : roomsError}
        </p>
        <Button type="button" variant="gold" size="md" onClick={() => refetchRooms()}>
          {t('common.tryAgain', 'Try Again')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="mt-4"
          onClick={() => reloadFacility()}
        >
          {t('resorts.reloadFacility', 'Reload sanctuary')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="mt-2"
          onClick={() => navigate('/facilities')}
        >
          {t('resorts.backToList', 'Back to all locations')}
        </Button>
      </div>
    );
  }

  if (!isFacilityReady || !branch) {
    return <UnifiedPageLoader message={t('common.loadingBranch')} />;
  }

  const gallery = previewGallery;
  const heroImage = branch.featuredImage || (gallery.length > 0 ? gallery[0] : null);
  const resolvedHeroMediaType =
    branch.heroMediaType === 'video' && branch.heroVideoUrl ? 'video' : 'image';
  const branchName = localizedBranchName(branch, language);
  const destinationLabel =
    language === 'km' && branch.raw?.city_km ? branch.raw.city_km : branch.city || branch.destination;
  const descriptionBody =
    localizedDescription(branch, language) ||
    t(
      'resorts.defaultBranchStory',
      'Experience bespoke luxury hospitality crafted to harmonize with the landscape—nature, gastronomy, and holistic wellness in quiet balance.'
    );
  const ratingValue = Number(branch.rating ?? branch.stars ?? 0);
  const reviewsCount = Number(branch.reviewsCount ?? 0);
  const heroRatingReady = !reviewsLoading;
  const heroRating =
    heroRatingReady && reviewSummary?.totalReviews > 0
      ? reviewSummary.averageRating
      : heroRatingReady && ratingValue > 0
        ? ratingValue
        : 0;
  const heroReviewsCount =
    heroRatingReady && reviewSummary?.totalReviews > 0
      ? reviewSummary.totalReviews
      : heroRatingReady
        ? reviewsCount
        : 0;
  const checkIn = branch.checkinTime || '14:00';
  const checkOut = branch.checkoutTime || '12:00';

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: t('brand.name', 'Solara Resort & Spa'),
        item: `${window.location.origin}/`,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: t('nav.branches', 'Our Locations'),
        item: `${window.location.origin}/facilities`,
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: branchName,
        item: window.location.href,
      },
    ],
  };

  return (
    <div className="w-full pb-24 bg-bg transition-opacity duration-300 opacity-100 relative">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />

      <BranchHeroGallery
        branch={branch}
        branchName={branchName}
        destinationLabel={destinationLabel}
        ratingValue={heroRating}
        reviewsCount={heroReviewsCount}
        language={language}
        gallery={gallery}
        heroImage={heroImage}
        activeImage={activePhoto || heroImage}
        heroMediaType={resolvedHeroMediaType}
        heroVideoUrl={resolvedHeroMediaType === 'video' ? branch.heroVideoUrl : null}
        t={t}
        handleShare={handleShare}
        onOpenGallery={() => {
          setActivePhoto(gallery[0]);
          setPhotoModalOpen(true);
        }}
        subNavRef={subNavRef}
        activeSection={activeSection}
        scrollToSection={scrollToSection}
        branchRooms={branchRooms}
        catalogRoomTypes={catalogRoomTypes}
        roomFilter={roomFilter}
        onRoomTypeFilterChange={setRoomFilter}
        onApplyStay={handleQuickBookApply}
      />

      {/* Tier 1: Overview story & sticky booking privilege card */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-10 lg:mt-12">
        <div className="flex flex-col lg:flex-row items-start gap-8 lg:gap-10">
          <div className="flex-1 min-w-0">
            <section id="branch-overview" className="scroll-mt-36 space-y-5">
              <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block">
                {t('resorts.storyEyebrow', 'Sanctuary Overview')}
              </span>
              <h2 className="text-2xl sm:text-3xl font-serif font-bold text-text leading-snug">
                {branch.tagline || `${branchName} · ${t('brand.name', 'Solara Resort & Spa')}`}
              </h2>
              <p className="text-sm sm:text-base text-muted leading-relaxed font-light whitespace-pre-line">
                {descriptionBody}
              </p>
              <p className="text-sm text-text-secondary/90 leading-relaxed font-light italic border-l-2 border-gold/40 pl-4">
                {t(
                  'resorts.architectureNote',
                  'Architecture draws from Khmer proportion, native stone, and open-air pavilions—composed for stillness and sea-or-forest horizons.'
                )}
              </p>
              <div className="flex flex-wrap gap-3 border-t border-border/60 mt-2 pt-4">
                <span className="inline-flex items-center gap-2 px-4 py-2 rounded-[var(--radius-button)] bg-surface border border-border text-xs text-text">
                  <Clock className="w-4 h-4 text-gold shrink-0" />
                  {t('resorts.checkInLabel', 'Check-in')} {checkIn}
                </span>
                <span className="inline-flex items-center gap-2 px-4 py-2 rounded-[var(--radius-button)] bg-surface border border-border text-xs text-text">
                  <Clock className="w-4 h-4 text-gold shrink-0" />
                  {t('resorts.checkOutLabel', 'Check-out')} {checkOut}
                </span>
              </div>
            </section>
          </div>

          <aside className="w-full lg:w-[380px] shrink-0 sticky top-28 md:top-36 lg:top-40">
            <div className="space-y-6">
              <div className="bg-surface border border-border p-6 rounded-[var(--radius-card)] shadow-xl space-y-6">
                <div>
                  <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block mb-2">
                    {t('resorts.directPrivilegeCard', 'Sanctuary Direct Privilege')}
                  </span>
                  {branch.startingPrice > 0 && (
                    <div>
                      <span className="text-xs text-muted block mb-1">
                        {t('resorts.nightlyFrom', 'Nightly from')}
                      </span>
                      <CatalogNightlyPrice
                        salePrice={branch.startingPrice}
                        listPrice={branch.startingPriceOriginal}
                        discountPercent={branch.startingPriceDiscountPercent}
                        currency={currency}
                        size="lg"
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-3 pt-2 border-t border-border text-xs text-muted">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-gold shrink-0 mt-0.5" />
                    <span>{branch.address || branch.location}</span>
                  </div>
                  {branch.contactPhone && (
                    <div className="flex items-center gap-2.5">
                      <Phone className="w-4 h-4 text-gold shrink-0" />
                      <span>{branch.contactPhone}</span>
                    </div>
                  )}
                  {branch.contactEmail && (
                    <div className="flex items-center gap-2.5">
                      <Mail className="w-4 h-4 text-gold shrink-0" />
                      <span className="truncate">{branch.contactEmail}</span>
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-[var(--radius-button)] bg-bg/60 border border-border/80 text-xs space-y-2">
                  <div className="flex items-center gap-2 text-text font-medium">
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{t('resorts.directBookingPerks', 'Solara Direct Booking Privileges:')}</span>
                  </div>
                  <ul className="text-muted space-y-1.5 text-[11px]">
                    <li className="flex gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-gold shrink-0 mt-0.5" />
                      {t('resorts.perk1', 'Best rate guarantee always')}
                    </li>
                    <li className="flex gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-gold shrink-0 mt-0.5" />
                      {t('resorts.perk2', 'Daily organic Champagne breakfast')}
                    </li>
                    <li className="flex gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-gold shrink-0 mt-0.5" />
                      {t('resorts.perk3', 'Speedboat or VIP luxury transfer')}
                    </li>
                    <li className="flex gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-gold shrink-0 mt-0.5" />
                      {t('resorts.perk4', 'Early check-in & late departure priority')}
                    </li>
                  </ul>
                </div>

                <Button
                  variant="gold"
                  size="lg"
                  className="w-full shadow-md"
                  onClick={handleCheckAvailability}
                >
                  {branchRooms.length === 0
                    ? t('branches.conciergeModal.cta', 'Message Concierge')
                    : t('resorts.checkAvailability', 'Check Availability')}
                </Button>
                <Button
                  variant="outline"
                  size="md"
                  className="w-full"
                  leftIcon={<MessageCircle className="w-4 h-4" />}
                  onClick={() => {
                    if (branchRooms.length === 0) {
                      setConciergeModalOpen(true);
                      return;
                    }
                    const prefillMessage = t(
                      'branches.conciergeModal.contactPrefill',
                      'I would like concierge assistance regarding a stay at {name}.'
                    ).replace('{name}', branchName);
                    navigate('/contact', {
                      state: {
                        branchId: branch?.id,
                        branchName,
                        subject: 'general',
                        message: prefillMessage,
                      },
                    });
                  }}
                >
                  {t('resorts.quickConcierge', 'Quick Concierge Inquiry')}
                </Button>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* Tier 2: Full-width accommodations & lower sections */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-14 lg:mt-16 space-y-16 lg:space-y-20">
        <div className="pt-10 border-t border-border/60">
          <BranchReviews
            branchId={branch.id}
            branch={branch}
            branchName={branchName}
            ratingValue={ratingValue}
            reviews={branchGuestReviews}
            summary={reviewSummary}
            reviewsLoading={reviewsLoading}
            error={reviewsError}
            reload={reloadBranchReviews}
            pagination={reviewsPagination}
            onReviewsPageChange={setReviewsListPage}
            user={user}
          />
        </div>

        <BranchAccommodations
          branch={branch}
          branchName={branchName}
          branchRooms={branchRooms}
          filteredRooms={filteredRooms}
          stayCriteria={stayCriteria}
          onReserveRoom={handleReserveRoom}
          onOpenConcierge={() => setConciergeModalOpen(true)}
          onResetFilters={() => setRoomFilter('all')}
          roomsLoading={roomsLoading}
        />

        <BranchPrivileges branch={branch} />
        <BranchDiningShowcase branch={branch} gallery={gallery} />
        <BranchDiningMenuSection branch={branch} />
        <BranchExperiences experienceCards={experienceCards} />
        <BranchLocationMap branch={branch} branchName={branchName} />
      </div>

      <BranchRelated branch={branch} />

      <CardlistSummaryOrder
        branchId={branch?.id}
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

      <Modal isOpen={photoModalOpen} onClose={() => setPhotoModalOpen(false)} maxWidth="5xl">
        <div className="space-y-4">
          <div className="w-full aspect-[16/10] overflow-hidden rounded-[var(--radius-button)] bg-slate-950">
            <img src={activePhoto} alt={branchName} className="w-full h-full object-cover" />
          </div>
          {gallery.length > 1 && (
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-40 overflow-y-auto">
              {gallery.map((img) => (
                <button
                  key={img}
                  type="button"
                  onClick={() => setActivePhoto(img)}
                  className={`aspect-[4/3] rounded overflow-hidden border-2 transition-colors ${
                    activePhoto === img ? 'border-gold' : 'border-transparent opacity-80 hover:opacity-100'
                  }`}
                >
                  <img src={img} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
      </Modal>

      <BranchConciergeModal
        isOpen={conciergeModalOpen}
        onClose={() => setConciergeModalOpen(false)}
        branch={branch}
        branchName={branchName}
      />
    </div>
  );
};

export default BranchDetailPage;
