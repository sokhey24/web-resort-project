import React, { useCallback, useState, useMemo, useEffect } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Filter, Star, RotateCcw, MapPin, Sparkles, LayoutGrid, Map } from 'lucide-react';
import { HeroSection } from '../../components/ui/HeroSection.jsx';
import { BranchCard } from '../../components/branch/BranchCard.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { LoadingSpinner } from '../../components/common/LoadingSpinner.jsx';
import {
  CatalogListLoadingOverlay,
  CatalogListLoadingPanel,
} from '../../components/common/CatalogListLoading.jsx';
import { useSmoothLoadingGate } from '../../hooks/useSmoothLoadingGate.js';
import { PageDataGate } from '../../components/common/PageDataGate.jsx';
import { formatCurrency } from '../../util/currency.js';
import { HERO_HEIGHT_MARKETING_CLASS } from '../../util/layoutMetrics.js';
import { useApp } from '../../context/AppContext.jsx';
import {
  BRANCHES_PAGE_SIZE,
  useSearchDestinationOptions,
  useResortSearchResults,
} from '../../hooks/useSearch.js';
import { SearchWidget } from '../../features/search/components/SearchWidget.jsx';
import { SearchStayNotice } from '../../features/search/components/SearchStayNotice.jsx';
import { Pagination } from '../../components/common/Pagination.jsx';
import { usePaginationMeta } from '../../hooks/useCatalog.js';
import {
  applyDestinationRegionParams,
  applySanctuaryTypeParams,
  sanctuaryRegionFromCriteria,
  sanctuaryRegionMatches,
} from '../../util/searchParams.js';
import {
  SANCTUARY_TYPE_PILLS,
  resolveActiveSanctuaryType,
  isSanctuaryTypePillActive,
} from '../../constants/sanctuaryTypes.js';
import heroImage from '../../assets/images/hero_solara_resort_1790692958491.jpg';
import { MARKETING_IMAGES } from '../../constants/marketingImages.js';
import { useWebsiteContent } from '../../hooks/useWebsiteContent.js';
import { getCmsMediaUrl } from '../../util/marketingContent.js';
import { StaggerItem } from '../../components/motion/StaggerItem.jsx';
import {
  BRANCH_LIST_GRID_CLASS,
} from '../../constants/branchCardLayout.js';
import LeafletResortMap from '../../components/maps/LeafletResortMap.jsx';
import { useDocumentMeta } from '../../hooks/useDocumentMeta.js';
import { resolveActivityImage } from '../../util/media.js';
import { ROUTES } from '../../config/routes.js';

function branchDetailPath(branch) {
  const slug = branch?.slug ?? branch?.id;
  return slug ? `/facilities/${slug}` : null;
}

export const BranchesPage = () => {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { currency, t, language } = useApp();
  const { grouped: cmsGrouped } = useWebsiteContent();

  const branchesOgImage = useMemo(
    () =>
      resolveActivityImage(
        getCmsMediaUrl(cmsGrouped, 'branches', 'hero_image') || MARKETING_IMAGES.hero || heroImage
      ),
    [cmsGrouped]
  );

  useDocumentMeta({
    title: t('branches.pageTitle', 'Our Luxury Sanctuaries & Locations'),
    description: t(
      'branches.pageSubtitle',
      'Discover Solara Resort & Spa across Cambodia—from coastal shores in Koh Rong to heritage pavilions in Siem Reap and mountain retreats in Kampot.'
    ),
    canonicalPath: `${ROUTES.facilities}${location.search}`,
    ogImage: branchesOgImage || undefined,
  });

  const sortParam = searchParams.get('sort') || 'recommended';
  const maxPriceParam = Number(searchParams.get('maxPrice')) || 0;
  const ratingParam = Number(searchParams.get('minRating')) || 0;

  const [sort, setSort] = useState(sortParam);
  const [maxPrice, setMaxPrice] = useState(maxPriceParam || 1000);
  const [minRating, setMinRating] = useState(ratingParam);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [budgetInputDraft, setBudgetInputDraft] = useState(String(maxPriceParam || 1000));
  const viewMode = searchParams.get('view') === 'map' ? 'map' : 'list';

  const {
    criteria,
    resorts: filteredBranches,
    total,
    meta,
    status,
    error,
    reload,
    hasData,
    isFetching,
  } = useResortSearchResults({ page, sort, maxPrice, minRating });

  const catalogLoadingMessage = t('search.loadingResults', 'Locating sanctuaries…');
  const catalogUpdatingMessage = t('branches.updatingCatalog', 'Updating sanctuaries…');
  const initialCatalogLoading =
    !error && (status === 'loading' && !hasData);
  const showSmoothLoader = useSmoothLoadingGate(initialCatalogLoading, { minMs: 550 });
  const isBackgroundRefetch =
    Boolean(hasData && isFetching && !initialCatalogLoading && !showSmoothLoader) && !error;

  const { page: currentPage, lastPage, total: totalFromApi, perPage } = usePaginationMeta(meta);
  const { destinationOptions: filterDestinationOptions, branchOptions } =
    useSearchDestinationOptions();

  const activeRegion = useMemo(
    () => sanctuaryRegionFromCriteria(criteria, branchOptions),
    [criteria, branchOptions]
  );

  const activeSanctuaryType = useMemo(() => resolveActiveSanctuaryType(criteria), [criteria]);

  const showingAllBranches =
    !criteria.branchId && !criteria.destination && !activeSanctuaryType;

  const maxPriceSlider = useMemo(() => {
    if (!filteredBranches.length) return 1000;
    const peak = filteredBranches.reduce(
      (m, b) => Math.max(m, Number(b.startingPrice) || 0),
      0
    );
    return Math.max(50, Math.ceil(Math.max(peak, 50) / 50) * 50);
  }, [filteredBranches]);

  const effectiveSliderMax = useMemo(
    () => Math.max(maxPriceSlider, Number(maxPrice) || 0, 50),
    [maxPriceSlider, maxPrice]
  );

  const destinationOptions = useMemo(
    () => [
      {
        value: '',
        label: t('search.allDestinations', 'All Locations & Branches'),
        count: totalFromApi || total || filteredBranches.length,
      },
      ...filterDestinationOptions
        .filter((opt) => opt.value !== '')
        .map((opt) => ({
          ...opt,
          count: opt.count ?? 0,
        })),
    ],
    [filterDestinationOptions, filteredBranches.length, total, totalFromApi, t]
  );

  const mapExplorerBranches = useMemo(
    () =>
      filteredBranches
        .filter(
          (b) =>
            Number.isFinite(Number(b.latitude)) && Number.isFinite(Number(b.longitude))
        )
        .map((b) => ({
          ...b,
          detailPath: branchDetailPath(b),
        })),
    [filteredBranches]
  );

  const setViewMode = useCallback(
    (mode) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (mode === 'map') {
          next.set('view', 'map');
        } else {
          next.delete('view');
        }
        return next;
      });
    },
    [setSearchParams]
  );

  const resultsSummary = useMemo(() => {
    if (isBackgroundRefetch) {
      return catalogUpdatingMessage;
    }
    if (status === 'loading' || showSmoothLoader || initialCatalogLoading) {
      return catalogLoadingMessage;
    }
    const totalCount = totalFromApi ?? total ?? filteredBranches.length;
    const pageSize = perPage || BRANCHES_PAGE_SIZE;
    const start = (currentPage - 1) * pageSize + 1;
    const end = Math.min(currentPage * pageSize, totalCount);
    if (language === 'km') {
      return `បង្ហាញ ${start}–${end} នៃ ${totalCount} សាខា`;
    }
    return `Showing ${start}–${end} of ${totalCount} branches`;
  }, [
    status,
    isBackgroundRefetch,
    showSmoothLoader,
    initialCatalogLoading,
    catalogLoadingMessage,
    catalogUpdatingMessage,
    totalFromApi,
    total,
    filteredBranches.length,
    perPage,
    currentPage,
    language,
    t,
  ]);

  useEffect(() => {
    if (maxPriceParam > 0) return;
    setMaxPrice(maxPriceSlider);
  }, [maxPriceSlider, maxPriceParam]);

  useEffect(() => {
    setBudgetInputDraft(String(maxPrice || ''));
  }, [maxPrice]);

  useEffect(() => {
    setSort(sortParam);
    setMaxPrice(maxPriceParam || maxPriceSlider);
    setMinRating(ratingParam);
    setPage(1);
  }, [
    sortParam,
    maxPriceParam,
    ratingParam,
    criteria.destination,
    criteria.sanctuaryType,
    criteria.branchId,
    criteria.checkIn,
    criteria.checkOut,
    maxPriceSlider,
  ]);

  const handleMaxPriceChange = useCallback(
    (value) => {
      const num = Number(value);
      if (Number.isNaN(num)) return;

      const clamped = Math.max(50, Math.min(10000, Math.round(num)));

      setMaxPrice(clamped);
      setPage(1);

      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (clamped < maxPriceSlider) {
          next.set('maxPrice', String(clamped));
        } else if (clamped > maxPriceSlider) {
          next.set('maxPrice', String(clamped));
        } else {
          next.delete('maxPrice');
        }
        return next;
      });
    },
    [maxPriceSlider, setSearchParams]
  );

  const commitBudgetInput = useCallback(() => {
    const parsed = parseFloat(budgetInputDraft);
    if (!Number.isNaN(parsed) && parsed > 0) {
      handleMaxPriceChange(parsed);
    } else {
      setBudgetInputDraft(String(maxPrice || ''));
    }
  }, [budgetInputDraft, handleMaxPriceChange, maxPrice]);

  const updateParam = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (!value) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    setSearchParams(next);
  };

  const handleClearFilters = () => {
    setSort('recommended');
    setMaxPrice(maxPriceSlider);
    setMinRating(0);
    setPage(1);
    setSearchParams(new URLSearchParams());
  };

  const syncDestinationFilter = (destination) => {
    setPage(1);
    const next = applyDestinationRegionParams(searchParams, destination || '');
    if (destination) {
      next.delete('region');
    }
    setSearchParams(next);
  };

  const syncSanctuaryTypeFilter = (typeId) => {
    setPage(1);
    setSearchParams(applySanctuaryTypeParams(searchParams, typeId || ''));
  };

  const isSidebarOptionActive = (opt) => {
    if (!opt.value) {
      return showingAllBranches;
    }
    if (criteria.branchId) {
      return false;
    }
    return (
      criteria.destination === opt.value ||
      sanctuaryRegionMatches(opt.value, criteria.destination)
    );
  };

  const pageHeroImage =
    getCmsMediaUrl(cmsGrouped, 'branches', 'hero_image') ||
    MARKETING_IMAGES.hero ||
    heroImage;

  return (
    <PageDataGate loading={initialCatalogLoading} message={catalogLoadingMessage}>
    <div className="w-full min-w-0 overflow-x-hidden pb-page-safe">
      <HeroSection
        image={pageHeroImage}
        badge={t('brand.name', 'SOLARA RESORT & SPA')}
        title={t('branches.pageTitle', 'Our Luxury Sanctuaries & Locations')}
        subtitle={t(
          'branches.pageSubtitle',
          'Explore our bespoke branches across Cambodia—from private island shores in Koh Rong to heritage pavilions in Siem Reap and mist-kissed highlands in Kampot.'
        )}
        heightClass={HERO_HEIGHT_MARKETING_CLASS}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-10 relative z-20">
        <SearchWidget />
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-10">
        <div className="bg-surface/80 backdrop-blur-md border border-border rounded-[var(--radius-card)] p-4 sm:p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-3 px-0.5 text-xs font-semibold text-gold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t('branches.sanctuaryTypeTitle', 'Sanctuary Type / Region')}</span>
          </div>

          <div
            className="flex flex-wrap gap-2"
            role="tablist"
            aria-label={t('branches.sanctuaryTypeTitle', 'Sanctuary Type / Region')}
          >
            {SANCTUARY_TYPE_PILLS.map((pill) => {
              const isSelected = isSanctuaryTypePillActive(pill.id, criteria);
              return (
                <button
                  key={pill.id || 'all'}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => syncSanctuaryTypeFilter(pill.id)}
                  className={`px-4 py-2.5 rounded-full text-xs font-semibold uppercase tracking-wider border transition-all duration-300 cursor-pointer ${
                    isSelected
                      ? 'bg-gold/15 border-gold text-gold shadow-sm'
                      : 'bg-surface border-border text-muted hover:border-gold/40 hover:text-text'
                  }`}
                >
                  {t(pill.labelKey, pill.defaultLabel)}
                </button>
              );
            })}
          </div>

          {activeRegion && (
            <p className="mt-3 text-[11px] text-muted flex items-center gap-1.5 px-0.5">
              <MapPin className="w-3.5 h-3.5 text-gold shrink-0" />
              <span>
                {t('branches.filteredByDestination', 'Filtered by location')}:{' '}
                <span className="text-text font-medium">{activeRegion}</span>
              </span>
            </p>
          )}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-10">
        <SearchStayNotice criteria={criteria} />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 mb-8 border-b border-border">
          <div>
            <h2 className="text-2xl font-serif font-bold text-text">
              {criteria.branchId
                ? t('branches.filteredBranch', 'Selected branch')
                : activeRegion
                  ? `${t('branches.titleInRegionPrefix', 'Sanctuaries in')} ${activeRegion}`
                  : activeSanctuaryType
                    ? t(
                        SANCTUARY_TYPE_PILLS.find((p) => p.id === activeSanctuaryType)?.labelKey ||
                          'branches.sanctuaryTypeAll',
                        SANCTUARY_TYPE_PILLS.find((p) => p.id === activeSanctuaryType)?.defaultLabel ||
                          'All Sanctuaries'
                      )
                    : t('branches.allBranchesTitle', 'All Solara Resort Branches')}
            </h2>
            <div
              className="text-xs text-muted mt-0.5 flex items-center gap-2 min-h-[1.125rem]"
              aria-live="polite"
              aria-busy={showSmoothLoader || isBackgroundRefetch}
            >
              {showSmoothLoader || isBackgroundRefetch ? (
                <div className="inline-flex shrink-0 scale-[0.35] origin-left -mr-6" aria-hidden>
                  <LoadingSpinner />
                </div>
              ) : null}
              <span className="truncate">{resultsSummary}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap justify-end">
            <div
              className="flex items-center rounded-[var(--radius-button)] border border-border bg-surface p-0.5"
              role="group"
              aria-label={t('branches.viewMode', 'Results view')}
            >
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-pressed={viewMode === 'list'}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-[var(--radius-button)] text-xs font-medium transition-colors cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-gold/15 text-gold border border-gold/30'
                    : 'text-muted hover:text-text'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" aria-hidden />
                <span>{t('branches.viewList', 'Grid')}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('map')}
                aria-pressed={viewMode === 'map'}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-[var(--radius-button)] text-xs font-medium transition-colors cursor-pointer ${
                  viewMode === 'map'
                    ? 'bg-gold/15 text-gold border border-gold/30'
                    : 'text-muted hover:text-text'
                }`}
              >
                <Map className="w-3.5 h-3.5" aria-hidden />
                <span>{t('branches.viewMap', 'Map')}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setMobileFilterOpen(!mobileFilterOpen)}
              className="lg:hidden flex items-center gap-2 px-3 py-2 rounded-[var(--radius-button)] bg-surface border border-border text-xs text-text cursor-pointer"
            >
              <Filter className="w-4 h-4 text-gold" />
              <span>{t('resorts.filterTitle', 'Filters')}</span>
            </button>

            <div className="flex items-center gap-2">
              <span className="text-xs text-muted hidden sm:inline">{t('resorts.sort', 'Sort')}:</span>
              <select
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value);
                  updateParam('sort', e.target.value);
                }}
                className="bg-surface border border-border text-text text-xs rounded-[var(--radius-button)] px-3 py-2 focus:outline-none focus:border-gold cursor-pointer"
              >
                <option value="recommended">{t('resorts.recommended', 'Recommended')}</option>
                <option value="price-asc">{t('resorts.priceAsc', 'Price: Low to High')}</option>
                <option value="price-desc">{t('resorts.priceDesc', 'Price: High to Low')}</option>
                <option value="rating">{t('resorts.ratingDesc', 'Highest Guest Rating')}</option>
              </select>
            </div>
          </div>
        </div>

        {status === 'error' && (
          <ErrorState
            title={t('resorts.loadErrorTitle', 'Unable to load branches')}
            message={error}
            onRetry={reload}
          />
        )}

        {status !== 'error' && (
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
            <aside className={`lg:block ${mobileFilterOpen ? 'block' : 'hidden'} space-y-6 lg:col-span-1`}>
              <div className="bg-surface border border-border p-6 rounded-[var(--radius-card)] space-y-6">
                <div className="flex items-center justify-between pb-3 border-b border-border">
                  <span className="text-xs font-semibold uppercase tracking-wider text-text font-serif">
                    {t('branches.filterTitle', 'Filter Branches')}
                  </span>
                  {(!showingAllBranches || minRating > 0 || maxPrice < maxPriceSlider) && (
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="text-xs text-gold hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{t('common.reset', 'Reset')}</span>
                    </button>
                  )}
                </div>

                <div className="space-y-2.5">
                  <label className="text-xs font-medium text-text block">
                    {t('search.destination', 'Branch / Location')}
                  </label>
                  <div className="space-y-1.5 text-xs text-text-secondary">
                    {destinationOptions.map((opt) => (
                      <button
                        key={opt.value || 'all'}
                        type="button"
                        onClick={() => syncDestinationFilter(opt.value)}
                        className={`w-full text-left px-2.5 py-1.5 rounded transition-colors flex items-center justify-between cursor-pointer ${
                          isSidebarOptionActive(opt)
                            ? 'bg-gold/15 text-gold font-medium border border-gold/30'
                            : 'hover:bg-surface-hover text-muted hover:text-text'
                        }`}
                      >
                        <span className="truncate">{opt.label}</span>
                        {opt.count != null && (
                          <span className="text-[11px] opacity-70 shrink-0">{opt.count}</span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 pt-4 border-t border-border">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-text">
                      {t('resorts.budget', 'Nightly Budget')}
                    </label>
                    <span className="text-xs font-serif font-bold text-gold tabular-nums">
                      {formatCurrency(maxPrice, currency)}
                    </span>
                  </div>

                  <input
                    type="range"
                    min={50}
                    max={effectiveSliderMax}
                    step={25}
                    value={Math.min(maxPrice, effectiveSliderMax)}
                    onChange={(e) => handleMaxPriceChange(Number(e.target.value))}
                    className="w-full h-1.5 bg-border rounded-lg appearance-none cursor-pointer accent-gold"
                    aria-label={t('resorts.budget', 'Nightly Budget')}
                  />

                  <div className="flex items-center gap-2 pt-1">
                    <div className="relative flex-1">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted font-medium">
                        {currency === 'KHR' ? '៛' : '$'}
                      </span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={50}
                        max={10000}
                        step={1}
                        value={budgetInputDraft}
                        placeholder={t('rooms.budgetPlaceholder', 'e.g. 250')}
                        onChange={(e) => setBudgetInputDraft(e.target.value)}
                        onBlur={commitBudgetInput}
                        onKeyDown={(e) => e.key === 'Enter' && commitBudgetInput()}
                        className="w-full pl-7 pr-3 py-1.5 text-xs rounded-[var(--radius-button)] bg-surface border border-border text-text focus:outline-none focus:border-gold transition-colors"
                        aria-label={t('rooms.budgetCustom', 'Exact amount')}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={commitBudgetInput}
                      className="px-3 py-1.5 text-xs font-medium rounded-[var(--radius-button)] bg-gold/10 hover:bg-gold/20 text-gold border border-gold/30 transition-colors cursor-pointer"
                    >
                      {t('rooms.budgetFind', 'FIND')}
                    </button>
                  </div>

                  <p className="text-[10px] text-muted leading-relaxed">
                    {t('rooms.budgetHint', 'Adjust nightly budget — final rates confirmed at booking.')}
                  </p>
                </div>

                <div className="space-y-2.5 pt-4 border-t border-border">
                  <label className="text-xs font-medium text-text block">
                    {t('resorts.minRating', 'Minimum Rating')}
                  </label>
                  <div className="space-y-1.5">
                    {[0, 4.8, 4.9, 4.95].map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => {
                          setMinRating(rate);
                          updateParam('minRating', rate > 0 ? String(rate) : '');
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-colors flex items-center gap-2 cursor-pointer ${
                          minRating === rate
                            ? 'bg-gold/15 text-gold font-medium border border-gold/30'
                            : 'hover:bg-surface-hover text-muted hover:text-text'
                        }`}
                      >
                        <Star className="w-3.5 h-3.5 fill-gold text-gold" />
                        <span>
                          {rate === 0
                            ? t('resorts.anyRating', 'Any Rating')
                            : `${rate}+ ${t('resorts.stars', 'Stars')}`}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </aside>

            <main className="lg:col-span-3 min-w-0 relative min-h-[min(50vh,28rem)]">
              <div
                className={`absolute inset-0 z-20 flex items-center justify-center transition-opacity duration-500 ease-in-out ${
                  showSmoothLoader
                    ? 'opacity-100'
                    : 'opacity-0 pointer-events-none'
                }`}
                aria-hidden={!showSmoothLoader}
              >
                <CatalogListLoadingPanel
                  message={catalogLoadingMessage}
                  className="w-full h-full min-h-[inherit]"
                />
              </div>

              <div
                className={`space-y-6 transition-all duration-500 ease-out ${
                  showSmoothLoader
                    ? 'opacity-0 translate-y-2 pointer-events-none'
                    : 'opacity-100 translate-y-0'
                }`}
                aria-busy={isBackgroundRefetch}
              >
                {status === 'empty' ? (
                  <EmptyState
                    title={t('resorts.noFoundTitle', 'No Branches Match Your Criteria')}
                    description={t(
                      'resorts.noFoundDesc',
                      "We couldn't find any branches matching your current filters. Try resetting your search parameters."
                    )}
                    actionText={t('resorts.resetAll', 'Reset All Filters')}
                    onAction={handleClearFilters}
                  />
                ) : (
                  <div className="relative min-h-[12rem]">
                    <CatalogListLoadingOverlay
                      active={isBackgroundRefetch}
                      message={catalogUpdatingMessage}
                    />
                    <div
                      className={`space-y-6 transition-opacity duration-500 ease-in-out ${
                        isBackgroundRefetch ? 'opacity-55 pointer-events-none' : 'opacity-100'
                      }`}
                    >
                      {viewMode === 'map' ? (
                        <div className="space-y-4">
                          <p className="text-xs text-muted px-0.5">
                            {mapExplorerBranches.length > 0
                              ? t(
                                  'branches.mapExplorerHint',
                                  'Explore sanctuaries with charted coordinates across Cambodia. Satellite and dark layers use free Esri and CARTO tiles — no Google Cloud billing required.'
                                )
                              : t(
                                  'branches.mapExplorerEmpty',
                                  'No branches on this page have GPS coordinates yet. Switch to grid view or adjust filters.'
                                )}
                          </p>
                          <LeafletResortMap
                            branches={mapExplorerBranches}
                            heightClass="h-[min(70vh,560px)]"
                            className="!rounded-[var(--radius-card)]"
                          />
                        </div>
                      ) : (
                        <div className={BRANCH_LIST_GRID_CLASS}>
                          {filteredBranches.map((branch, index) => (
                            <StaggerItem key={branch.id} index={index} staggerStep={0} staggerCap={0}>
                              <BranchCard branch={branch} variant="list" index={index} />
                            </StaggerItem>
                          ))}
                        </div>
                      )}

                      {status === 'results' && lastPage > 1 ? (
                        <Pagination
                          className="pt-8 border-t border-border"
                          page={currentPage}
                          totalPages={lastPage}
                          onPageChange={(next) => {
                            setPage(next);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                        />
                      ) : null}
                    </div>
                  </div>
                )}
              </div>
            </main>
          </div>
        )}
      </div>
    </div>
    </PageDataGate>
  );
};

export default BranchesPage;
