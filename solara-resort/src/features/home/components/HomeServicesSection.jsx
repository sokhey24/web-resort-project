import React from 'react';
import { Sparkles } from 'lucide-react';
import { RevealOnScroll } from '../../../components/motion/RevealOnScroll.jsx';
import { useApp } from '../../../context/AppContext.jsx';
import { useHomeCms } from '../context/HomeCmsContext.jsx';

export function HomeServicesSection() {
  const { t } = useApp();
  const { services } = useHomeCms();

  if (services.length === 0) {
    return null;
  }

  return (
    <RevealOnScroll as="section" className="py-20 bg-bg">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-16">
          <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block mb-2">
            {t('home.servicesTag', 'Holistic Hospitality')}
          </span>
          <h2 className="text-3xl sm:text-4xl font-serif font-bold text-text tracking-tight mb-4">
            {t('home.servicesTitle', 'Restorative Sanctuary Services')}
          </h2>
          <p className="text-sm text-muted">
            {t(
              'home.servicesSubtitle',
              'Designed around mindful wellness, private butler guild care, and seamless arrival logistics.'
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {services.map((srv) => (
            <div
              key={srv.id}
              className="bg-surface border border-border p-8 rounded-[var(--radius-card)] flex flex-col sm:flex-row gap-6 items-start hover:border-gold/40 transition-colors"
            >
              <div className="w-14 h-14 rounded-xl bg-gold/15 border border-gold/30 flex items-center justify-center text-gold shrink-0">
                <Sparkles className="w-7 h-7" />
              </div>
              <div className="space-y-3">
                <h3 className="text-xl font-serif font-semibold text-text">{srv.title}</h3>
                <p className="text-xs text-gold-light italic">{srv.tagline}</p>
                <p className="text-xs text-muted leading-relaxed">{srv.description}</p>
                <ul className="space-y-1.5 pt-2">
                  {srv.features.map((feat) => (
                    <li key={feat} className="text-xs text-text-secondary flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-gold shrink-0" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </div>
    </RevealOnScroll>
  );
}
