import React from 'react';
import { Skeleton } from '../../ui/Skeleton.jsx';

/**
 * Loading placeholder for `/rooms` — geometry matches `RoomListingCard` (horizontal on md+).
 */
export function RoomListingCardSkeleton() {
  return (
    <article
      className="flex flex-col md:flex-row bg-surface border border-border rounded-[var(--radius-card)] overflow-hidden shadow-sm w-full"
      aria-hidden
    >
      <div className="relative w-full md:w-[17.5rem] lg:w-[19rem] shrink-0 aspect-[16/10] md:aspect-auto md:min-h-[13.75rem] bg-slate-900">
        <Skeleton className="absolute inset-0 w-full h-full rounded-none bg-surface-hover/60" />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/40 via-transparent to-transparent md:bg-gradient-to-r md:from-transparent md:to-slate-950/15 pointer-events-none" />
        <Skeleton className="absolute top-3 left-3 h-[1.375rem] w-[5.5rem] max-w-[85%] rounded bg-surface-hover/90" />
        <Skeleton className="absolute top-3 right-3 h-8 w-8 rounded-full bg-surface-hover/90" />
      </div>

      <div className="flex flex-1 flex-col lg:flex-row min-w-0">
        <div className="flex-1 p-4 sm:p-5 min-w-0 flex flex-col">
          <div className="flex flex-wrap items-start gap-2 mb-1 min-h-[1.75rem] sm:min-h-[2rem]">
            <Skeleton className="h-6 sm:h-7 w-[min(100%,14rem)] rounded" />
            <Skeleton className="h-5 w-28 rounded shrink-0 hidden sm:block" />
          </div>

          <div className="flex items-center gap-1 mb-2">
            <Skeleton className="h-3 w-3 rounded-sm shrink-0" />
            <Skeleton className="h-3 w-40 max-w-[70%] rounded" />
          </div>

          <div className="mb-3 min-h-[2.5rem] space-y-2">
            <Skeleton className="h-3 w-full rounded" />
            <Skeleton className="h-3 w-[88%] rounded" />
          </div>

          <ul className="flex flex-wrap gap-x-4 gap-y-2 mt-auto pt-3 border-t border-border/60 list-none m-0 p-0">
            <li>
              <Skeleton className="h-3.5 w-24 rounded" />
            </li>
            <li>
              <Skeleton className="h-3.5 w-20 rounded" />
            </li>
            <li>
              <Skeleton className="h-3.5 w-28 rounded" />
            </li>
            <li className="hidden sm:block">
              <Skeleton className="h-3.5 w-16 rounded" />
            </li>
          </ul>

          <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2">
            <Skeleton className="h-3 w-[4.5rem] rounded" />
            <Skeleton className="h-3 w-[5rem] rounded" />
            <Skeleton className="h-3 w-[4.25rem] rounded" />
          </div>
        </div>

        <div className="shrink-0 p-4 sm:p-5 md:p-5 border-t md:border-t-0 md:border-l border-border bg-surface-hover/30 flex flex-row md:flex-col items-center md:items-stretch justify-between md:justify-between gap-4 md:w-[11.5rem] lg:w-[12.5rem]">
          <div className="min-w-0 flex-1 md:flex-none w-full">
            <div className="flex flex-col items-end gap-1.5">
              <Skeleton className="h-6 w-24 rounded" />
              <Skeleton className="h-3 w-16 rounded hidden sm:block" />
            </div>
            <Skeleton className="h-2.5 w-full mt-2 rounded hidden md:block" />
          </div>
          <div className="flex flex-col gap-2 w-full max-w-[10rem] md:max-w-none shrink-0">
            <Skeleton className="h-9 w-full rounded-[var(--radius-button)]" />
            <Skeleton className="h-9 w-full rounded-[var(--radius-button)]" />
          </div>
        </div>
      </div>
    </article>
  );
}

/** Stacked listing placeholders for RoomsPage filter/pagination loading. */
export function RoomsListingCardSkeletonList({
  count = 8,
  className = 'space-y-4 sm:space-y-5',
}) {
  return (
    <div className={className} aria-busy="true" aria-label="Loading accommodations">
      {Array.from({ length: count }, (_, i) => (
        <RoomListingCardSkeleton key={`room-listing-skeleton-${i}`} />
      ))}
    </div>
  );
}