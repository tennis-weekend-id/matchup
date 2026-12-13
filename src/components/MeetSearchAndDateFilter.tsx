import { useMemo, useState } from 'react';
import {
  Calendar,
  CalendarRange,
  Search,
  SlidersHorizontal,
  UserCheck,
  X,
} from 'lucide-react';
import {
  formatDateRangeSummary,
  getPresetDateRange,
  type DateRangePreset,
} from '../lib/meetFilters';
import { SPORTS, SPORT_META } from '../lib/sports';
import type { Sport } from '../types';

const QUICK_PRESETS: Array<{
  id: Exclude<DateRangePreset, 'custom'>;
  label: string;
}> = [
  { id: 'all', label: 'All Dates' },
  { id: 'today', label: 'Today' },
  { id: 'this_week', label: 'This Week' },
  { id: 'this_month', label: 'This Month' },
];

export function MeetSearchAndDateFilter({
  search,
  onSearchChange,
  searchPlaceholder = 'Search meets or venues...',
  dateFrom,
  dateTo,
  onDateRangeChange,
  sportFilter,
  onSportChange,
  joinedOnly,
  joinedCount,
  onJoinedOnlyChange,
  idPrefix = 'meet-filter',
}: {
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  dateFrom: string;
  dateTo: string;
  onDateRangeChange: (next: { from: string; to: string }) => void;
  sportFilter?: Sport | 'all';
  onSportChange?: (next: Sport | 'all') => void;
  joinedOnly?: boolean;
  joinedCount?: number;
  onJoinedOnlyChange?: (next: boolean) => void;
  idPrefix?: string;
}) {
  const [expanded, setExpanded] = useState(false);

  const hasDateFilter = Boolean(dateFrom || dateTo);
  const hasSportFilter = Boolean(onSportChange && sportFilter && sportFilter !== 'all');
  const hasJoinedFilter = Boolean(onJoinedOnlyChange && joinedOnly);
  const activeFilterCount =
    (hasDateFilter ? 1 : 0) + (hasSportFilter ? 1 : 0) + (hasJoinedFilter ? 1 : 0);

  const activePreset = useMemo<DateRangePreset>(() => {
    if (!dateFrom && !dateTo) return 'all';
    for (const preset of ['today', 'this_week', 'this_month'] as const) {
      const range = getPresetDateRange(preset);
      if (range.from === dateFrom && range.to === dateTo) {
        return preset;
      }
    }
    return 'custom';
  }, [dateFrom, dateTo]);

  function handlePresetClick(presetId: Exclude<DateRangePreset, 'custom'>) {
    if (presetId === 'all') {
      onDateRangeChange({ from: '', to: '' });
      return;
    }
    onDateRangeChange(getPresetDateRange(presetId));
  }

  function handleClearAllFilters() {
    onDateRangeChange({ from: '', to: '' });
    onSportChange?.('all');
    onJoinedOnlyChange?.(false);
  }

  return (
    <div className="space-y-2">
      {/* Search Bar + Unified Filters Toggle */}
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            className="h-10 w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-900 shadow-2xs focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-emerald-900/60"
          />
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          aria-label="Toggle filters"
          className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-2xl border px-3 text-xs font-bold shadow-2xs transition ${
            expanded || activeFilterCount > 0
              ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-300'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
          <span>Filters</span>
          {activeFilterCount > 0 && (
            <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-extrabold text-white dark:bg-emerald-500">
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      {/* Collapsed Active Filter Chips */}
      {!expanded && activeFilterCount > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {hasJoinedFilter && (
            <button
              type="button"
              onClick={() => onJoinedOnlyChange?.(false)}
              className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              <UserCheck className="h-3 w-3" />
              <span>Joined by Me</span>
              <X className="h-3 w-3" />
            </button>
          )}
          {hasSportFilter && sportFilter && sportFilter !== 'all' && (
            <button
              type="button"
              onClick={() => onSportChange?.('all')}
              className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              <span>{SPORT_META[sportFilter].label}</span>
              <X className="h-3 w-3" />
            </button>
          )}
          {hasDateFilter && (
            <button
              type="button"
              onClick={() => onDateRangeChange({ from: '', to: '' })}
              className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              <Calendar className="h-3 w-3" />
              <span>{formatDateRangeSummary(dateFrom, dateTo)}</span>
              <X className="h-3 w-3" />
            </button>
          )}
          {activeFilterCount > 1 && (
            <button
              type="button"
              onClick={handleClearAllFilters}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Clear all
            </button>
          )}
        </div>
      )}

      {/* Expanded Filters Drawer */}
      {expanded && (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Filters
            </span>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={handleClearAllFilters}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300"
              >
                <X className="h-3 w-3" />
                Clear all
              </button>
            )}
          </div>

          {onJoinedOnlyChange && (
            <div>
              <button
                type="button"
                aria-pressed={Boolean(joinedOnly)}
                onClick={() => onJoinedOnlyChange(!joinedOnly)}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition ${
                  joinedOnly
                    ? 'border-emerald-600 bg-emerald-600 text-white shadow-2xs dark:border-emerald-500'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>
                  Joined by Me
                  {joinedCount !== undefined ? ` (${joinedCount})` : ''}
                </span>
              </button>
            </div>
          )}

          {onSportChange && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Sport
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => onSportChange('all')}
                  className={`min-h-[32px] rounded-full border px-3 text-xs font-bold transition ${
                    (sportFilter ?? 'all') === 'all'
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  All Sports
                </button>
                {SPORTS.map((s) => {
                  const meta = SPORT_META[s];
                  const active = sportFilter === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => onSportChange(s)}
                      className={`min-h-[32px] rounded-full border px-3 text-xs font-bold transition ${
                        active
                          ? meta.activePillClass
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <CalendarRange className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Date Range
            </div>

            {/* Quick Date Presets */}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PRESETS.map((preset) => {
                const isSelected = activePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handlePresetClick(preset.id)}
                    className={`min-h-[32px] rounded-full border px-3 text-xs font-bold transition ${
                      isSelected
                        ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600 dark:text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Custom From / To Date Inputs */}
            <div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-1">
                <label
                  htmlFor={`${idPrefix}-date-from`}
                  className="flex items-center gap-1 text-[11px] font-semibold leading-4 text-slate-600 dark:text-slate-400"
                >
                  <Calendar className="h-3 w-3 shrink-0 text-slate-400 dark:text-slate-500" />
                  From
                </label>
                <input
                  id={`${idPrefix}-date-from`}
                  type="date"
                  value={dateFrom}
                  max={dateTo || undefined}
                  onChange={(e) =>
                    onDateRangeChange({ from: e.target.value, to: dateTo })
                  }
                  className="block h-10 w-full min-w-0 max-w-full appearance-none rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-emerald-900/60"
                />
              </div>

              <div className="flex min-w-0 flex-col gap-1">
                <label
                  htmlFor={`${idPrefix}-date-to`}
                  className="flex items-center gap-1 text-[11px] font-semibold leading-4 text-slate-600 dark:text-slate-400"
                >
                  <Calendar className="h-3 w-3 shrink-0 text-slate-400 dark:text-slate-500" />
                  To
                </label>
                <input
                  id={`${idPrefix}-date-to`}
                  type="date"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(e) =>
                    onDateRangeChange({ from: dateFrom, to: e.target.value })
                  }
                  className="block h-10 w-full min-w-0 max-w-full appearance-none rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-emerald-900/60"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
