import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Keyboard,
  Sparkles,
  X,
} from 'lucide-react';
import { useDialogA11y } from '../../../hooks/useDialogA11y';
import {
  MAHJONG_WINDS,
  getMahjongVariantLabel,
  getScoreUnitLabel,
} from '../../../lib/mahjong';
import type { MahjongConfig, MahjongVariant, MahjongWind } from '../../../types';
import { MahjongHandGuidePanel } from '../MahjongHandGuidePanel';

type RulesTabId = 'table' | MahjongVariant;

const SHORTCUTS = [
  { keys: '← / →', desc: 'Move tile selection in hand' },
  { keys: 'Enter', desc: 'Discard selected tile' },
  { keys: 'H', desc: 'Call Hu (when available)' },
  { keys: 'P / C / K', desc: 'Call Pong, Chow, or Kong' },
  { keys: 'Space / Esc', desc: 'Pass claim or close overlays' },
] as const;

const TABS: readonly {
  id: RulesTabId;
  label: string;
  shortLabel: string;
  unit?: string;
}[] = [
  { id: 'table', label: 'Table Rules', shortLabel: 'Table' },
  { id: 'singapore', label: 'Singapore', shortLabel: 'SG', unit: 'Tai' },
  { id: 'hongkong', label: 'Hong Kong', shortLabel: 'HK', unit: 'Fan' },
  { id: 'mcr', label: 'MCR', shortLabel: 'MCR', unit: 'Pts' },
];

function VirtualQuickRulesDialog({
  config,
  seatWind,
  deadWallCount,
  turnTimeLimitSec,
  showIndex = false,
  initialTab = 'table',
  onClose,
}: {
  config: MahjongConfig;
  seatWind: MahjongWind;
  deadWallCount: number;
  turnTimeLimitSec: number;
  showIndex?: boolean;
  initialTab?: RulesTabId;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<RulesTabId>(initialTab);
  const { ref: dialogRef, dialogProps } = useDialogA11y(onClose);

  const unit = getScoreUnitLabel(config.variant);
  const isMcr = config.variant === 'mcr';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-2 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        {...dialogProps}
        aria-label="Mahjong Rules & Hand Guide"
        className="mj-modal-in flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-emerald-400/30 bg-slate-900/98 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="shrink-0 border-b border-white/10 bg-slate-900/95 px-4 pt-4 pb-3 sm:px-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                <BookOpen className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-black tracking-tight">
                  Mahjong Rules &amp; Hand Guide
                </h2>
                <p className="truncate text-[11px] text-slate-300">
                  Active table: {getMahjongVariantLabel(config.variant)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close quick rules"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-slate-200 hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* 4-Tab Bar */}
          <div
            role="tablist"
            aria-label="Rules and winning hand guide tabs"
            className="mt-3 grid grid-cols-4 gap-1 rounded-2xl border border-white/10 bg-black/35 p-1"
          >
            {TABS.map((tab) => {
              const selected = activeTab === tab.id;
              const isCurrentVariant = tab.id === config.variant;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  id={`mj-rules-tab-${tab.id}`}
                  aria-controls={`mj-rules-panel-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative flex items-center justify-center gap-1 rounded-xl px-1.5 py-2 text-[11px] font-extrabold transition sm:px-2.5 sm:text-xs ${
                    selected
                      ? 'bg-emerald-500 text-slate-950 shadow-xs'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="truncate sm:hidden">{tab.shortLabel}</span>
                  <span className="hidden truncate sm:inline">{tab.label}</span>
                  {isCurrentVariant && (
                    <span
                      title="Active table variant"
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        selected ? 'bg-slate-950' : 'bg-emerald-400'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Content */}
        <div
          role="tabpanel"
          id={`mj-rules-panel-${activeTab}`}
          aria-labelledby={`mj-rules-tab-${activeTab}`}
          className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5"
        >
          {activeTab === 'table' ? (
            <div className="space-y-3">
              {/* Quick-jump to Active Variant Winning Hands */}
              <button
                type="button"
                onClick={() => setActiveTab(config.variant)}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-emerald-400/35 bg-gradient-to-r from-emerald-500/20 to-teal-500/15 px-3.5 py-3 text-left transition hover:border-emerald-300/60 hover:from-emerald-500/30"
              >
                <div className="min-w-0">
                  <div className="text-xs font-black text-emerald-100">
                    Browse {getMahjongVariantLabel(config.variant)} Winning Hands
                  </div>
                  <div className="mt-0.5 text-[11px] text-emerald-200/80">
                    Visual tile examples, stacking rules &amp; compare SG, HK, and MCR tabs
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-emerald-200" />
              </button>

              {/* Active Table Configuration */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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
              <div className="rounded-2xl border border-white/10 bg-black/25 p-3">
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
              <div className="rounded-2xl border border-white/10 bg-black/25 p-3">
                <div className="mb-2 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                  <Keyboard className="h-3.5 w-3.5" />
                  <span>Table Cues &amp; Keyboard Shortcuts</span>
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
                    Highlights flowers &amp; seasons matching that player&apos;s seat wind.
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
          ) : (
            <MahjongHandGuidePanel
              variant={activeTab}
              defaultShowIndex={showIndex}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export function VirtualQuickRulesModal({
  open,
  config,
  seatWind,
  deadWallCount,
  turnTimeLimitSec,
  showIndex = false,
  initialTab = 'table',
  onClose,
}: {
  open: boolean;
  config: MahjongConfig;
  seatWind: MahjongWind;
  deadWallCount: number;
  turnTimeLimitSec: number;
  showIndex?: boolean;
  initialTab?: RulesTabId;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <VirtualQuickRulesDialog
      config={config}
      seatWind={seatWind}
      deadWallCount={deadWallCount}
      turnTimeLimitSec={turnTimeLimitSec}
      showIndex={showIndex}
      initialTab={initialTab}
      onClose={onClose}
    />
  );
}
