import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, LayoutGrid } from 'lucide-react';
import { Button } from '../ui/Button.jsx';
import { GalleryLightbox } from '../gallery/GalleryLightbox.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { buildResponsiveImageProps } from '../../util/media.js';

function buildGalleryItems(urls, roomName) {
  return urls.map((url, index) => ({
    id: `room-photo-${index}`,
    image: url,
    title: roomName,
    caption: '',
    category: '',
    resort: '',
  }));
}

export function RoomDetailGallery({ gallery = [], roomName }) {
  const { t } = useApp();
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState(-1);
  const [heroLoaded, setHeroLoaded] = useState(false);
  const [heroFailed, setHeroFailed] = useState(false);
  const heroImgRef = useRef(null);

  const items = useMemo(() => buildGalleryItems(gallery, roomName), [gallery, roomName]);
  const activePhoto = gallery[activeIndex];

  useEffect(() => {
    setActiveIndex(0);
    setLightboxIndex(-1);
    setHeroLoaded(false);
    setHeroFailed(false);
  }, [roomName, gallery.length]);

  const beginPhotoChange = useCallback(() => {
    setHeroLoaded(false);
    setHeroFailed(false);
  }, []);

  const setActivePhotoIndex = useCallback(
    (nextIndex) => {
      beginPhotoChange();
      setActiveIndex(nextIndex);
    },
    [beginPhotoChange]
  );

  const markHeroLoaded = useCallback(() => {
    setHeroLoaded(true);
  }, []);

  const bindHeroImg = useCallback((node) => {
    heroImgRef.current = node;
    if (node?.complete && node.naturalWidth > 0) {
      markHeroLoaded();
    }
  }, [markHeroLoaded]);

  useLayoutEffect(() => {
    const img = heroImgRef.current;
    if (img?.complete && img.naturalWidth > 0) {
      markHeroLoaded();
    }
  }, [activePhoto, markHeroLoaded]);

  const openLightbox = useCallback((index) => {
    if (index !== activeIndex) {
      beginPhotoChange();
    }
    setActiveIndex(index);
    setLightboxIndex(index);
  }, [activeIndex, beginPhotoChange]);

  const closeLightbox = useCallback(() => {
    setLightboxIndex((idx) => {
      if (idx >= 0) setActiveIndex(idx);
      return -1;
    });
  }, []);

  const goPrevious = useCallback(() => {
    if (!items.length) return;
    setLightboxIndex((idx) => {
      const next = idx <= 0 ? items.length - 1 : idx - 1;
      setActivePhotoIndex(next);
      return next;
    });
  }, [items.length, setActivePhotoIndex]);

  const goNext = useCallback(() => {
    if (!items.length) return;
    setLightboxIndex((idx) => {
      const next = idx >= items.length - 1 ? 0 : idx + 1;
      setActivePhotoIndex(next);
      return next;
    });
  }, [items.length, setActivePhotoIndex]);

  const goHeroPrevious = useCallback(
    (e) => {
      e.stopPropagation();
      beginPhotoChange();
      setActiveIndex((i) => (i - 1 + gallery.length) % gallery.length);
    },
    [gallery.length, beginPhotoChange]
  );

  const goHeroNext = useCallback(
    (e) => {
      e.stopPropagation();
      beginPhotoChange();
      setActiveIndex((i) => (i + 1) % gallery.length);
    },
    [gallery.length, beginPhotoChange]
  );

  const activeItem = lightboxIndex >= 0 ? items[lightboxIndex] : null;

  const heroImageProps = useMemo(
    () =>
      activePhoto
        ? buildResponsiveImageProps(activePhoto, {
            defaultWidth: 1400,
            sizes: '100vw',
          })
        : null,
    [activePhoto]
  );

  if (!activePhoto) {
    return (
      <div className="w-full aspect-[16/9] max-h-[520px] rounded-[var(--radius-card,1rem)] border border-border bg-slate-950 flex items-center justify-center text-sm text-muted">
        {t('catalog.noImage', 'Image not provided')}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section className="w-full">
        <div
          role="button"
          tabIndex={0}
          onClick={() => openLightbox(activeIndex)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openLightbox(activeIndex);
            }
          }}
          className="group relative w-full aspect-[16/9] max-h-[520px] min-h-[200px] rounded-[var(--radius-card,1rem)] overflow-hidden shadow-lg bg-slate-900 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50"
          aria-label={t('gallery.viewPhoto', 'View photo')}
        >
          <img
            key={activePhoto}
            ref={bindHeroImg}
            {...heroImageProps}
            alt={roomName}
            width={1600}
            height={900}
            onLoad={markHeroLoaded}
            onError={() => {
              setHeroFailed(true);
              markHeroLoaded();
            }}
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
              heroLoaded ? 'opacity-100' : 'opacity-0'
            }`}
            loading={activeIndex === 0 ? 'eager' : heroImageProps?.loading}
            {...(activeIndex === 0 ? { fetchPriority: 'high' } : {})}
          />
          {!heroLoaded && !heroFailed ? (
            <div
              className="absolute inset-0 flex items-center justify-center pointer-events-none"
              aria-hidden
            >
              <div className="h-10 w-10 rounded-full border-2 border-amber-400/35 border-t-amber-400 motion-safe:animate-spin" />
            </div>
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/35 via-transparent to-transparent pointer-events-none" />

          {gallery.length > 1 && (
            <>
              <button
                type="button"
                onClick={goHeroPrevious}
                className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 z-10 bg-slate-950/60 hover:bg-slate-950/90 text-white rounded-full p-2.5 transition backdrop-blur-md shadow-md"
                aria-label={t('gallery.previous', 'Previous photo')}
              >
                <ChevronLeft className="w-5 h-5" aria-hidden />
              </button>
              <button
                type="button"
                onClick={goHeroNext}
                className="absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 z-10 bg-slate-950/60 hover:bg-slate-950/90 text-white rounded-full p-2.5 transition backdrop-blur-md shadow-md"
                aria-label={t('gallery.next', 'Next photo')}
              >
                <ChevronRight className="w-5 h-5" aria-hidden />
              </button>

              <div className="absolute bottom-3 left-0 right-0 flex justify-center items-center gap-1.5 z-10 pointer-events-none">
                {gallery.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActivePhotoIndex(i);
                    }}
                    className={`pointer-events-auto transition-all duration-300 rounded-full ${
                      i === activeIndex
                        ? 'w-6 h-2 bg-amber-400'
                        : 'w-2 h-2 bg-white/50 hover:bg-white/80'
                    }`}
                    aria-label={`${t('gallery.photo', 'Photo')} ${i + 1}`}
                    aria-current={i === activeIndex ? 'true' : undefined}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        {gallery.length > 1 && (
          <div
            className="mt-3 sm:mt-4 flex gap-2 sm:gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-1 md:grid md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 md:gap-3 md:overflow-visible min-h-[72px] sm:min-h-[80px] md:min-h-0"
          >
            {gallery.map((src, index) => {
              const thumbProps = buildResponsiveImageProps(src, {
                defaultWidth: 320,
                sizes: '(min-width: 768px) 120px, 28vw',
              });
              const isActive = index === activeIndex;
              return (
                <button
                  key={`thumb-${index}-${src}`}
                  type="button"
                  onClick={() => setActivePhotoIndex(index)}
                  className={`shrink-0 snap-start aspect-[16/9] w-[28%] min-w-[88px] sm:w-[22%] md:w-auto rounded-lg overflow-hidden border transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/40 ${
                    isActive
                      ? 'border-2 border-amber-500 ring-2 ring-amber-500/20 shadow-md scale-[1.02]'
                      : 'border-border/60 opacity-70 hover:opacity-100 hover:border-amber-500/50'
                  }`}
                  aria-label={`${t('gallery.photo', 'Photo')} ${index + 1}`}
                  aria-current={isActive ? 'true' : undefined}
                >
                  <img
                    {...thumbProps}
                    alt=""
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </button>
              );
            })}
          </div>
        )}
      </section>

      <div className="flex justify-end">
        <Button
          variant="outline"
          size="sm"
          leftIcon={<LayoutGrid className="w-4 h-4" />}
          onClick={() => openLightbox(activeIndex)}
          className="border-border hover:border-gold/45"
        >
          {t('resorts.viewAllPhotos', 'View All Photos')}
          {gallery.length > 0 ? ` (${gallery.length})` : ''}
        </Button>
      </div>

      <GalleryLightbox
        isOpen={lightboxIndex >= 0}
        item={activeItem}
        display={activeItem}
        counterLabel={
          lightboxIndex >= 0
            ? `${lightboxIndex + 1} / ${items.length}`
            : ''
        }
        prevLabel={t('gallery.previous', 'Previous photo')}
        nextLabel={t('gallery.next', 'Next photo')}
        onClose={closeLightbox}
        onPrevious={goPrevious}
        onNext={goNext}
      />
    </div>
  );
}