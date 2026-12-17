import React from 'react';
import { LoadingSpinner } from './LoadingSpinner.jsx';

/** Centred luxury spinner — fades in/out via parent opacity transitions. */
export function CatalogListLoadingPanel({ message, className = '' }) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-4 min-h-[min(50vh,28rem)] py-14 px-4 rounded-[var(--radius-card)] border border-border/50 bg-surface/50 shadow-sm ${className}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <LoadingSpinner />
      {message ? (
        <p className="text-sm text-muted font-medium tracking-wide text-center text-pretty max-w-xs motion-safe:animate-pulse">
          {message}
        </p>
      ) : null}
    </div>
  );
}

/** Dual-ring overlay — stay mounted; parent toggles opacity for smooth crossfade. */
export function CatalogListLoadingOverlay({ active, message, className = '' }) {
  return (
    <div
      className={`absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] bg-bg/75 backdrop-blur-[4px] transition-opacity duration-500 ease-in-out ${
        active ? 'opacity-100' : 'opacity-0 pointer-events-none'
      } ${className}`}
      role="status"
      aria-live="polite"
      aria-busy={active ? 'true' : 'false'}
      aria-hidden={!active}
    >
      <LoadingSpinner />
      {message ? (
        <p className="text-xs sm:text-sm text-muted font-medium tracking-wide text-center px-4">
          {message}
        </p>
      ) : null}
    </div>
  );
}