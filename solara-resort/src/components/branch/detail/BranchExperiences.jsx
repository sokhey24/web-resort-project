import React from 'react';
import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { useApp } from '../../../context/AppContext.jsx';

export function BranchExperiences({ experienceCards = [] }) {
  const { t } = useApp();
  if (!experienceCards.length) return null;

  return (
    <section id="branch-experiences" className="scroll-mt-36 space-y-6">
      <div>
        <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block">
          {t('resorts.experiencesEyebrow', 'Curated Experiences')}
        </span>
        <h3 className="text-2xl font-serif font-bold text-text mt-1">
          {t('resorts.experiencesTitle', 'Moments Crafted for You')}
        </h3>
        <p className="text-xs text-muted mt-1 max-w-xl">
          {t(
            'resorts.experiencesSubtitle',
            'Wellness rituals, coastal adventures, and heritage encounters—curated by our concierge.'
          )}
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {experienceCards.map((card) => (
          <Link
            key={card.id}
            to={card.href}
            className="group block rounded-[var(--radius-card)] border border-border bg-surface overflow-hidden hover:border-gold/35 transition-colors"
          >
            <div className="aspect-[4/3] overflow-hidden bg-slate-900">
              <img
                src={card.image}
                alt={card.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                loading="lazy"
              />
            </div>
            <div className="p-4">
              <div className="flex items-center gap-2 text-gold mb-1">
                <Compass className="w-4 h-4" />
                <span className="text-[10px] uppercase tracking-widest">
                  {t('activities.heroEyebrow', 'Activities & Experiences')}
                </span>
              </div>
              <h4 className="font-serif font-semibold text-text line-clamp-1">{card.title}</h4>
              <p className="text-xs text-muted mt-1 line-clamp-2">{card.subtitle}</p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
