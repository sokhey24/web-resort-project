import React from 'react';
import { ChevronDown, MapPin } from 'lucide-react';

function resolveKitchenStatus(branch, t) {
  if (!branch || branch.id === 'all') {
    return {
      tone: 'open',
      label: t('dining.kitchenOpenAll', 'Kitchen menus available across locations'),
    };
  }
  if (branch.hasDining === false || (branch.diningCount ?? 0) === 0) {
    return {
      tone: 'limited',
      label: t('dining.kitchenLimited', 'Limited Dining / Continental Only'),
    };
  }
  return {
    tone: 'open',
    label: t('dining.kitchenOpen', 'Kitchen Open for In-Room & Dine-in'),
  };
}

export function DiningLocationBar({
  activeBranchId,
  selectedBranch,
  diningBranches,
  allBranches,
  onBranchChange,
  t,
}) {
  const kitchen = resolveKitchenStatus(
    activeBranchId === 'all' ? null : selectedBranch,
    t
  );

  const displayName =
    activeBranchId === 'all'
      ? t('dining.allResortLocations', 'All Resort Locations')
      : selectedBranch?.name || t('dining.allResortLocations', 'All Resort Locations');

  return (
    <section className="sticky top-[4.25rem] z-30 -mt-8 sm:-mt-10 mb-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5 rounded-2xl bg-slate-900/75 border border-amber-500/25 backdrop-blur-md shadow-lg">
          <div className="flex items-start gap-3 min-w-0">
            <MapPin className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" aria-hidden />
            <div className="min-w-0">
              <span className="text-[10px] uppercase tracking-[0.2em] text-slate-400 font-medium block">
                {t('dining.switchResortLocation', 'Switch Resort Location')}
              </span>
              <div className="text-base sm:text-lg font-serif font-semibold text-white truncate">
                {displayName}
              </div>
              <div
                className={`mt-1 text-xs font-medium ${
                  kitchen.tone === 'open' ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {kitchen.tone === 'open' ? '🟢 ' : '🟡 '}
                {kitchen.label}
              </div>
            </div>
          </div>

          <label className="relative flex items-center gap-2 min-w-[13rem]">
            <span className="sr-only">{t('dining.selectDiningLocation', 'Select Dining Location')}</span>
            <select
              value={activeBranchId}
              onChange={(e) => onBranchChange(e.target.value)}
              className="w-full appearance-none pl-4 pr-10 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-sm focus:outline-none focus:border-amber-500 cursor-pointer"
            >
              <option value="all">
                {t('dining.allBranchesFullMenu', 'All branches — show full menu')}
              </option>
              {diningBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
              {diningBranches.length > 0 &&
                (allBranches || [])
                  .filter((b) => b.hasDining === false)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({t('dining.limitedDining', 'Limited Dining')})
                    </option>
                  ))}
            </select>
            <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 pointer-events-none" aria-hidden />
          </label>
        </div>
      </div>
    </section>
  );
}
