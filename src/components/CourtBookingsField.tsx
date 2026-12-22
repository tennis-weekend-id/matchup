import { Plus, Trash2 } from 'lucide-react';
import {
  SPORT_META,
  WHOLE_HOURS,
  formatHour,
  formatTimeRange,
} from '../lib/sports';
import type { CourtBooking, Sport } from '../types';

const COURT_DURATION_OPTIONS = Array.from({ length: 12 }, (_, i) => i + 1);

function buildDefaultCourtLabel(
  unit: string,
  existing: readonly CourtBooking[]
): string {
  const used = new Set(
    existing.map((b) => b.courtLabel.trim().toLowerCase()).filter(Boolean)
  );
  let num = existing.length + 1;
  while (used.has(`${unit} ${num}`.toLowerCase())) {
    num += 1;
  }
  return `${unit} ${num}`;
}

export function CourtBookingsField({
  sport,
  meetStartHour,
  meetDurationHours,
  bookings,
  onChange,
  disabled = false,
  idPrefix = 'court-bookings',
}: {
  sport: Sport;
  meetStartHour: number;
  meetDurationHours: 1 | 2 | 3 | 4;
  bookings: CourtBooking[];
  onChange: (next: CourtBooking[]) => void;
  disabled?: boolean;
  idPrefix?: string;
}) {
  const unit = SPORT_META[sport].venueUnit;

  function handleAddBooking() {
    const next: CourtBooking = {
      id: `cb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      courtLabel: buildDefaultCourtLabel(unit, bookings),
      startHour: meetStartHour,
      durationHours: meetDurationHours,
    };
    onChange([...bookings, next]);
  }

  function handleUpdateBooking(
    id: string,
    patch: Partial<Omit<CourtBooking, 'id'>>
  ) {
    onChange(
      bookings.map((b) => (b.id === id ? { ...b, ...patch } : b))
    );
  }

  function handleRemoveBooking(id: string) {
    onChange(bookings.filter((b) => b.id !== id));
  }

  return (
    <div className="space-y-2.5 border-t border-slate-100 pt-3 dark:border-slate-800">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Booked {SPORT_META[sport].venueUnitPlural} (Optional)
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {sport === 'mahjong'
              ? 'Each table gets its own 4-player seat setup & round tracker (4 players / table)'
              : `Tell participants which ${unit.toLowerCase()}(s) & hours you booked`}
          </p>
        </div>
        <button
          type="button"
          disabled={disabled || bookings.length >= 16}
          onClick={handleAddBooking}
          className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950"
        >
          <Plus className="h-3.5 w-3.5" />
          Add {unit}
        </button>
      </div>

      {bookings.length > 0 && (
        <div className="space-y-2">
          {bookings.map((booking, idx) => (
            <div
              key={booking.id}
              className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 dark:border-slate-700/80 dark:bg-slate-800/50"
            >
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor={`${idPrefix}-label-${idx}`}
                    className="sr-only"
                  >
                    {unit} name or number
                  </label>
                  <input
                    id={`${idPrefix}-label-${idx}`}
                    type="text"
                    required
                    maxLength={40}
                    disabled={disabled}
                    value={booking.courtLabel}
                    onChange={(e) =>
                      handleUpdateBooking(booking.id, {
                        courtLabel: e.target.value,
                      })
                    }
                    placeholder={`e.g. ${unit} 2`}
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-emerald-900/60"
                  />
                </div>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => handleRemoveBooking(booking.id)}
                  aria-label={`Remove ${booking.courtLabel || unit}`}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 dark:text-slate-500 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <label
                    htmlFor={`${idPrefix}-from-${idx}`}
                    className="text-[10px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    From
                  </label>
                  <select
                    id={`${idPrefix}-from-${idx}`}
                    disabled={disabled}
                    value={booking.startHour}
                    onChange={(e) =>
                      handleUpdateBooking(booking.id, {
                        startHour: Number(e.target.value),
                      })
                    }
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {WHOLE_HOURS.map((h) => (
                      <option key={h.value} value={h.value}>
                        {h.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex min-w-0 flex-col gap-0.5">
                  <label
                    htmlFor={`${idPrefix}-to-${idx}`}
                    className="text-[10px] font-semibold text-slate-500 dark:text-slate-400"
                  >
                    To
                  </label>
                  <select
                    id={`${idPrefix}-to-${idx}`}
                    disabled={disabled}
                    value={booking.durationHours}
                    onChange={(e) =>
                      handleUpdateBooking(booking.id, {
                        durationHours: Number(e.target.value),
                      })
                    }
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {COURT_DURATION_OPTIONS.map((dur) => {
                      const endHour = (booking.startHour + dur) % 24;
                      return (
                        <option key={dur} value={dur}>
                          {formatHour(endHour)} ({dur}h)
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>
            </div>
          ))}

          <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
            Meet schedule follows booked {unit.toLowerCase()} hours:{' '}
            {formatTimeRange(meetStartHour, meetDurationHours)}
            {sport === 'mahjong'
              ? ` · ${bookings.length} ${
                  bookings.length === 1 ? 'table' : 'tables'
                } (${bookings.length * 4} seats)`
              : ''}
          </p>
        </div>
      )}
    </div>
  );
}
