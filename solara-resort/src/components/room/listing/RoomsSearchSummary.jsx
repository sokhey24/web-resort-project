import React, { useMemo, useState } from 'react';
import { Calendar, Users, Building2, Pencil, ChevronDown, ChevronUp } from 'lucide-react';
import { useApp } from '../../../context/AppContext.jsx';
import { SearchWidget } from '../../../features/search/components/SearchWidget.jsx';
import { sanctuaryRegionFromCriteria } from '../../../util/searchParams.js';
import { formatRooms } from '../../../util/formatters.js';

function formatDisplayDate(iso, language) {
  if (!iso) return '—';
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return d.toLocaleDateString(language === 'km' ? 'km-KH' : 'en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function RoomsSearchSummary({ criteria, branchOptions = [] }) {
  const { t, language } = useApp();
  const [expanded, setExpanded] = useState(false);

  const sanctuaryLabel = useMemo(() => {
    if (criteria?.branchId) {
      const match = branchOptions.find(
        (o) => String(o.branchId ?? o.value) === String(criteria.branchId)
      );
      if (match?.label) return match.label;
    }
    const region = sanctuaryRegionFromCriteria(criteria, branchOptions);
    if (region) return region;
    return t('search.allDestinations', 'All Locations & Branches');
  }, [criteria, branchOptions, t]);

  const guestLine = useMemo(() => {
    const parts = [
      `${criteria.adults} ${t('search.adults', 'Adults')}`,
    ];
    if (criteria.children > 0) {
      parts.push(`${criteria.children} ${t('search.children', 'Children')}`);
    }
    parts.push(formatRooms(criteria.rooms, language));
    return parts.join(' · ');
  }, [criteria, t, language]);

  return (
    <section
      className="rounded-[var(--radius-card)] border border-border bg-surface shadow-sm overflow-hidden"
      aria-label={t('rooms.searchSummary', 'Search summary')}
    >
      <div className="p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center gap-4">
          <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 min-w-0">
            <div className="flex items-start gap-2.5 min-w-0 rounded-xl border border-border/80 bg-surface-hover/40 px-3 py-2.5">
              <Building2 className="w-4 h-4 text-gold shrink-0 mt-0.5" aria-hidden />
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wider text-muted font-semibold">
                  {t('rooms.branchSelectorTitle', 'Select Sanctuary')}
                </p>
                <p className="text-sm font-medium text-text truncate">{sanctuaryLabel}</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5 min-w-0 rounded-xl border border-border/80 bg-surface-hover/40 px-3 py-2.5 sm:col-span-1">
              <Calendar className="w-4 h-4 text-gold shrink-0 mt-0.5" aria-hidden />
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wider text-muted font-semibold">
                  {t('search.dates', 'Dates')}
                </p>
                <p className="text-sm font-medium text-text truncate">
                  {criteria.checkIn && criteria.checkOut
                    ? `${formatDisplayDate(criteria.checkIn, language)} → ${formatDisplayDate(criteria.checkOut, language)}`
                    : t('search.addDates', 'Add check-in & check-out')}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5 min-w-0 rounded-xl border border-border/80 bg-surface-hover/40 px-3 py-2.5 lg:col-span-2">
              <Users className="w-4 h-4 text-gold shrink-0 mt-0.5" aria-hidden />
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wider text-muted font-semibold">
                  {t('search.guests', 'Guests')}
                </p>
                <p className="text-sm font-medium text-text truncate">{guestLine}</p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[var(--radius-button)] border border-gold/40 bg-gold/10 text-gold text-xs font-semibold uppercase tracking-wider hover:bg-gold/15 transition-colors cursor-pointer shrink-0"
          >
            <Pencil className="w-3.5 h-3.5" aria-hidden />
            {expanded
              ? t('search.hideSearch', 'Hide search')
              : t('search.modifySearch', 'Modify search')}
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden />
            )}
          </button>
        </div>

        {criteria.checkIn && criteria.checkOut ? (
          <p className="mt-3 text-[11px] text-muted leading-relaxed border-t border-border/60 pt-3">
            {t(
              'rooms.availabilityDisclaimer',
              'Nightly rates shown are indicative. Stay availability and final pricing are confirmed when you complete your reservation.'
            )}
          </p>
        ) : null}
      </div>

      {expanded ? (
        <div className="border-t border-border bg-slate-950/40 px-3 sm:px-4 py-4">
          <SearchWidget />
        </div>
      ) : null}
    </section>
  );
}
