import { useState } from 'react';
import { ChevronDown, ChevronUp, Flame } from 'lucide-react';
import {
  getScoreUnitLabel,
  getUncappedMaxCap,
  type HotWeekStatus,
} from '../../lib/mahjong';
import { SPORT_META } from '../../lib/sports';
import type {
  MahjongConfig,
  MahjongDrawRule,
  MahjongHkPayoutMode,
  MahjongHkScaleMode,
} from '../../types';

const SG_CAP_OPTIONS = [3, 4, 5, 6, 8, 10, 13] as const;
const HK_CAP_OPTIONS = [5, 6, 8, 10, 13] as const;
const MCR_CAP_OPTIONS = [0, 88, 128] as const;
const STARTING_SCORE_OPTIONS = [0, 100, 500, 1000] as const;
const POINT_MULTIPLIERS = [1, 2, 5, 10] as const;

export function MahjongConfigFields({
  config,
  onChange,
  disabled = false,
  hotWeek,
}: {
  config: MahjongConfig;
  onChange: (next: MahjongConfig) => void;
  disabled?: boolean;
  hotWeek?: HotWeekStatus;
}) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const meta = SPORT_META.mahjong;
  const isHk = config.variant === 'hongkong';
  const isMcr = config.variant === 'mcr';
  const unit = getScoreUnitLabel(config.variant);
  const isChickenMode = config.minScore === 0;
  const capOptions = isMcr
    ? MCR_CAP_OPTIONS
    : isHk
    ? HK_CAP_OPTIONS
    : SG_CAP_OPTIONS;
  const minPointOptions = isMcr
    ? ([4, 6, 8] as const)
    : ([1, 2, 3] as const);

  function update(patch: Partial<MahjongConfig>) {
    onChange({ ...config, ...patch });
  }

  function updateInstant(
    key: keyof MahjongConfig['instantPayouts'],
    val: number
  ) {
    const safe = Math.max(1, Math.min(100, Math.trunc(val) || 1));
    onChange({
      ...config,
      instantPayouts: {
        ...config.instantPayouts,
        [key]: safe,
      },
    });
  }

  return (
    <div className={`space-y-3 rounded-xl p-3 ${meta.softSurfaceClass}`}>
      {/* Winning Rule: Points (Min Tai/Fan) vs Chicken Hand (0 Min) */}
      <div>
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          Winning Hand Rule
        </label>
        <div className="mt-1.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() =>
              update({
                minScore: isChickenMode
                  ? isMcr
                    ? 8
                    : isHk
                    ? 3
                    : 2
                  : config.minScore,
              })
            }
            className={`min-h-[42px] rounded-xl border px-2.5 py-1.5 text-left transition disabled:opacity-50 ${
              !isChickenMode
                ? meta.activeOptionClass
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <div className="text-xs font-bold">
              {isMcr ? 'Official MCR (8 Pts Min)' : `Points (${unit} Min)`}
            </div>
            <div
              className={`text-[10px] ${
                !isChickenMode
                  ? 'text-emerald-100'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {isMcr
                ? 'Min 8 Pts excl. flowers (无番和 = 8 Pts)'
                : `Require min ${isHk ? 'Fan (起糊)' : 'Tai (起台)'}`}
            </div>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => update({ minScore: 0 })}
            className={`min-h-[42px] rounded-xl border px-2.5 py-1.5 text-left transition disabled:opacity-50 ${
              isChickenMode
                ? meta.activeOptionClass
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <div className="text-xs font-bold">
              {isMcr ? 'Casual (0 Min)' : 'Chicken Hand (鸡糊)'}
            </div>
            <div
              className={`text-[10px] ${
                isChickenMode
                  ? 'text-emerald-100'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              0 {unit} allowed (any valid hand)
            </div>
          </button>
        </div>

        {!isChickenMode && (
          <div className="mt-2">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              Minimum {unit} Required
            </label>
            <div className="mt-1 grid grid-cols-3 gap-1.5">
              {minPointOptions.map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={disabled}
                  onClick={() => update({ minScore: m })}
                  className={`min-h-[36px] rounded-lg border text-xs font-bold transition disabled:opacity-50 ${
                    config.minScore === m
                      ? meta.activeOptionClass
                      : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {m} {unit}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Hong Kong Payout Mode & Scaling */}
      {isHk && (
        <div className="space-y-2.5 border-t border-emerald-200/70 pt-2.5 dark:border-emerald-800/60">
          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Hong Kong Payout Style
            </label>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {(
                [
                  {
                    id: 'full_shooter',
                    label: 'Full-Shooter (全銃)',
                    desc: 'Discarder pays 2×, others 0 · Zimo 1× each',
                  },
                  {
                    id: 'half_shooter',
                    label: 'Half-Shooter (半銃)',
                    desc: 'Discarder 2×, others 1× · Zimo 2× each',
                  },
                ] as { id: MahjongHkPayoutMode; label: string; desc: string }[]
              ).map((opt) => {
                const active = (config.hkPayoutMode ?? 'full_shooter') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => update({ hkPayoutMode: opt.id })}
                    className={`min-h-[42px] rounded-xl border px-2.5 py-1.5 text-left transition disabled:opacity-50 ${
                      active
                        ? meta.activeOptionClass
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-bold">{opt.label}</div>
                    <div
                      className={`text-[10px] ${
                        active
                          ? 'text-emerald-100'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Fan Point Scaling
            </label>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {(
                [
                  {
                    id: 'half_spicy',
                    label: 'Half-Spicy (半辣上)',
                    desc: 'Classic HK: 8, 16, 24, 32, 48, 64...',
                  },
                  {
                    id: 'full_spicy',
                    label: 'Full-Spicy (全辣上)',
                    desc: 'Pure 2^Fan: 8, 16, 32, 64, 128...',
                  },
                ] as { id: MahjongHkScaleMode; label: string; desc: string }[]
              ).map((opt) => {
                const active = (config.hkScaleMode ?? 'half_spicy') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => update({ hkScaleMode: opt.id })}
                    className={`min-h-[40px] rounded-xl border px-2.5 py-1.5 text-left transition disabled:opacity-50 ${
                      active
                        ? meta.activeOptionClass
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-bold">{opt.label}</div>
                    <div
                      className={`text-[10px] ${
                        active
                          ? 'text-emerald-100'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Hot Week Callout */}
      {hotWeek?.isHotWeek && !isMcr && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-300/80 bg-gradient-to-r from-amber-50 via-orange-50 to-rose-50 px-3 py-2 text-xs dark:border-amber-700/70 dark:from-amber-950/50 dark:via-orange-950/40 dark:to-rose-950/40">
          <Flame className="mt-0.5 h-4 w-4 shrink-0 text-orange-500 dark:text-amber-400" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 font-extrabold text-amber-950 dark:text-amber-200">
              <span>Hot Week Active</span>
              <span className="rounded-md bg-orange-500/15 px-1.5 py-0.5 text-[10px] font-bold text-orange-700 dark:bg-amber-400/20 dark:text-amber-200">
                {hotWeek.rangeLabel}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] font-medium text-amber-900/90 dark:text-amber-200/80">
              {config.maxCap === getUncappedMaxCap(config.variant)
                ? `Auto-uncapped (${config.maxCap} ${unit} — No Cap) for the last full week of the month. You can still adjust the cap below.`
                : `Manual cap override active (${config.maxCap} ${unit}) during Hot Week.`}
            </p>
          </div>
        </div>
      )}

      {/* Cap & Base Multiplier */}
      <div className="grid grid-cols-2 gap-2.5 border-t border-emerald-200/70 pt-2.5 dark:border-emerald-800/60">
        <div>
          <label
            htmlFor="mj-cap-select"
            className="text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            {unit} Cap (Limit)
          </label>
          <select
            id="mj-cap-select"
            disabled={disabled}
            value={config.maxCap}
            onChange={(e) => update({ maxCap: Number(e.target.value) })}
            className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {capOptions.map((c) => (
              <option key={c} value={c}>
                {isMcr && c === 0
                  ? 'No Cap (MCR Official)'
                  : `${c} ${unit}${c === 5 && !isHk && !isMcr ? ' (SG Default)' : ''}${
                      c === 8 && isHk ? ' (HK Default)' : ''
                    }${c === 13 && !isMcr ? ' (No Cap)' : ''}`}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="mj-mult-select"
            className="text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Point Multiplier
          </label>
          <select
            id="mj-mult-select"
            disabled={disabled}
            value={config.pointMultiplier ?? 1}
            onChange={(e) => update({ pointMultiplier: Number(e.target.value) })}
            className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {POINT_MULTIPLIERS.map((m) => (
              <option key={m} value={m}>
                {m}× Base Points
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Starting Score & Draw Rule */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div>
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Starting Score
          </label>
          <div className="mt-1 grid grid-cols-4 gap-1">
            {STARTING_SCORE_OPTIONS.map((score) => (
              <button
                key={score}
                type="button"
                disabled={disabled}
                onClick={() => update({ startingScore: score })}
                className={`min-h-[36px] rounded-lg border text-[11px] font-bold transition disabled:opacity-50 ${
                  config.startingScore === score
                    ? meta.activeOptionClass
                    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {score}
              </button>
            ))}
          </div>
        </div>

        {isMcr ? (
          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Official MCR Table Rules
            </label>
            <div className="mt-1 rounded-lg border border-emerald-200 bg-white/80 px-2.5 py-2 text-[11px] font-semibold text-slate-700 dark:border-emerald-800/70 dark:bg-slate-800/80 dark:text-slate-200">
              Fixed rotation every hand (win or draw) · Linear Fan + 8 payouts · No instant Kong/flower payouts
            </div>
          </div>
        ) : (
          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              On Draw Round (流局)
            </label>
            <div className="mt-1 grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'stay', label: 'Dealer Stays' },
                  { id: 'rotate', label: 'Rotate East' },
                ] as { id: MahjongDrawRule; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => update({ drawRule: opt.id })}
                  className={`min-h-[36px] rounded-lg border text-[11px] font-bold transition disabled:opacity-50 ${
                    config.drawRule === opt.id
                      ? meta.activeOptionClass
                      : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Instant Payouts & Double Wind (SG & HK only; official MCR has no instant payouts) */}
      {!isMcr && (
        <div className="border-t border-emerald-200/70 pt-2 dark:border-emerald-800/60">
        <button
          type="button"
          onClick={() => setShowAdvanced((prev) => !prev)}
          className="flex w-full items-center justify-between text-[11px] font-bold text-emerald-800 hover:text-emerald-950 dark:text-emerald-300 dark:hover:text-emerald-200"
        >
          <span>Instant Payouts &amp; House Options</span>
          {showAdvanced ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>

        {showAdvanced && (
          <div className="mt-2.5 space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Exposed Kong (each pays)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  disabled={disabled}
                  value={config.instantPayouts.exposedKong}
                  onChange={(e) =>
                    updateInstant('exposedKong', Number(e.target.value))
                  }
                  className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Concealed Kong (each pays)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  disabled={disabled}
                  value={config.instantPayouts.concealedKong}
                  onChange={(e) =>
                    updateInstant('concealedKong', Number(e.target.value))
                  }
                  className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Seat Flower+Season (each)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  disabled={disabled}
                  value={config.instantPayouts.flowerPair}
                  onChange={(e) =>
                    updateInstant('flowerPair', Number(e.target.value))
                  }
                  className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  4-Flower/Season Set (each)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  disabled={disabled}
                  value={config.instantPayouts.flowerSet}
                  onChange={(e) =>
                    updateInstant('flowerSet', Number(e.target.value))
                  }
                  className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              {!isHk && (
                <>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      Animal Pair (each pays)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      disabled={disabled}
                      value={config.instantPayouts.animalPair}
                      onChange={(e) =>
                        updateInstant('animalPair', Number(e.target.value))
                      }
                      className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      All 4 Animals (each pays)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      disabled={disabled}
                      value={config.instantPayouts.animalSet}
                      onChange={(e) =>
                        updateInstant('animalSet', Number(e.target.value))
                      }
                      className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Double Wind (Seat = Table Wind)
              </span>
              <div className="inline-flex rounded-lg bg-white p-0.5 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
                {(['2x', '1x'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    disabled={disabled}
                    onClick={() => update({ doubleWindMode: mode })}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
                      config.doubleWindMode === mode
                        ? 'bg-emerald-700 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {mode === '2x' ? `+2 ${unit}` : `+1 ${unit}`}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        </div>
      )}
    </div>
  );
}
