import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Filter, SlidersHorizontal, RefreshCw, ArrowRight } from 'lucide-react';
import { HeroSection } from '../../components/ui/HeroSection.jsx';
import { RoomListingCard } from '../../components/room/listing/RoomListingCard.jsx';
import { RoomsSearchSummary } from '../../components/room/listing/RoomsSearchSummary.jsx';
import { RoomsListingSidebar } from '../../components/room/listing/RoomsListingSidebar.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { LoadingSpinner } from '../../components/common/LoadingSpinner.jsx';
import {
  RoomsListingLoadingOverlay,
  RoomsListingLoadingPanel,
} from '../../components/room/listing/RoomsListingLoadingPanel.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { usePaginationMeta, useRoomTypes, useRoomsList } from '../../hooks/useCatalog.js';
import { useWebsiteContent } from '../../hooks/useWebsiteContent.js';
import { useSearchCriteria, useSearchDestinationOptions } from '../../hooks/useSearch.js';
import {
  applySearchCriteria,
  applyDestinationRegionParams,
  roomCatalogParamsFromCriteria,
  roomSortToApiParams,
  sanctuaryRegionFromCriteria,
} from '../../util/searchParams.js';
import { getCmsMediaUrl } from '../../util/marketingContent.js';
import { MARKETING_IMAGES } from '../../constants/marketingImages.js';
import {
  clearReplacingRoomId,
  draftHasSelectedRooms,
  getBookingWizardStep,
  getReplacingRoomId,
  parseReplaceRoomIdFromSearch,
  setReplacingRoomId,
} from '../../util/bookingRoomWorkflow.js';
import { buildBookingPath } from '../../util/bookingSelection.js';
import { normalizeRoomIds } from '../../util/roomIds.js';
import { ListPagination } from '../../components/ui/ListPagination.jsx';
import { useSmoothLoadingGate } from '../../hooks/useSmoothLoadingGate.js';
import { PageDataGate } from '../../components/common/PageDataGate.jsx';
import heroImage from '../../assets/images/hero_solara_resort_1790692958491.jpg';
import {
  bedTypeFilterOptionsFromRoomTypes,
  guestCapacityFilterOptionsFromRoomTypes,
  resolveRoomBranchPills,
  roomGuestRating,
} from '../../constants/roomsListing.js';
import { useDocumentMeta } from '../../hooks/useDocumentMeta.js';

/** Listing page size — horizontal cards, fewer per page. */
const ROOMS_PAGE_SIZE = 8;
/** Stable slider ceiling before catalogue rows arrive; not sent as `max_price` unless URL has maxPrice. */
const ROOM_CATALOG_MIN_SLIDER_MAX = 800;

export const RoomsPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, language, bookingDraft, addToast, clearBookingDraft } = useApp();
  const { grouped: cmsGrouped } = useWebsiteContent();

  useDocumentMeta({
    title: t('nav.rooms', 'Rooms'),
    description: t(
      'rooms.pageSubtitle',
      'Unsurpassed craftsmanship, private infinity pools, and expansive vistas designed for undisturbed tranquility.'
    ),
    canonicalPath: `${location.pathname}${location.search}`,
  });

  const typeParam = searchParams.get('type') || '';
  const sortParam = searchParams.get('sort') || 'recommended';
  const maxPriceParam = Number(searchParams.get('maxPrice')) || 0;
  const capacityParam = Number(searchParams.get('capacity')) || 0;
  const bedTypeParam = searchParams.get('bedType') || '';
  const availableOnlyParam = searchParams.get('availableOnly') === '1';

  const [selectedTypeId, setSelectedTypeId] = useState(typeParam);
  const [maxPrice, setMaxPrice] = useState(
    maxPriceParam > 0 ? maxPriceParam : ROOM_CATALOG_MIN_SLIDER_MAX
  );
  /** Highest nightly rate seen on loaded pages — UI slider only, never drives API params. */
  const [catalogPricePeak, setCatalogPricePeak] = useState(0);
  const [sort, setSort] = useState(sortParam);
  const [page, setPage] = useState(1);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [minGuestCapacity, setMinGuestCapacity] = useState(capacityParam);
  const [selectedBedType, setSelectedBedType] = useState(bedTypeParam);
  const [onlyAvailableForStay, setOnlyAvailableForStay] = useState(availableOnlyParam);

  const criteria = useSearchCriteria();
  const replaceRoomIdFromUrl = parseReplaceRoomIdFromSearch(searchParams);

  const draftRoomIds = useMemo(() => normalizeRoomIds(bookingDraft), [bookingDraft]);
  const hasDraftRooms = draftHasSelectedRooms(bookingDraft);

  const replaceTargetInDraft = useMemo(() => {
    const rawId = replaceRoomIdFromUrl || getReplacingRoomId();
    if (!rawId) return null;
    if (!draftRoomIds.includes(rawId)) return null;
    return rawId;
  }, [replaceRoomIdFromUrl, draftRoomIds]);

  const replaceMode = Boolean(replaceTargetInDraft);

  useEffect(() => {
    const rawId = replaceRoomIdFromUrl || getReplacingRoomId();
    if (!rawId) return;
    if (!draftRoomIds.includes(rawId)) {
      clearReplacingRoomId();
      if (replaceRoomIdFromUrl) {
        const next = new URLSearchParams(searchParams);
        next.delete('replaceRoomId');
        next.delete('replace_room_id');
        setSearchParams(next, { replace: true });
      }
    }
  }, [replaceRoomIdFromUrl, draftRoomIds, searchParams, setSearchParams]);

  useEffect(() => {
    if (replaceRoomIdFromUrl && replaceTargetInDraft) {
      setReplacingRoomId(replaceRoomIdFromUrl);
    }
  }, [replaceRoomIdFromUrl, replaceTargetInDraft]);

  const handleCancelChangeRoom = () => {
    clearReplacingRoomId();
    const next = new URLSearchParams(searchParams);
    next.delete('replaceRoomId');
    next.delete('replace_room_id');
    setSearchParams(next, { replace: true });
    addToast(
      t('booking.changeRoomCancelled', 'Room change cancelled. Your current stay selection is retained.'),
      'info'
    );
  };

  const handleReturnToBooking = () => {
    const ids = normalizeRoomIds(bookingDraft);
    if (!ids.length) {
      navigate('/booking');
      return;
    }
    const savedStep = getBookingWizardStep();
    const path = buildBookingPath({
      roomIds: ids,
      checkIn: bookingDraft.checkIn,
      checkOut: bookingDraft.checkOut,
      adults: bookingDraft.adults,
      children: bookingDraft.children,
      couponCode: bookingDraft.couponCode,
      step: savedStep && savedStep >= 1 && savedStep <= 3 ? savedStep : 1,
    });
    navigate(path);
  };

  const { branchOptions } = useSearchDestinationOptions();
  const { roomTypes: apiRoomTypes, loading: roomTypesLoading } = useRoomTypes({
    per_page: 100,
    status: 'active',
  });

  const branchPills = useMemo(() => resolveRoomBranchPills(branchOptions), [branchOptions]);

  const roomTypeOptions = useMemo(
    () =>
      (apiRoomTypes || [])
        .filter((rt) => String(rt.status || 'active') === 'active')
        .map((rt) => ({ id: rt.id, name: String(rt.name || '').trim() }))
        .filter((rt) => rt.name),
    [apiRoomTypes]
  );

  const activeRegionLabel = useMemo(
    () => sanctuaryRegionFromCriteria(criteria, branchOptions),
    [criteria, branchOptions]
  );

  const catalogCriteria = useMemo(() => {
    const sortParams = roomSortToApiParams(sort);
    return {
      branchId: criteria.branchId,
      checkIn: criteria.checkIn,
      checkOut: criteria.checkOut,
      roomTypeId: selectedTypeId || undefined,
      maxPrice: maxPriceParam > 0 ? maxPriceParam : undefined,
      capacity: minGuestCapacity > 0 ? minGuestCapacity : undefined,
      bedType: selectedBedType || undefined,
      stayAvailableOnly: onlyAvailableForStay && criteria.checkIn && criteria.checkOut,
      sortBy: sortParams.sort_by,
      sortOrder: sortParams.sort_order,
    };
  }, [
    criteria.branchId,
    criteria.checkIn,
    criteria.checkOut,
    selectedTypeId,
    maxPriceParam,
    minGuestCapacity,
    selectedBedType,
    onlyAvailableForStay,
    sort,
  ]);

  const roomParams = useMemo(
    () =>
      roomCatalogParamsFromCriteria(catalogCriteria, {
        page,
        per_page: ROOMS_PAGE_SIZE,
      }),
    [catalogCriteria, page]
  );

  const {
    rooms,
    meta,
    loading,
    isFetching,
    hasData,
    isPlaceholderData,
    error,
    reload,
  } = useRoomsList(roomParams);
  const { page: currentPage, lastPage, total, perPage } = usePaginationMeta(meta);

  const [ratingSortEverAvailable, setRatingSortEverAvailable] = useState(false);

  /** Full-panel loader on first catalogue paint only — pagination uses overlay. */
  const initialCatalogLoading = loading && !hasData && !error;
  const showInitialCatalogLoader = useSmoothLoadingGate(initialCatalogLoading, { minMs: 500 });
  const isBackgroundRefetch =
    Boolean(
      (hasData || isPlaceholderData) &&
        isFetching &&
        !initialCatalogLoading &&
        !showInitialCatalogLoader
    ) && !error;
  const catalogLoadingMessage = t('common.loadingRooms', 'Curating villa availability...');
  const catalogUpdatingMessage = t('rooms.updatingCatalog', 'Updating your selection...');

  const sliderTrackMax = useMemo(
    () => Math.max(ROOM_CATALOG_MIN_SLIDER_MAX, catalogPricePeak),
    [catalogPricePeak]
  );

  const effectiveSliderMax = useMemo(
    () => Math.max(sliderTrackMax, Number(maxPrice) || 0, 50),
    [sliderTrackMax, maxPrice]
  );

  useEffect(() => {
    if (!rooms.length) return;
    const peak = rooms.reduce((m, r) => Math.max(m, Number(r.pricePerNight) || 0), 0);
    const rounded = Math.max(50, Math.ceil(Math.max(peak, 50) / 50) * 50);
    setCatalogPricePeak((prev) => Math.max(prev, rounded));
  }, [rooms]);

  const guestCapacityOptions = useMemo(
    () => guestCapacityFilterOptionsFromRoomTypes(apiRoomTypes, t),
    [apiRoomTypes, t]
  );

  const bedTypeOptions = useMemo(
    () => bedTypeFilterOptionsFromRoomTypes(apiRoomTypes),
    [apiRoomTypes]
  );

  const showRatingSort = useMemo(
    () => rooms.some((r) => roomGuestRating(r) > 0),
    [rooms]
  );

  useEffect(() => {
    if (showRatingSort) {
      setRatingSortEverAvailable(true);
    }
  }, [showRatingSort]);

  const showRatingSortOption = ratingSortEverAvailable || sort === 'rating';

  const showAvailabilityFilter = Boolean(criteria.checkIn && criteria.checkOut);

  const listStartIndex =
    rooms.length === 0 ? 0 : meta?.from ?? (currentPage - 1) * perPage + 1;
  const listEndIndex =
    rooms.length === 0 ? 0 : meta?.to ?? listStartIndex + rooms.length - 1;

  const hasActiveFilters =
    Boolean(selectedTypeId) ||
    Boolean(criteria.branchId) ||
    Boolean(criteria.destination) ||
    Boolean(criteria.region) ||
    sort !== 'recommended' ||
    maxPriceParam > 0 ||
    minGuestCapacity > 0 ||
    Boolean(selectedBedType) ||
    onlyAvailableForStay;

  const resultsSummary = useMemo(() => {
    if (showInitialCatalogLoader) {
      return catalogLoadingMessage;
    }
    if (isBackgroundRefetch) {
      return catalogUpdatingMessage;
    }
    const totalCount = total || rooms.length;
    let summary;
    if (totalCount === 0) {
      summary = language === 'km' ? 'គ្មានបន្ទប់' : 'No rooms to show';
    } else if (language === 'km') {
      summary = `${totalCount} បន្ទប់ · បង្ហាញ ${listStartIndex}–${listEndIndex}`;
    } else {
      summary = `${totalCount} accommodation${totalCount === 1 ? '' : 's'} · Showing ${listStartIndex}–${listEndIndex}`;
    }

    return summary;
  }, [
    total,
    rooms.length,
    listStartIndex,
    listEndIndex,
    language,
    t,
    showInitialCatalogLoader,
    isBackgroundRefetch,
    catalogLoadingMessage,
    catalogUpdatingMessage,
  ]);

  useEffect(() => {
    setCatalogPricePeak(0);
    setSort(sortParam);
    setSelectedTypeId(typeParam);
    setPage(1);
    setMinGuestCapacity(capacityParam);
    setSelectedBedType(bedTypeParam);
    setOnlyAvailableForStay(availableOnlyParam);
    if (maxPriceParam > 0) {
      setMaxPrice(maxPriceParam);
    }
  }, [
    sortParam,
    maxPriceParam,
    typeParam,
    capacityParam,
    bedTypeParam,
    availableOnlyParam,
    criteria.branchId,
    criteria.destination,
    criteria.region,
    criteria.checkIn,
    criteria.checkOut,
  ]);

  useEffect(() => {
    if (maxPriceParam > 0) return;
    setMaxPrice(sliderTrackMax);
  }, [maxPriceParam, sliderTrackMax]);

  const updateParam = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (!value && value !== 0) {
      next.delete(key);
    } else {
      next.set(key, String(value));
    }
    setSearchParams(next);
  };

  const handlePageChange = (nextPage) => {
    setPage(nextPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const syncBranchPill = (pill) => {
    setPage(1);
    if (pill.id === 'all') {
      const next = new URLSearchParams(searchParams);
      next.delete('branchId');
      next.delete('branch_id');
      next.delete('destination');
      next.delete('region');
      setSearchParams(next);
      return;
    }
    if (pill.branchId) {
      setSearchParams(
        applySearchCriteria(searchParams, {
          ...criteria,
          branchId: pill.branchId,
          destination: '',
          region: '',
        })
      );
      return;
    }
    if (pill.destination) {
      setSearchParams(applyDestinationRegionParams(searchParams, pill.destination));
    }
  };

  const handleRoomTypeSelect = (typeId) => {
    setSelectedTypeId(typeId);
    setPage(1);
    updateParam('type', typeId);
  };

  const handleMaxPriceChange = useCallback(
    (value) => {
      const num = Number(value);
      if (Number.isNaN(num)) return;

      const clamped = Math.max(50, Math.min(10000, Math.round(num)));

      setMaxPrice(clamped);
      setPage(1);

      const trackMax = Math.max(ROOM_CATALOG_MIN_SLIDER_MAX, catalogPricePeak);

      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (clamped < trackMax) {
          next.set('maxPrice', String(clamped));
        } else if (clamped > trackMax) {
          next.set('maxPrice', String(clamped));
        } else {
          next.delete('maxPrice');
        }
        next.delete('page');
        return next;
      });
    },
    [catalogPricePeak, setSearchParams]
  );

  const handleClearFilters = () => {
    setSelectedTypeId('');
    setMaxPrice(sliderTrackMax);
    setSort('recommended');
    setPage(1);
    setMinGuestCapacity(0);
    setSelectedBedType('');
    setOnlyAvailableForStay(false);
    const next = applySearchCriteria(searchParams, {
      ...criteria,
      branchId: '',
      destination: '',
      region: '',
    });
    next.delete('sort');
    next.delete('maxPrice');
    next.delete('type');
    next.delete('capacity');
    next.delete('bedType');
    next.delete('availableOnly');
    setSearchParams(next);
  };

  const heroBackgroundImage =
    getCmsMediaUrl(cmsGrouped, 'rooms', 'hero_image') ||
    MARKETING_IMAGES.roomsHero ||
    heroImage;

  const sidebarProps = {
    criteria,
    branchOptions,
    activeRegionLabel,
    branchPills,
    onBranchPillSelect: syncBranchPill,
    roomTypeOptions,
    selectedTypeId,
    onRoomTypeSelect: handleRoomTypeSelect,
    maxPrice,
    maxPriceSlider: effectiveSliderMax,
    onMaxPriceChange: handleMaxPriceChange,
    minGuestCapacity,
    onMinGuestCapacityChange: (value) => {
      setMinGuestCapacity(value);
      setPage(1);
      updateParam('capacity', value > 0 ? String(value) : '');
    },
    guestCapacityOptions,
    selectedBedType,
    onBedTypeChange: (value) => {
      setSelectedBedType(value);
      setPage(1);
      updateParam('bedType', value || '');
    },
    bedTypeOptions,
    onlyAvailableForStay,
    onOnlyAvailableChange: (checked) => {
      setOnlyAvailableForStay(checked);
      setPage(1);
      updateParam('availableOnly', checked ? '1' : '');
    },
    showAvailabilityFilter,
    hasActiveFilters,
    onClearFilters: handleClearFilters,
  };

  return (
    <PageDataGate
      loading={initialCatalogLoading || roomTypesLoading}
      message={catalogLoadingMessage}
    >
    <div className="w-full min-w-0 overflow-x-hidden pb-page-safe">
      <HeroSection
        image={heroBackgroundImage}
        badge={t('rooms.heroBadge', 'Private Accommodations')}
        title={t('rooms.pageTitle', 'Luxury Villas, Suites & Bungalows')}
        subtitle={t(
          'rooms.pageSubtitle',
          'Unsurpassed craftsmanship, private infinity pools, and expansive vistas designed for undisturbed tranquility.'
        )}
        heightClass="min-h-[320px] sm:min-h-[360px]"
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-10 sm:-mt-12 relative z-20">
        <RoomsSearchSummary criteria={criteria} branchOptions={branchOptions} />
        {replaceMode ? (
          <div className="mt-4 p-4 rounded-[var(--radius-button)] bg-amber-500/10 border border-amber-500/40 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="p-2 bg-amber-500/20 rounded-full text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0">
                <RefreshCw className="w-4 h-4" aria-hidden />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-text truncate">
                  {`${t('booking.replaceModeTitle', 'Selecting Replacement Room')} (#${replaceTargetInDraft})`}
                </p>
                <p className="text-xs text-muted mt-0.5">
                  {t(
                    'booking.replaceModeBanner',
                    'Choose a replacement room for your stay. Other selected rooms will stay unchanged.'
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2.5 shrink-0 self-end sm:self-center">
              <button
                type="button"
                onClick={handleCancelChangeRoom}
                className="px-3 py-1.5 text-xs font-medium rounded-[var(--radius-button)] border border-border bg-surface text-text hover:bg-surface-hover transition-colors cursor-pointer"
              >
                {t('booking.cancelChange', 'Cancel Change')}
              </button>
              <button
                type="button"
                onClick={handleReturnToBooking}
                className="px-3.5 py-1.5 text-xs font-medium rounded-[var(--radius-button)] bg-gold text-surface-dark hover:bg-gold/90 transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <span>{t('booking.returnToWizard', 'Return to Booking')}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden />
              </button>
            </div>
          </div>
        ) : hasDraftRooms ? (
          <div className="mt-4 p-3.5 rounded-[var(--radius-button)] bg-surface border border-gold/40 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
              </span>
              <p className="text-xs sm:text-sm text-text truncate">
                <strong className="text-gold font-medium">{draftRoomIds.length}</strong>{' '}
                {draftRoomIds.length === 1
                  ? t('booking.roomSelectedShort', 'room selected')
                  : t('booking.roomsSelectedShort', 'rooms selected')}
                {bookingDraft.branchName ? (
                  <span className="text-muted ml-1.5">({bookingDraft.branchName})</span>
                ) : null}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              <button
                type="button"
                onClick={() => {
                  clearBookingDraft();
                  addToast(t('booking.stayDraftCleared', 'Stay draft cleared'), 'info');
                }}
                className="text-xs text-muted hover:text-rose-400 px-2.5 py-1.5 rounded-[var(--radius-button)] border border-transparent hover:border-rose-500/30 transition-colors cursor-pointer"
              >
                {t('booking.clearDraft', 'Clear')}
              </button>
              <button
                type="button"
                onClick={handleReturnToBooking}
                className="px-3.5 py-1.5 text-xs font-medium rounded-[var(--radius-button)] bg-gold text-surface-dark hover:bg-gold/90 transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
              >
                <span>
                  {getBookingWizardStep() && getBookingWizardStep() > 1
                    ? `${t('booking.resumeWizard', 'Resume Booking')} (${t('booking.stepPrefix', 'Step')} ${getBookingWizardStep()})`
                    : t('booking.continueBooking', 'Continue')}
                </span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden />
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 lg:mt-10">
        <div className="lg:grid lg:grid-cols-[17.5rem_minmax(0,1fr)] lg:gap-8 items-start">
          <RoomsListingSidebar {...sidebarProps} />

          <div className="min-w-0 relative min-h-[min(50vh,28rem)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 pb-4 border-b border-border">
              <div className="min-w-0">
                <h2 className="text-xl sm:text-2xl font-serif font-bold text-text">
                  {t('rooms.listingTitle', 'Curated Residences')}
                </h2>
                <div
                  className="text-xs text-muted mt-0.5 truncate min-h-[1.125rem] flex items-center gap-2"
                  aria-live="polite"
                  aria-busy={showInitialCatalogLoader || isBackgroundRefetch}
                >
                  {showInitialCatalogLoader || isBackgroundRefetch ? (
                    <div
                      className="inline-flex shrink-0 scale-[0.35] origin-left -mr-6"
                      aria-hidden
                    >
                      <LoadingSpinner />
                    </div>
                  ) : null}
                  <span className="truncate">{resultsSummary}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap shrink-0 min-h-[2.25rem]">
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen(true)}
                  className="lg:hidden flex items-center gap-2 px-3 py-2 rounded-[var(--radius-button)] bg-surface-hover border border-border text-xs text-text cursor-pointer"
                >
                  <Filter className="w-4 h-4 text-gold" aria-hidden />
                  <span>{t('resorts.filterTitle', 'Filters')}</span>
                </button>

                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-gold hidden sm:block" aria-hidden />
                  <span className="text-xs text-muted hidden sm:inline">{t('resorts.sort', 'Sort')}:</span>
                  <select
                    value={sort}
                    onChange={(e) => {
                      setSort(e.target.value);
                      updateParam('sort', e.target.value === 'recommended' ? '' : e.target.value);
                      setPage(1);
                    }}
                    className="bg-surface border border-border text-text text-xs rounded-[var(--radius-button)] px-3 py-2 focus:outline-none focus:border-gold cursor-pointer min-w-[11.5rem] max-w-full"
                  >
                    <option value="recommended">{t('resorts.recommended', 'Recommended')}</option>
                    <option value="price-asc">{t('resorts.priceAsc', 'Price: Low to High')}</option>
                    <option value="price-desc">{t('resorts.priceDesc', 'Price: High to Low')}</option>
                    <option value="type-asc">{t('rooms.sortByType', 'Room Type')}</option>
                    {showRatingSortOption ? (
                      <option value="rating" disabled={!showRatingSort && sort !== 'rating'}>
                        {t('resorts.ratingDesc', 'Highest Rating')}
                      </option>
                    ) : null}
                  </select>
                </div>
              </div>
            </div>

            {error && (
              <ErrorState
                title={t('rooms.loadErrorTitle', 'Unable to load rooms')}
                message={error}
                onRetry={reload}
              />
            )}

            {!error ? (
              <>
                <div
                  className={`absolute inset-0 z-20 flex items-center justify-center transition-opacity duration-500 ease-in-out ${
                    showInitialCatalogLoader
                      ? 'opacity-100'
                      : 'opacity-0 pointer-events-none'
                  }`}
                  aria-hidden={!showInitialCatalogLoader}
                >
                  <RoomsListingLoadingPanel
                    message={catalogLoadingMessage}
                    className="w-full h-full min-h-[inherit]"
                  />
                </div>

                <div
                  className={`transition-all duration-500 ease-out ${
                    showInitialCatalogLoader
                      ? 'opacity-0 translate-y-2 pointer-events-none'
                      : 'opacity-100 translate-y-0'
                  }`}
                >
                {rooms.length === 0 && !showInitialCatalogLoader && !isBackgroundRefetch ? (
                  <EmptyState
                    title={t('resorts.noFoundTitle', 'No Accommodations Found')}
                    description={t(
                      'resorts.noFoundDesc',
                      'No villas or suites match your selected filters. Try broadening your criteria or clearing filters.'
                    )}
                    actionText={t('common.reset', 'Clear Filters')}
                    onAction={handleClearFilters}
                  />
                ) : (
                  <div className="relative min-h-[12rem]">
                    <RoomsListingLoadingOverlay
                      active={isBackgroundRefetch}
                      message={catalogUpdatingMessage}
                    />
                    <div
                      className={`transition-opacity duration-200 ${
                        isBackgroundRefetch ? 'opacity-45 pointer-events-none' : ''
                      }`}
                    >
                      <div className="space-y-4 sm:space-y-5">
                        {rooms.map((room) => (
                          <RoomListingCard
                            key={room.id}
                            room={room}
                            stay={criteria}
                            replaceMode={replaceMode}
                            replacingRoomId={replaceTargetInDraft}
                          />
                        ))}
                      </div>

                      {lastPage > 1 ? (
                        <ListPagination
                          className="mt-10"
                          page={currentPage}
                          totalPages={lastPage}
                          total={total}
                          startIndex={listStartIndex}
                          endIndex={listEndIndex}
                          language={language}
                          onPageChange={handlePageChange}
                        />
                      ) : null}
                    </div>
                  </div>
                )}
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>

      {mobileFiltersOpen ? (
        <RoomsListingSidebar
          {...sidebarProps}
          mobile
          onCloseMobile={() => setMobileFiltersOpen(false)}
        />
      ) : null}
    </div>
    </PageDataGate>
  );
};