import { BookOpen, Keyboard, Sparkles, X } from 'lucide-react';
import {
  MAHJONG_WINDS,
  getMahjongVariantLabel,
  getScoreUnitLabel,
} from '../../../lib/mahjong';
import type { MahjongConfig, MahjongWind } from '../../../types';

const SHORTCUTS = [
  { keys: '← / →', desc: 'Move tile selection in hand' },
  { keys: 'Enter', desc: 'Discard selected tile' },
  { keys: 'H', desc: 'Call Hu (when available)' },
  { keys: 'P / C / K', desc: 'Call Pong, Chow, or Kong' },
  { keys: 'Space / Esc', desc: 'Pass claim or close overlays' },
] as const;

export function VirtualQuickRulesModal({
  open,
  config,
  seatWind,
  deadWallCount,
  turnTimeLimitSec,
  onClose,
}: {
  open: boolean;
  config: MahjongConfig;
  seatWind: MahjongWind;
  deadWallCount: number;
  turnTimeLimitSec: number;
  onClose: () => void;
}) {
  if (!open) return null;

  const unit = getScoreUnitLabel(config.variant);
  const isMcr = config.variant === 'mcr';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-2 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="mj-modal-in max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-emerald-400/30 bg-slate-900/98 p-4 text-white shadow-2xl sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-black tracking-tight">
                Table Rules & Quick Guide
              </h2>
              <p className="text-[11px] text-slate-300">
                {getMahjongVariantLabel(config.variant)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick rules"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-slate-200 hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Active Table Configuration */}
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-2">
            <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
              Min Win
            </div>
            <div className="mt-0.5 text-xs font-black text-amber-300">
              {config.minScore === 0
                ? 'Chicken (0)'
                : `${config.minScore} ${unit}`}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-2">
            <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
              Max Cap
            </div>
            <div className="mt-0.5 text-xs font-black text-white">
              {config.maxCap > 0 ? `${config.maxCap} ${unit}` : 'No Cap'}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-2">
            <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
              Dead Wall
            </div>
            <div className="mt-0.5 text-xs font-black text-emerald-300">
              {deadWallCount} tiles
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-2">
            <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
              Turn Timer
            </div>
            <div className="mt-0.5 text-xs font-black text-white">
              {turnTimeLimitSec > 0 ? `${turnTimeLimitSec}s` : 'Unlimited'}
            </div>
          </div>
        </div>

        {/* Seat Flowers & Seasons Cheat-Sheet */}
        <div className="mt-3 rounded-2xl border border-white/10 bg-black/25 p-3">
          <div className="mb-2 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {isMcr
                ? 'Flower & Season Tiles (MCR)'
                : 'Seat Flowers & Seasons (+1 ' + unit + ' Each)'}
            </span>
          </div>

          {isMcr ? (
            <p className="text-xs leading-relaxed text-slate-300">
              In Chinese Official MCR, every exposed flower or season scores{' '}
              <strong className="text-amber-300">+1 Pt</strong> regardless of
              seat wind. Flower points are added after meeting the{' '}
              <strong className="text-white">
                {config.minScore} {unit}
              </strong>{' '}
              hand minimum.
            </p>
          ) : (
            <div className="space-y-1.5">
              {MAHJONG_WINDS.map((w) => {
                const isMine = w.id === seatWind;
                return (
                  <div
                    key={w.id}
                    className={`flex items-center justify-between rounded-xl border px-2.5 py-1.5 text-xs ${
                      isMine
                        ? 'border-amber-400/60 bg-amber-500/18 text-amber-100'
                        : 'border-white/5 bg-white/[0.04] text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-md text-[11px] font-black ${
                          isMine
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-white/10 text-slate-200'
                        }`}
                      >
                        {w.zh}
                      </span>
                      <span className="font-extrabold">
                        {w.label}
                        {isMine && (
                          <span className="ml-1.5 rounded bg-amber-400/25 px-1.5 py-0.5 text-[9px] font-black uppercase text-amber-200">
                            Your Seat
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] font-bold">
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-rose-200">
                        #{w.flowerNum} {w.flowerZh}
                      </span>
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-200">
                        #{w.flowerNum} {w.seasonZh}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Helpful Gameplay Cues & Desktop Shortcuts */}
        <div className="mt-3 rounded-2xl border border-white/10 bg-black/25 p-3">
          <div className="mb-2 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
            <Keyboard className="h-3.5 w-3.5" />
            <span>Table Cues & Keyboard Shortcuts</span>
          </div>
          <div className="mb-2.5 space-y-1 text-[11px] text-slate-300">
            <p>
              <span className="mr-1.5 inline-block rounded-full bg-emerald-400 px-1.5 py-0.5 text-[9px] font-black text-slate-950">
                听
              </span>
              Appears above any tile in your hand whose discard puts you in{' '}
              <strong className="text-white">Ready (Tenpai)</strong>.
            </p>
            <p>
              <span className="mr-1.5 inline-block rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-black text-slate-950">
                +1
              </span>
              Highlights flowers & seasons matching that player&apos;s seat wind.
            </p>
          </div>
          <div className="hidden grid-cols-1 gap-1.5 border-t border-white/10 pt-2.5 sm:grid">
            {SHORTCUTS.map((s) => (
              <div
                key={s.keys}
                className="flex items-center justify-between text-[11px]"
              >
                <span className="text-slate-300">{s.desc}</span>
                <kbd className="rounded-md border border-white/20 bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-200">
                  {s.keys}
                </kbd>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
