import React from 'react';
import { useReducedMotion } from 'motion/react';
import { useGeneralBranding } from '../../hooks/useGeneralBranding.js';

function SpinnerLogo() {
  const { logoUrl } = useGeneralBranding();
  if (!logoUrl) return null;
  return (
    <img
      src={logoUrl}
      alt=""
      className="h-7 w-7 rounded-full object-cover"
    />
  );
}

function ReducedMotionLoaderMark() {
  return (
    <div
      className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-gold/35"
      aria-hidden
    >
      <SpinnerLogo />
    </div>
  );
}

function DualRingSpinner() {
  return (
    <div className="relative flex h-14 w-14 items-center justify-center" aria-hidden>
      <svg
        className="absolute h-14 w-14 motion-safe:animate-spin text-amber-500/30"
        style={{ animationDuration: '1.4s' }}
        viewBox="0 0 56 56"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle
          cx="28"
          cy="28"
          r="24"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="36 114"
        />
      </svg>
      <svg
        className="relative h-10 w-10 motion-safe:animate-spin text-gold"
        style={{ animationDuration: '1s' }}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle
          cx="20"
          cy="20"
          r="16"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="28 72"
        />
      </svg>
      <span className="relative z-[1]">
        <SpinnerLogo />
      </span>
    </div>
  );
}

/** Shared Solara dual-ring loader (theme tokens + reduced motion). */
export function LoadingSpinner() {
  const reducedMotion = useReducedMotion();
  return reducedMotion ? <ReducedMotionLoaderMark /> : <DualRingSpinner />;
}

export default LoadingSpinner;