import React from 'react';
import { RevealOnScroll } from '../../../components/motion/RevealOnScroll.jsx';
import { useHomeCms } from '../context/HomeCmsContext.jsx';

export function HomeTrustPillarsSection() {
  const { trustPillars } = useHomeCms();

  return (
    <RevealOnScroll as="section" className="border-b border-border bg-surface/60 py-6" y={16}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
          {trustPillars.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div key={pillar.title} className="flex flex-col items-center gap-1.5">
                <Icon className="w-5 h-5 text-gold shrink-0" aria-hidden />
                <span className="text-xs font-semibold text-text uppercase tracking-wider">
                  {pillar.title}
                </span>
                <span className="text-[11px] text-muted">{pillar.description}</span>
              </div>
            );
          })}
        </div>
      </div>
    </RevealOnScroll>
  );
}
