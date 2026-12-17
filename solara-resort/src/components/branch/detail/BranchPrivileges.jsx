import React, { useMemo } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useApp } from '../../../context/AppContext.jsx';
import { PRIVILEGE_TILES } from './branchDetailShared.js';

export function BranchPrivileges({ branch }) {
  const { t } = useApp();
  const privilegeTiles = useMemo(() => {
    const amenities = branch?.amenities || [];
    return PRIVILEGE_TILES.map((tile) => ({
      ...tile,
      amenityLabel: amenities.find((item) => tile.match.test(String(item))) || null,
    }));
  }, [branch?.amenities]);

  return (
    <section id="branch-amenities" className="scroll-mt-36 space-y-6">
      <div>
        <span className="text-xs uppercase tracking-[0.2em] text-gold font-medium block">
          {t('branches.amenities', 'Branch Features & Inclusions')}
        </span>
        <h3 className="text-2xl font-serif font-bold text-text mt-1">
          {t('resorts.keyPrivileges', 'Key Privileges')}
        </h3>
        <p className="text-xs text-muted mt-1">
          {t('resorts.privilegesSubtitle', 'Curated conveniences reserved for Solara residents')}
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {privilegeTiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <div
              key={tile.titleKey}
              className="group relative overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface p-5 hover:border-gold/35 transition-colors"
            >
              <div className="absolute inset-0 bg-gradient-to-br from-gold/5 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="flex items-start gap-4 relative">
                <div className="w-11 h-11 rounded-[var(--radius-button)] bg-gold/10 border border-gold/25 flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5 text-gold" />
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-text font-serif">
                    {tile.amenityLabel || t(tile.titleKey, tile.titleFallback)}
                  </h4>
                  <p className="text-xs text-muted mt-1 leading-relaxed">
                    {t(tile.descKey, tile.descFallback)}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {(branch?.amenities || []).length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
          {branch.amenities.map((amenity) => (
            <div
              key={amenity}
              className="flex items-center gap-2.5 px-3 py-2 rounded-[var(--radius-button)] bg-bg-secondary/80 border border-border/60 text-xs text-text-secondary"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-gold shrink-0" />
              <span>{amenity}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
