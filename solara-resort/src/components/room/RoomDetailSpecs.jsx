import React from 'react';
import { Users, BedDouble, Maximize2, Eye } from 'lucide-react';
import { useApp } from '../../context/AppContext.jsx';
import { formatGuests } from '../../util/formatters.js';

function SpecCard({ icon: Icon, label, value }) {
  if (!value) return null;

  return (
    <div className="flex flex-col gap-3 p-4 sm:p-5 rounded-[var(--radius-card)] bg-surface border border-border/80 shadow-sm hover:border-gold/25 transition-colors">
      <div className="w-10 h-10 rounded-full bg-gold/10 border border-gold/25 flex items-center justify-center shrink-0">
        <Icon className="w-4 h-4 text-gold" strokeWidth={1.75} />
      </div>
      <div>
        <p className="text-[10px] uppercase tracking-[0.18em] text-muted font-medium mb-1">{label}</p>
        <p className="text-sm font-semibold text-text leading-snug">{value}</p>
      </div>
    </div>
  );
}

export function RoomDetailSpecs({ room }) {
  const { t, language } = useApp();

  const guestTotal = room.capacity.adults + room.capacity.children;
  const guestValue =
    guestTotal > 0
      ? `${t('rooms.upTo', 'Up to')} ${formatGuests(guestTotal, language)}`
      : '';

  const bedValue =
    room.bedType && room.bedType !== '—' ? room.bedType : '';

  const sizeValue =
    room.sizeSqm > 0
      ? `${room.sizeSqm} m² / ${Math.round(room.sizeSqm * 10.76)} ft²`
      : '';

  const viewValue = room.view && room.view !== '—' ? room.view : '';

  const cards = [
    { icon: Users, label: t('rooms.maxGuests', 'Maximum Guests'), value: guestValue },
    { icon: BedDouble, label: t('rooms.bedType', 'Bed Type'), value: bedValue },
    { icon: Maximize2, label: t('rooms.livingArea', 'Room Size'), value: sizeValue },
    { icon: Eye, label: t('rooms.orientation', 'View Orientation'), value: viewValue },
  ].filter((c) => c.value);

  if (cards.length === 0) return null;

  return (
    <section aria-labelledby="room-specs-heading">
      <h2 id="room-specs-heading" className="sr-only">
        {t('rooms.specifications', 'Room specifications')}
      </h2>
      <div
        className={`grid gap-3 sm:gap-4 ${
          cards.length >= 4
            ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'
            : cards.length === 3
              ? 'grid-cols-1 sm:grid-cols-3'
              : 'grid-cols-1 sm:grid-cols-2'
        }`}
      >
        {cards.map((card) => (
          <SpecCard key={card.label} icon={card.icon} label={card.label} value={card.value} />
        ))}
      </div>
    </section>
  );
}
