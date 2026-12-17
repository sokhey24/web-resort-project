import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { BranchCard } from '../../../components/branch/BranchCard.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { CatalogListLoadingPanel } from '../../../components/common/CatalogListLoading.jsx';
import { RevealOnScroll } from '../../../components/motion/RevealOnScroll.jsx';
import { StaggerItem } from '../../../components/motion/StaggerItem.jsx';
import { useBranches } from '../../../hooks/useCatalog.js';
import { useApp } from '../../../context/AppContext.jsx';
import { MainsolaraResort } from '../../../pages/Home/MainsolaraResort.jsx';
import { useSanctuaryRegions } from '../hooks/useSanctuaryRegions.js';
import { useFlagshipBranch } from '../hooks/useFlagshipBranch.js';

export function HomeSanctuariesSection() {
  const navigate = useNavigate();
  const { t } = useApp();

  const {
    branches: catalogBranches,
    loading: branchesLoading,
    error: branchesError,
    reload: reloadBranches,
  } = useBranches({ per_page: 50 });

  const {
    sanctuaryRegionKey,
    setSanctuaryRegionKey,
    branchesByRegion,
    activeRegions,
    regionBranches,
  } = useSanctuaryRegions(catalogBranches);

  const {
    flagshipBranch,
    flagshipRooms,
    flagshipLoading,
    flagshipDetailError,
    reloadFlagshipDetail,
  } = useFlagshipBranch(catalogBranches, branchesLoading);

  return (
    <RevealOnScroll as="section" className="py-20 bg-bg border-b border-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 gap-4">
          <div>
            <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block mb-2">
              {t('home.sanctuaries.tag', 'Idyllic Locales')}
            </span>
            <h2 className="text-3xl sm:text-4xl font-serif font-bold text-text tracking-tight">
              {t('home.sanctuaries.title', 'Solara Destinations & Sanctuaries')}
            </h2>
            <p className="text-sm text-muted mt-3 max-w-2xl leading-relaxed">
              {t(
                'home.sanctuaries.subtitle',
                'Discover our collection by region — each sanctuary reflects its landscape with live rates and amenities from the catalog.'
              )}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/facilities')}
            rightIcon={<ArrowRight className="w-4 h-4" />}
          >
            {t('home.allDestinations', 'All Locations')}
          </Button>
        </div>

        <div className="mb-6">
          <h3 className="text-lg font-serif font-semibold text-text mb-4">
            {t('home.sanctuaries.byRegion', 'Explore by destination')}
          </h3>
          {activeRegions.length > 0 && (
            <div
              className="flex flex-wrap gap-2 mb-8"
              role="tablist"
              aria-label={t('home.sanctuaries.regionTabs', 'Destination regions')}
            >
              {activeRegions.map((region) => {
                const isActive = sanctuaryRegionKey === region.key;
                const count = region.branches?.length ?? branchesByRegion.map.get(region.key)?.length ?? 0;
                const label = region.labelKey ? t(region.labelKey, region.defaultLabel) : region.defaultLabel;
                return (
                  <button
                    key={region.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setSanctuaryRegionKey(region.key)}
                    className={`px-4 py-2 rounded-[var(--radius-button)] text-xs font-semibold uppercase tracking-wider border transition-colors ${
                      isActive
                        ? 'bg-gold/15 border-gold text-gold'
                        : 'bg-surface border-border text-muted hover:border-gold/40 hover:text-text'
                    }`}
                  >
                    {label}
                    <span className="ml-1.5 text-[10px] opacity-80">({count})</span>
                  </button>
                );
              })}
            </div>
          )}

          {branchesError && <ErrorState message={branchesError} onRetry={reloadBranches} />}

          {!branchesError && branchesLoading && (
            <CatalogListLoadingPanel
              message={t('search.loadingResults')}
              className="min-h-[min(40vh,20rem)]"
            />
          )}

          {!branchesError && !branchesLoading && catalogBranches.length === 0 && (
            <p className="text-center text-sm text-muted py-8">
              {t('home.sanctuaries.empty', 'Sanctuaries will appear when branches are published.')}
            </p>
          )}

          {!branchesError && !branchesLoading && regionBranches.length > 0 && (
            <div
              className="grid grid-cols-1 md:grid-cols-2 gap-8 items-stretch auto-rows-fr"
              role="tabpanel"
            >
              {regionBranches.map((branch, idx) => (
                <StaggerItem key={branch.id} index={idx}>
                  <BranchCard branch={branch} featured={false} />
                </StaggerItem>
              ))}
            </div>
          )}

          {!branchesError &&
            !branchesLoading &&
            catalogBranches.length > 0 &&
            regionBranches.length === 0 && (
              <p className="text-center text-sm text-muted py-8">
                {t('home.sanctuaries.noRegionMatch', 'No sanctuaries in this region yet.')}
              </p>
            )}
        </div>

        <MainsolaraResort
          embedded
          branch={flagshipBranch}
          rooms={flagshipRooms}
          loading={flagshipLoading}
          error={branchesError ? null : flagshipDetailError}
          onRetry={() => {
            if (branchesError) reloadBranches();
            else reloadFlagshipDetail();
          }}
        />
      </div>
    </RevealOnScroll>
  );
}
