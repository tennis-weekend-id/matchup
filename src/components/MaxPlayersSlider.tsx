import { Minus, Plus, Users } from 'lucide-react';

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 32;
const TICKS = [2, 8, 16, 24, 32] as const;

export function MaxPlayersSlider({
  value,
  onChange,
  id = 'max-players-slider',
}: {
  value: number;
  onChange: (next: number) => void;
  id?: string;
}) {
  const clamped = Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, Math.trunc(value)));

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
        >
          <Users className="h-3.5 w-3.5" />
          Max Players
        </label>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={clamped <= MIN_PLAYERS}
            onClick={() => onChange(Math.max(MIN_PLAYERS, clamped - 1))}
            aria-label="Decrease max players"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[5.75rem] rounded-lg bg-slate-900 px-2.5 py-1 text-center text-xs font-bold text-white dark:bg-emerald-600">
            {clamped} Players
          </span>
          <button
            type="button"
            disabled={clamped >= MAX_PLAYERS}
            onClick={() => onChange(Math.min(MAX_PLAYERS, clamped + 1))}
            aria-label="Increase max players"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div>
        <input
          id={id}
          type="range"
          min={MIN_PLAYERS}
          max={MAX_PLAYERS}
          step={1}
          value={clamped}
          onChange={(e) => onChange(Number(e.target.value))}
          className="block h-2 w-full cursor-pointer accent-emerald-600"
        />

        {/* Proportionally positioned ticks aligned with the slider thumb center */}
        <div className="relative mt-1 h-6 select-none">
          {TICKS.map((tick) => {
            const fraction = (tick - MIN_PLAYERS) / (MAX_PLAYERS - MIN_PLAYERS);
            // Offset accounts for ~16px native slider thumb (center travels from 8px to 100% - 8px)
            const offsetPx = (8 - 16 * fraction).toFixed(2);
            const isExact = clamped === tick;
            return (
              <button
                key={tick}
                type="button"
                onClick={() => onChange(tick)}
                style={{ left: `calc(${fraction * 100}% + ${offsetPx}px)` }}
                className={`absolute top-0 flex -translate-x-1/2 flex-col items-center text-[11px] transition ${
                  isExact
                    ? 'font-extrabold text-emerald-700 dark:text-emerald-400'
                    : 'font-medium text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300'
                }`}
              >
                <span
                  className={`mb-0.5 h-1.5 w-px ${
                    isExact ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                />
                <span>{tick}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
