import React, { useEffect, useState } from 'react';
import { MapPin, RotateCcw, Sparkles, X } from 'lucide-react';
import { useApp } from '../../../context/AppContext.jsx';
import { formatCurrency } from '../../../util/currency.js';
import {
  isRoomBranchPillActive,
  pillDisplayLabel,
  resolveRoomBranchPills,
} from '../../../constants/roomsListing.js';

export function RoomsListingSidebar({
  className = '',
  criteria,
  branchOptions = [],
  activeRegionLabel = '',
  branchPills,
  onBranchPillSelect,
  roomTypeOptions = [],
  selectedTypeId = '',
  onRoomTypeSelect,
  maxPrice,
  maxPriceSlider,
  onMaxPriceChange,
  minGuestCapacity,
  onMinGuestCapacityChange,
  guestCapacityOptions = [],
  selectedBedType,
  onBedTypeChange,
  bedTypeOptions = [],
  onlyAvailableForStay,
  onOnlyAvailableChange,
  showAvailabilityFilter,
  hasActiveFilters,
  onClearFilters,
  onCloseMobile,
  mobile = false,
}) {
  const { t, currency } = useApp();
  const pills = branchPills ?? resolveRoomBranchPills(branchOptions);

  const [inputDraft, setInputDraft] = useState(String(maxPrice || ''));

  useEffect(() => {
    setInputDraft(String(maxPrice || ''));
  }, [maxPrice]);

  const handleCommitInput = () => {
    const parsed = parseFloat(inputDraft);
    if (!Number.isNaN(parsed) && parsed > 0) {
      onMaxPriceChange(parsed);
    } else {
      setInputDraft(String(maxPrice || ''));
    }
  };

  const panel = (
    <div className={`space-y-6 ${className}`}>
      {mobile ? (
        <div className="flex items-center justify-between pb-2 border-b border-border">
          <h2 className="text-sm font-semibold text-text">{t('resorts.filterTitle', 'Filters')}</h2>
          <button
            type="button"
            onClick={onCloseMobile}
            className="p-2 rounded-lg hover:bg-surface-hover text-muted cursor-pointer"
            aria-label={t('common.close', 'Close')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      ) : (
        <h2 className="text-sm font-semibold text-text flex items-center gap-2">
          {t('resorts.filterTitle', 'Filters')}
        </h2>
      )}

      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-2.5 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-gold" aria-hidden />
          {t('rooms.branchSelectorTitle', 'Select Sanctuary')}
        </p>
        <div className="flex flex-col gap-1.5" role="tablist">
          {pills.map((pill) => {
            const isSelected = isRoomBranchPillActive(pill, criteria);
            return (
              <button
                key={pill.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => onBranchPillSelect(pill)}
                className={`w-full text-left px-3 py-2 rounded-[var(--radius-button)] text-xs font-medium border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-gold/15 border-gold text-gold'
                    : 'bg-surface-hover/40 border-border text-text-secondary hover:border-gold/35 hover:text-text'
                }`}
              >
                {pillDisplayLabel(pill, t)}
              </button>
            );
          })}
        </div>
        {activeRegionLabel ? (
          <p className="mt-2 text-[11px] text-muted flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-gold shrink-0" aria-hidden />
            <span>
              {t('branches.filteredByDestination', 'Filtered by location')}:{' '}
              <span className="text-text font-medium">{activeRegionLabel}</span>
            </span>
          </p>
        ) : null}
      </div>

      {roomTypeOptions.length > 0 ? (
        <div className="pt-4 border-t border-border/70">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-2.5">
            {t('rooms.roomTypeLabel', 'Room Type')}
          </p>
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => onRoomTypeSelect('')}
              className={`w-full text-left px-3 py-2 text-xs font-medium rounded-[var(--radius-button)] border transition-colors cursor-pointer ${
                !selectedTypeId
                  ? 'bg-gold text-slate-950 font-semibold border-gold'
                  : 'bg-surface-hover/40 border-border text-text-secondary hover:text-text hover:border-gold/35'
              }`}
            >
              {t('rooms.categoryAll', 'All Rooms')}
            </button>
            {roomTypeOptions.map((rt) => {
              const id = String(rt.id);
              const isActive = selectedTypeId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onRoomTypeSelect(id)}
                  className={`w-full text-left px-3 py-2 text-xs font-medium rounded-[var(--radius-button)] border transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-gold text-slate-950 font-semibold border-gold'
                      : 'bg-surface-hover/40 border-border text-text-secondary hover:text-text hover:border-gold/35'
                  }`}
                >
                  {rt.name}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="pt-4 border-t border-border/70 space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            {t('resorts.budget', 'Nightly Budget')}
          </label>
          <span className="text-xs font-serif font-bold text-gold tabular-nums">
            {formatCurrency(maxPrice, currency)}
          </span>
        </div>

        <input
          type="range"
          min={50}
          max={maxPriceSlider}
          step={25}
          value={Math.min(maxPrice, maxPriceSlider)}
          onChange={(e) => onMaxPriceChange(Number(e.target.value))}
          className="w-full h-1.5 bg-border rounded-lg appearance-none cursor-pointer accent-gold"
          aria-label={t('resorts.budget', 'Nightly Budget')}
        />

        <div className="flex items-center gap-2 pt-1">
          <div className="relative flex-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted font-medium">
              {currency === 'KHR' ? '៛' : '$'}
            </span>
            <input
              type="number"
              inputMode="numeric"
              min={50}
              max={10000}
              step={1}
              value={inputDraft}
              placeholder={t('rooms.budgetPlaceholder', 'e.g. 250')}
              onChange={(e) => setInputDraft(e.target.value)}
              onBlur={handleCommitInput}
              onKeyDown={(e) => e.key === 'Enter' && handleCommitInput()}
              className="w-full pl-7 pr-3 py-1.5 text-xs rounded-[var(--radius-button)] bg-surface border border-border text-text focus:outline-none focus:border-gold transition-colors"
              aria-label={t('rooms.budgetCustom', 'Exact amount')}
            />
          </div>
          <button
            type="button"
            onClick={handleCommitInput}
            className="px-3 py-1.5 text-xs font-medium rounded-[var(--radius-button)] bg-gold/10 hover:bg-gold/20 text-gold border border-gold/30 transition-colors cursor-pointer"
          >
            {t('rooms.budgetFind', 'FIND')}
          </button>
        </div>

        <p className="text-[10px] text-muted leading-relaxed">
          {t('rooms.budgetHint', 'Adjust nightly budget — final rates confirmed at booking.')}
        </p>
      </div>

      {guestCapacityOptions.length > 1 ? (
        <div className="pt-4 border-t border-border/70">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-muted block mb-2">
            {t('rooms.guestCapacity', 'Guest capacity')}
          </label>
          <select
            value={minGuestCapacity}
            onChange={(e) => onMinGuestCapacityChange(Number(e.target.value))}
            className="w-full bg-surface border border-border text-text text-xs rounded-[var(--radius-button)] px-3 py-2 focus:outline-none focus:border-gold cursor-pointer"
          >
            {guestCapacityOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {bedTypeOptions.length > 0 ? (
        <div className="pt-4 border-t border-border/70">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-muted block mb-2">
            {t('rooms.bedType', 'Bed type')}
          </label>
          <select
            value={selectedBedType}
            onChange={(e) => onBedTypeChange(e.target.value)}
            className="w-full bg-surface border border-border text-text text-xs rounded-[var(--radius-button)] px-3 py-2 focus:outline-none focus:border-gold cursor-pointer"
          >
            <option value="">{t('rooms.anyBedType', 'Any bed type')}</option>
            {bedTypeOptions.map((bed) => (
              <option key={bed} value={bed}>
                {bed}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {showAvailabilityFilter ? (
        <div className="pt-4 border-t border-border/70">
          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyAvailableForStay}
              onChange={(e) => onOnlyAvailableChange(e.target.checked)}
              className="mt-0.5 accent-gold cursor-pointer"
            />
            <span className="text-xs text-text-secondary leading-snug">
              {t('rooms.filterAvailableOnly', 'Show only rooms available for my dates')}
            </span>
          </label>
        </div>
      ) : null}

      {hasActiveFilters ? (
        <button
          type="button"
          onClick={onClearFilters}
          className="w-full flex items-center justify-center gap-1.5 text-xs text-gold hover:underline cursor-pointer pt-2"
        >
          <RotateCcw className="w-3 h-3" aria-hidden />
          {t('common.reset', 'Reset')}
        </button>
      ) : null}
    </div>
  );

  if (mobile) {
    return (
      <div className="fixed inset-0 z-50 lg:hidden">
        <button
          type="button"
          className="absolute inset-0 bg-black/50 cursor-pointer"
          aria-label={t('common.close', 'Close')}
          onClick={onCloseMobile}
        />
        <div className="absolute inset-y-0 left-0 w-[min(100%,20rem)] bg-surface border-r border-border shadow-xl overflow-y-auto p-5">
          {panel}
        </div>
      </div>
    );
  }

  return (
    <aside className="hidden lg:block sticky top-24 self-start rounded-[var(--radius-card)] border border-border bg-surface/90 backdrop-blur-sm p-5 shadow-sm">
      {panel}
    </aside>
  );
}
