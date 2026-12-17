import React from 'react';

import { Loader2 } from 'lucide-react';

export function Spinner({
  className = '',
  label = 'Loading',
  iconOnly = false,
  iconClassName = 'w-5 h-5 text-gold',
}) {
  const icon = (
    <Loader2 className={`shrink-0 animate-spin ${iconClassName}`} aria-hidden />
  );

  if (iconOnly) {
    return (
      <span className={`inline-flex items-center justify-center ${className}`} role="status">
        {icon}
        <span className="sr-only">{label}</span>
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-2 text-muted ${className}`} role="status">
      {icon}
      <span className="sr-only">{label}</span>
    </span>
  );
}
