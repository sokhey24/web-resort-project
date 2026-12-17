import React from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Star, Share2, Sparkles, LayoutGrid } from 'lucide-react';
import { Button } from '../../ui/Button.jsx';
import { FavoriteButton } from '../../catalog/FavoriteButton.jsx';
import { BranchQuickBookBar } from '../BranchQuickBookBar.jsx';
import { SECTION_NAV } from './branchDetailShared.js';

export function BranchHeroGallery({
  branch,
  branchName,
  destinationLabel,
  ratingValue,
  reviewsCount,
  language,
  gallery,
  heroImage,
  heroMediaType = 'image',
  heroVideoUrl,
  activeImage,
  t,
  handleShare,
  onOpenGallery,
  subNavRef,
  activeSection,
  scrollToSection,
  branchRooms,
  catalogRoomTypes,
  roomFilter,
  onRoomTypeFilterChange,
  onApplyStay,
}) {
  const isVideoMode = heroMediaType === 'video' && Boolean(heroVideoUrl);
  const coverSrc = activeImage || heroImage;

  return (
    <>
      <section className="relative w-full h-[520px] md:h-[620px] lg:h-[700px] overflow-hidden bg-stone-900">
        {isVideoMode ? (
          <video
            key={heroVideoUrl}
            src={heroVideoUrl}
            poster={heroImage || undefined}
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            className="absolute inset-0 w-full h-full object-cover scale-[1.01]"
          />
        ) : coverSrc ? (
          <img
            key={coverSrc}
            src={coverSrc}
            alt={branch?.name || branchName || 'Sanctuary Cover'}
            className="absolute inset-0 w-full h-full object-cover scale-[1.01]"
            loading="eager"
            fetchPriority="high"
            decoding="async"
          />
        ) : null}
        <div className="absolute inset-0 z-10 bg-gradient-to-t from-stone-950 via-stone-950/40 to-stone-950/20 pointer-events-none" />
        <div className="absolute inset-0 z-10 bg-gradient-to-r from-stone-950/60 via-transparent to-stone-950/60 pointer-events-none" />

        <div
          className="relative z-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-10 lg:pb-14 flex flex-col h-full justify-end transition-[padding] duration-200"
          style={{ paddingTop: 'calc(var(--site-header-height, 68px) + 20px)' }}
        >
          <nav
            className="flex items-center gap-2 text-xs text-muted mb-6 flex-wrap"
            aria-label={t('common.breadcrumb', 'Breadcrumb')}
          >
            <Link to="/" className="hover:text-gold transition-colors font-medium">
              {t('brand.name', 'Solara Resort & Spa')}
            </Link>
            <span className="text-border">/</span>
            <Link to="/facilities" className="hover:text-gold transition-colors">
              {t('nav.branches', 'Our Locations')}
            </Link>
            <span className="text-border">/</span>
            <span className="text-text-secondary">{destinationLabel}</span>
          </nav>

          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-8">
            <div className="max-w-3xl">
              <div className="flex flex-wrap items-center gap-2 mb-4">
                {destinationLabel && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/70 backdrop-blur-md border border-white/10 text-[11px] uppercase tracking-widest text-slate-100">
                    <MapPin className="w-3.5 h-3.5 text-gold" />
                    {destinationLabel}
                  </span>
                )}
                {ratingValue > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/70 backdrop-blur-md border border-gold/25 text-[11px] text-gold-light">
                    <Star className="w-3.5 h-3.5 fill-gold text-gold" />
                    <span className="font-semibold">{ratingValue.toFixed(2)}</span>
                    <span className="text-slate-300 font-normal">
                      · {reviewsCount} {t('resorts.guestReviews', 'guest reviews')}
                    </span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/60 backdrop-blur-md border border-white/10 text-[10px] uppercase tracking-[0.18em] text-gold/90">
                  <Sparkles className="w-3.5 h-3.5" />
                  {t('resorts.sanctuaryBadge', 'Solara Sanctuary')}
                </span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-serif font-bold text-white tracking-tight leading-[1.05]">
                {branchName}
              </h1>
              {branch.tagline && (
                <p className="mt-3 text-sm sm:text-base text-slate-300 font-light max-w-xl">
                  {language === 'km' && branch.raw?.tagline_km ? branch.raw.tagline_km : branch.tagline}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {gallery.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  className="border-white/20 bg-slate-950/50 text-white hover:border-gold/50 backdrop-blur-md"
                  leftIcon={<LayoutGrid className="w-4 h-4" />}
                  onClick={onOpenGallery}
                >
                  {t('resorts.viewAllPhotos', 'View All Photos')} ({gallery.length})
                </Button>
              )}
              <FavoriteButton kind="resort" id={branch.id} size="lg" />
              <Button
                variant="outline"
                size="sm"
                className="border-white/20 bg-slate-950/40 text-white hover:border-gold/50 backdrop-blur-md"
                onClick={handleShare}
                leftIcon={<Share2 className="w-4 h-4" />}
              >
                {t('resorts.share', 'Share')}
              </Button>
            </div>
          </div>
        </div>
      </section>

      <div className="relative z-30 -mt-8 sm:-mt-10 lg:-mt-12 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <BranchQuickBookBar
          branchId={branch.id}
          branchName={branchName}
          resortId={branch.resortId}
          branchRooms={branchRooms}
          catalogRoomTypes={catalogRoomTypes}
          roomTypeFilter={roomFilter}
          onRoomTypeFilterChange={onRoomTypeFilterChange}
          onApplyStay={onApplyStay}
        />
      </div>

      <div
        ref={subNavRef}
        className="sticky top-28 md:top-36 z-40 border-b border-border bg-[#0a0e17]/92 backdrop-blur-xl"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-3 overflow-x-auto scrollbar-none py-3">
          <nav className="flex items-center gap-1 min-w-0 flex-1" aria-label={t('resorts.sectionNav', 'Page sections')}>
            {SECTION_NAV.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-gold/15 text-gold border border-gold/35'
                      : 'text-muted hover:text-gold border border-transparent hover:border-gold/20'
                  }`}
                >
                  {t(item.labelKey, item.fallback)}
                </button>
              );
            })}
          </nav>
          <Button
            variant="gold"
            size="sm"
            className="shrink-0 shadow-md"
            onClick={() => scrollToSection('accommodations')}
          >
            {t('resorts.checkAvailability', 'Check Availability')}
          </Button>
        </div>
      </div>
    </>
  );
}
