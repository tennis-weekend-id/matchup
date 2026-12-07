import { useMemo, useState } from 'react';
import { Calendar, CalendarRange, Search, X } from 'lucide-react';
import {
  formatDateRangeSummary,
  getPresetDateRange,
  type DateRangePreset,
} from '../lib/meetFilters';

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
  idPrefix = 'meet-filter',
}: {
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  dateFrom: string;
  dateTo: string;
  onDateRangeChange: (next: { from: string; to: string }) => void;
  idPrefix?: string;
}) {
  const [expanded, setExpanded] = useState(false);

  const hasDateFilter = Boolean(dateFrom || dateTo);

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

  return (
    <div className="space-y-2">
      {/* Search Bar + Date Filter Toggle */}
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            className="h-11 w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-900 shadow-2xs focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-emerald-900/60"
          />
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          aria-label="Filter by date range"
          className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-2xl border px-3 text-xs font-bold shadow-2xs transition ${
            expanded || hasDateFilter
              ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-300'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <CalendarRange className="h-4 w-4 shrink-0" />
          <span>Dates</span>
          {hasDateFilter && (
            <span className="h-2 w-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
          )}
        </button>
      </div>

      {/* Collapsed Active Date Filter Chip */}
      {!expanded && hasDateFilter && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
          >
            <Calendar className="h-3 w-3" />
            <span>{formatDateRangeSummary(dateFrom, dateTo)}</span>
          </button>
          <button
            type="button"
            onClick={() => onDateRangeChange({ from: '', to: '' })}
            aria-label="Clear date range filter"
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <X className="h-3 w-3" />
            Clear
          </button>
        </div>
      )}

      {/* Expanded Date Range Filter Panel */}
      {expanded && (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <CalendarRange className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Date Range Filter
            </div>
            {hasDateFilter && (
              <button
                type="button"
                onClick={() => onDateRangeChange({ from: '', to: '' })}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300"
              >
                <X className="h-3 w-3" />
                Clear dates
              </button>
            )}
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
      )}
    </div>
  );
}
