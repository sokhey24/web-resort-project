import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X } from 'lucide-react';

const LAYOUT_CLASS = {
  feature: 'col-span-2 row-span-2 min-h-[340px] sm:min-h-[400px] md:min-h-[460px]',
  wide: 'col-span-2 row-span-1 min-h-[160px] sm:min-h-[190px] md:min-h-[220px]',
  square: 'col-span-1 row-span-1 min-h-[160px] sm:min-h-[190px] md:min-h-[220px]',
  tall: 'col-span-1 row-span-2 min-h-[340px] sm:min-h-[400px] md:min-h-[460px]',
};

function photoSrc(photo) {
  return photo?.src || photo?.image || '';
}

function SpacePhotoImage({ photo, className }) {
  const src = photoSrc(photo);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [src]);

  const alt = photo?.alt || photo?.title || '';

  if (!src || broken) {
    return (
      <div
        className={`${className} bg-gradient-to-br from-stone-800 via-stone-900 to-stone-950`}
        role="img"
        aria-label={alt || 'Gallery photo unavailable'}
      />
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setBroken(true)}
      className={className}
    />
  );
}

export function RestaurantSpace({
  photos,
  title,
  subtitle,
  eyebrow,
  closeLabel = 'Close',
}) {
  const [activePhoto, setActivePhoto] = useState(null);

  useEffect(() => {
    if (!activePhoto) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setActivePhoto(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePhoto]);

  if (!Array.isArray(photos) || photos.length === 0) {
    return null;
  }

  return (
    <section className="py-16 sm:py-20 bg-surface/40 border-y border-border/60">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto space-y-3 mb-12">
          {eyebrow ? (
            <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block">{eyebrow}</span>
          ) : null}
          <h2 className="text-3xl font-serif font-bold text-text capitalize">{title}</h2>
          <p className="text-xs sm:text-sm text-muted leading-relaxed font-light">{subtitle}</p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6 md:gap-7 lg:gap-8 items-stretch">
          {photos.map((photo) => (
            <div
              key={photo.id}
              role="button"
              tabIndex={0}
              onClick={() => setActivePhoto(photo)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setActivePhoto(photo);
                }
              }}
              className={`relative overflow-hidden rounded-2xl border border-stone-800/80 shadow-md hover:shadow-xl hover:border-amber-500/40 transition-all duration-500 cursor-pointer group ${
                LAYOUT_CLASS[photo.layout] || LAYOUT_CLASS.square
              }`}
            >
              <SpacePhotoImage
                photo={photo}
                className="absolute inset-0 size-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-stone-950/60 via-transparent to-transparent opacity-60 group-hover:opacity-40 transition-opacity duration-300 pointer-events-none" />
              {photo.title ? (
                <span className="absolute bottom-3 left-3 text-[11px] font-serif tracking-wider uppercase px-2.5 py-1 rounded-md bg-stone-950/80 text-amber-200/90 border border-stone-800 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                  {photo.title}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      <AnimatePresence>
        {activePhoto ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setActivePhoto(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/90 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label={activePhoto.title || activePhoto.alt}
          >
            <div
              className="relative max-w-4xl w-full max-h-[85vh] flex flex-col items-center"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setActivePhoto(null)}
                className="absolute -top-10 right-0 text-stone-300 hover:text-white p-2"
                aria-label={closeLabel}
              >
                <X className="w-6 h-6" aria-hidden />
              </button>
              <SpacePhotoImage
                photo={activePhoto}
                className="w-full h-auto max-h-[75vh] object-contain rounded-xl shadow-2xl"
              />
              {activePhoto.title ? (
                <p className="mt-3 text-sm font-serif text-amber-200 tracking-wide text-center">
                  {activePhoto.title}
                </p>
              ) : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}