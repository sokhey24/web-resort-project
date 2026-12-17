import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../../components/ui/Button.jsx';
import { RevealOnScroll } from '../../../components/motion/RevealOnScroll.jsx';
import { MARKETING_IMAGES } from '../../../constants/marketingImages.js';
import { useHomeCms } from '../context/HomeCmsContext.jsx';

export function HomePromoSection() {
  const navigate = useNavigate();
  const { promo } = useHomeCms();

  return (
    <RevealOnScroll as="section" className="py-16 bg-bg">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative rounded-[var(--radius-modal)] overflow-hidden border border-gold/40 p-8 sm:p-12 bg-gradient-to-r from-slate-950 via-surface to-slate-950 text-white shadow-2xl">
          <div className="relative z-10 max-w-2xl space-y-4 text-left">
            <span className="text-xs uppercase tracking-[0.25em] text-gold font-bold inline-block">
              {promo.tag}
            </span>
            <h2 className="text-3xl sm:text-4xl font-serif font-bold text-white tracking-tight">
              {promo.title}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed font-light">
              {promo.description}
            </p>
            <div className="pt-4 flex flex-wrap gap-4 items-center">
              <Button
                variant="gold"
                size="md"
                onClick={() => navigate(promo.ctaPath || '/booking')}
              >
                {promo.ctaLabel}
              </Button>
              <span className="text-xs text-slate-400">{promo.validUntil}</span>
            </div>
          </div>
          <div className="absolute right-0 bottom-0 top-0 w-1/3 opacity-20 pointer-events-none hidden lg:block">
            <img
              src={promo.imageUrl || MARKETING_IMAGES.hero}
              alt="Solara promotion"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </div>
    </RevealOnScroll>
  );
}
