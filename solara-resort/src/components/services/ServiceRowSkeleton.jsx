import React from 'react';
import { Skeleton } from '../ui/Skeleton.jsx';

export function ServiceRowSkeleton() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 py-10 border-b border-border last:border-b-0">
      <Skeleton className="aspect-[4/3] w-full rounded-[var(--radius-card)]" />
      <div className="flex flex-col justify-center space-y-4">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-9 w-4/5" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-2/3" />
        <div className="flex gap-3 pt-4">
          <Skeleton className="h-10 w-36 rounded-[var(--radius-button)]" />
          <Skeleton className="h-10 w-40 rounded-[var(--radius-button)]" />
        </div>
      </div>
    </div>
  );
}
