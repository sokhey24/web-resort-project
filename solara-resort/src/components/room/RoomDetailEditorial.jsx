import React, { useMemo } from 'react';
import { CheckCircle2, Sparkles, Crown, Gem } from 'lucide-react';
import { useApp } from '../../context/AppContext.jsx';

function EditorialBlock({ eyebrow, title, icon: Icon, children, className = '' }) {
  if (!children) return null;

  return (
    <section className={`space-y-4 ${className}`}>
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-gold">
        {Icon ? <Icon className="w-3.5 h-3.5" /> : null}
        <span>{eyebrow}</span>
      </div>
      {title ? (
        <h3 className="text-xl sm:text-2xl font-serif font-bold text-text leading-snug">{title}</h3>
      ) : null}
      {children}
    </section>
  );
}

export function RoomDetailEditorial({ room }) {
  const { t, language } = useApp();

  const sections = useMemo(() => {
    const raw = room?.raw || {};
    const typeRaw = raw.room_type || raw.roomType || {};

    const about = (room?.description || '').trim();

    const highlights = [];
    const notes = String(raw.notes || '').trim();
    const typeDescription = String(typeRaw.description || '').trim();
    if (notes && notes !== typeDescription && notes !== about) {
      highlights.push(notes);
    }
    if (typeRaw.breakfast_included) {
      highlights.push(
        t('rooms.typeBreakfastIncluded', 'Complimentary breakfast included for this room category')
      );
    }
    if (typeRaw.free_cancellation) {
      highlights.push(
        t('rooms.typeFreeCancellation', 'Free cancellation available for qualifying stays')
      );
    }

    const privileges = (raw.resort?.facilities || [])
      .map((f) => {
        if (language === 'km' && f?.name_km) return f.name_km;
        return f?.name;
      })
      .filter(Boolean);

    const amenities = Array.isArray(room?.amenities) ? room.amenities.filter(Boolean) : [];

    return { about, highlights, privileges, amenities };
  }, [room, t, language]);

  const hasAny =
    sections.about ||
    sections.highlights.length > 0 ||
    sections.privileges.length > 0 ||
    sections.amenities.length > 0;

  if (!hasAny) return null;

  return (
    <div className="space-y-12 lg:space-y-14">
      <EditorialBlock
        eyebrow={t('rooms.aboutAccommodation', 'About This Accommodation')}
        title={t('rooms.designedSerenity', 'Designed for Serenity & Mindful Seclusion')}
        icon={Sparkles}
        className="pb-10 border-b border-border/70"
      >
        {sections.about ? (
          <p className="text-sm sm:text-base text-muted leading-relaxed font-light whitespace-pre-line max-w-3xl">
            {sections.about}
          </p>
        ) : null}
      </EditorialBlock>

      <EditorialBlock
        eyebrow={t('rooms.highlightsTitle', 'Room Highlights')}
        title=""
        icon={Gem}
        className={sections.highlights.length ? 'pb-10 border-b border-border/70' : 'hidden'}
      >
        <ul className="space-y-3 max-w-3xl">
          {sections.highlights.map((line) => (
            <li
              key={line}
              className="flex gap-3 text-sm text-text-secondary leading-relaxed pl-1"
            >
              <span className="mt-2 w-1 h-1 rounded-full bg-gold shrink-0" aria-hidden />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </EditorialBlock>

      <EditorialBlock
        eyebrow={t('rooms.includedPrivileges', 'Included Privileges')}
        title={t('resorts.featuresPrivileges', 'Villa Privileges Included in Your Stay')}
        icon={Crown}
        className={sections.privileges.length ? 'pb-10 border-b border-border/70' : 'hidden'}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {sections.privileges.map((name) => (
            <div
              key={name}
              className="flex items-center gap-3 p-3.5 rounded-[var(--radius-button)] bg-surface border border-border/70 text-sm text-text"
            >
              <CheckCircle2 className="w-4 h-4 text-gold shrink-0" />
              <span>{name}</span>
            </div>
          ))}
        </div>
      </EditorialBlock>

      <EditorialBlock
        eyebrow={t('rooms.amenitiesTitle', 'Amenities')}
        title=""
        icon={CheckCircle2}
      >
        {sections.amenities.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {sections.amenities.map((amenity) => (
              <div
                key={amenity}
                className="flex items-center gap-3 p-3.5 rounded-[var(--radius-button)] bg-surface/80 border border-border/60 text-xs sm:text-sm text-text"
              >
                <CheckCircle2 className="w-4 h-4 text-gold/90 shrink-0" />
                <span>{amenity}</span>
              </div>
            ))}
          </div>
        ) : null}
      </EditorialBlock>
    </div>
  );
}
