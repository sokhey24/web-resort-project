import React from 'react';
import { Skeleton } from '../../components/ui/Skeleton.jsx';

export function AboutPageSkeleton() {
  return (
    <div className="w-full pb-page-safe">
      <Skeleton className="w-full min-h-[460px] rounded-none" />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 mt-16 space-y-16">
        <section className="space-y-6">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-10 w-full max-w-xl" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </section>
        <section className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-8 border-t border-border">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="bg-surface border border-border p-6 rounded-[var(--radius-card)] space-y-3"
            >
              <Skeleton className="h-10 w-10 rounded-lg" />
              <Skeleton className="h-6 w-3/4" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-5/6" />
            </div>
          ))}
        </section>
        <section className="p-8 sm:p-12 rounded-[var(--radius-modal)] border border-border space-y-4">
          <Skeleton className="h-3 w-32 mx-auto" />
          <Skeleton className="h-8 w-full max-w-md mx-auto" />
          <Skeleton className="h-3 w-48 mx-auto" />
          <Skeleton className="h-10 w-52 mx-auto rounded-[var(--radius-button)]" />
        </section>
      </div>
    </div>
  );
}
