import { useEffect, useState } from 'react';
import { Check, Sparkles, X } from 'lucide-react';
import { getScoreUnitLabel } from '../../../lib/mahjong';
import { formatVirtualTileShortIndex } from '../../../lib/mahjong/virtual/tiles';
import type {
  MahjongConfig,
  MahjongTileCode,
  VirtualChowOption,
  VirtualClaimOptions,
  VirtualClaimType,
  VirtualTile,
  VirtualTurnSelfActions,
} from '../../../types';
import { MahjongTile } from './MahjongTile';

export function VirtualActionBar({
  config,
  turnActions,
  claimOptions,
  submittedClaim,
  isRobKong,
  claimTile,
  claimSourceName,
  showIndex = false,
  phaseDeadlineAt,
  timerPaused,
  claimTimeLimitSec,
  disableHotkeys = false,
  onSelfDrawHu,
  onConcealedKong,
  onAddedKong,
  onClaim,
}: {
  config: MahjongConfig;
  turnActions: VirtualTurnSelfActions | null;
  claimOptions: VirtualClaimOptions | null;
  submittedClaim: VirtualClaimType | null;
  isRobKong: boolean;
  claimTile?: VirtualTile | null;
  claimSourceName?: string | null;
  showIndex?: boolean;
  phaseDeadlineAt: number | null;
  timerPaused: boolean;
  claimTimeLimitSec: number;
  disableHotkeys?: boolean;
  onSelfDrawHu: () => void;
  onConcealedKong: (code: MahjongTileCode) => void;
  onAddedKong: (code: MahjongTileCode) => void;
  onClaim: (
    claimType: VirtualClaimType,
    chowTileUids?: [number, number]
  ) => void;
}) {
  const [pickingChow, setPickingChow] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const unit = getScoreUnitLabel(config.variant);

  useEffect(() => {
    setPickingChow(false);
  }, [claimOptions]);

  useEffect(() => {
    if (!phaseDeadlineAt || timerPaused) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [phaseDeadlineAt, timerPaused]);

  // Desktop keyboard shortcuts during claim / self-draw Hu prompts
  useEffect(() => {
    if (disableHotkeys) return;
    const activeClaim = claimOptions && !submittedClaim ? claimOptions : null;
    const activeSelfHu = Boolean(!activeClaim && turnActions?.canSelfDrawHu);
    if (!activeClaim && !activeSelfHu) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      if (activeClaim) {
        if (key === 'h' && activeClaim.canHu) {
          e.preventDefault();
          onClaim('hu');
        } else if (key === 'k' && activeClaim.canKong) {
          e.preventDefault();
          onClaim('kong');
        } else if (key === 'p' && activeClaim.canPong) {
          e.preventDefault();
          onClaim('pong');
        } else if (key === 'c' && activeClaim.chowOptions.length > 0) {
          e.preventDefault();
          if (activeClaim.chowOptions.length === 1) {
            onClaim('chow', activeClaim.chowOptions[0].tileUids);
          } else {
            setPickingChow((prev) => !prev);
          }
        } else if (e.key === ' ' || e.key === 'Escape') {
          e.preventDefault();
          onClaim('pass');
        }
      } else if (activeSelfHu && key === 'h') {
        e.preventDefault();
        onSelfDrawHu();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    disableHotkeys,
    claimOptions,
    submittedClaim,
    turnActions?.canSelfDrawHu,
    onClaim,
    onSelfDrawHu,
  ]);

  const remainingSec =
    phaseDeadlineAt && !timerPaused
      ? Math.max(0, Math.ceil((phaseDeadlineAt - nowMs) / 1000))
      : null;

  // Claim or Rob-Kong Prompt
  if (claimOptions) {
    if (submittedClaim) {
      return (
        <div className="flex items-center justify-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-slate-950/85 px-4 py-2 text-xs font-bold text-emerald-200 backdrop-blur-md">
            <Check className="h-3.5 w-3.5 text-emerald-400" />
            <span>
              {submittedClaim === 'pass'
                ? 'Passed — waiting for table...'
                : `Called ${submittedClaim.toUpperCase()} — resolving priority...`}
            </span>
          </div>
        </div>
      );
    }

    const pct =
      phaseDeadlineAt && claimTimeLimitSec > 0 && !timerPaused
        ? Math.max(
            0,
            Math.min(
              100,
              ((phaseDeadlineAt - nowMs) / (claimTimeLimitSec * 1000)) * 100
            )
          )
        : 100;

    return (
      <div className="mj-action-bar-in pointer-events-auto mx-auto flex w-full max-w-xl flex-col items-center gap-2">
        {pickingChow && claimOptions.chowOptions.length > 1 && (
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-emerald-400/40 bg-slate-950/95 p-2.5 shadow-2xl backdrop-blur-md">
            <span className="w-full text-center text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
              Choose Chow Sequence
            </span>
            {claimOptions.chowOptions.map((opt: VirtualChowOption, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onClaim('chow', opt.tileUids)}
                className="flex items-center gap-0.5 rounded-xl border border-emerald-500/40 bg-emerald-950/80 p-1.5 transition hover:border-amber-400 hover:bg-emerald-900"
              >
                {opt.sequence.map((c, i) => (
                  <MahjongTile
                    key={i}
                    code={c}
                    size="sm"
                    showIndex={showIndex}
                    highlighted={claimTile?.code === c}
                  />
                ))}
              </button>
            ))}
          </div>
        )}

        <div className="relative w-full overflow-hidden rounded-2xl border border-amber-400/50 bg-slate-950/94 px-3 py-2.5 shadow-[0_14px_40px_rgba(0,0,0,0.68)] backdrop-blur-md">
          {!timerPaused && phaseDeadlineAt && (
            <div
              className="absolute inset-x-0 bottom-0 h-1 bg-amber-400/90 transition-all duration-200"
              style={{ width: `${pct}%` }}
            />
          )}

          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:justify-between">
            {/* Large Claimed Tile Preview */}
            {claimTile && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5">
                <MahjongTile
                  code={claimTile.code}
                  size="md"
                  highlighted
                  showIndex={showIndex}
                />
                <div className="leading-tight">
                  <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                    {isRobKong ? 'Robbing Kong' : 'Claim Tile'}
                  </div>
                  <div className="text-xs font-extrabold text-white">
                    {formatVirtualTileShortIndex(claimTile.code)}
                  </div>
                  {claimSourceName && (
                    <div className="max-w-[7.5rem] truncate text-[10px] font-semibold text-slate-300">
                      from {claimSourceName}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
              {claimOptions.canHu && (
                <button
                  type="button"
                  onClick={() => onClaim('hu')}
                  className="inline-flex min-h-[42px] animate-pulse items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-rose-500 px-4 text-sm font-black text-slate-950 shadow-lg transition hover:brightness-110 active:scale-95"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>{isRobKong ? '抢杠 Rob Hu!' : '胡 Hu!'}</span>
                  {claimOptions.huScorePreview !== null &&
                    claimOptions.huScorePreview !== undefined && (
                      <span className="rounded-md bg-slate-950/20 px-1.5 py-0.5 text-[11px] font-black">
                        {claimOptions.huScorePreview} {unit}
                      </span>
                    )}
                  <kbd className="hidden rounded bg-slate-950/20 px-1 py-0.5 font-mono text-[9px] font-bold md:inline-block">
                    H
                  </kbd>
                </button>
              )}

              {claimOptions.canKong && (
                <button
                  type="button"
                  onClick={() => onClaim('kong')}
                  className="inline-flex min-h-[42px] items-center gap-1 rounded-xl bg-sky-500 px-3.5 text-xs font-black text-white shadow transition hover:bg-sky-400 active:scale-95"
                >
                  <span>杠 Kong</span>
                  <kbd className="hidden rounded bg-slate-950/25 px-1 py-0.5 font-mono text-[9px] font-bold md:inline-block">
                    K
                  </kbd>
                </button>
              )}

              {claimOptions.canPong && (
                <button
                  type="button"
                  onClick={() => onClaim('pong')}
                  className="inline-flex min-h-[42px] items-center gap-1 rounded-xl bg-emerald-500 px-3.5 text-xs font-black text-slate-950 shadow transition hover:bg-emerald-400 active:scale-95"
                >
                  <span>碰 Pong</span>
                  <kbd className="hidden rounded bg-slate-950/20 px-1 py-0.5 font-mono text-[9px] font-bold md:inline-block">
                    P
                  </kbd>
                </button>
              )}

              {claimOptions.chowOptions.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (claimOptions.chowOptions.length === 1) {
                      onClaim('chow', claimOptions.chowOptions[0].tileUids);
                    } else {
                      setPickingChow((prev) => !prev);
                    }
                  }}
                  className="inline-flex min-h-[42px] items-center gap-1 rounded-xl bg-teal-500 px-3.5 text-xs font-black text-slate-950 shadow transition hover:bg-teal-400 active:scale-95"
                >
                  <span>吃 Chow</span>
                  <kbd className="hidden rounded bg-slate-950/20 px-1 py-0.5 font-mono text-[9px] font-bold md:inline-block">
                    C
                  </kbd>
                </button>
              )}

              <button
                type="button"
                onClick={() => onClaim('pass')}
                className="inline-flex min-h-[42px] items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-bold text-slate-200 transition hover:bg-white/20"
              >
                <X className="h-3.5 w-3.5" />
                <span>Pass</span>
                {remainingSec !== null && (
                  <span className="tabular-nums text-[10px] text-amber-300">
                    {remainingSec}s
                  </span>
                )}
                <kbd className="hidden rounded bg-white/10 px-1 py-0.5 font-mono text-[9px] font-bold text-slate-300 md:inline-block">
                  Esc
                </kbd>
              </button>
            </div>
          </div>

          {claimOptions.huBlockedReason && !claimOptions.canHu && (
            <p className="mt-1.5 text-center text-[10px] font-semibold text-amber-300/90">
              Hu unavailable: {claimOptions.huBlockedReason}
            </p>
          )}
        </div>
      </div>
    );
  }

  // Own Turn Self-Actions (Self-Draw Hu, Concealed Kong, Added Kong)
  if (!turnActions) return null;
  const hasAnySelfAction =
    turnActions.canSelfDrawHu ||
    turnActions.concealedKongCodes.length > 0 ||
    turnActions.addedKongCodes.length > 0 ||
    Boolean(turnActions.huBlockedReason);

  if (!hasAnySelfAction) return null;

  return (
    <div className="mj-action-bar-in pointer-events-auto mx-auto flex max-w-lg flex-wrap items-center justify-center gap-2 rounded-2xl border border-amber-400/45 bg-slate-950/94 px-3 py-2 shadow-[0_14px_36px_rgba(0,0,0,0.65)] backdrop-blur-md">
      {turnActions.canSelfDrawHu && (
        <button
          type="button"
          onClick={onSelfDrawHu}
          className="inline-flex min-h-[42px] animate-pulse items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-emerald-400 px-4 text-sm font-black text-slate-950 shadow-lg transition hover:brightness-110"
        >
          <Sparkles className="h-4 w-4" />
          <span>自摸 Self-Draw Hu!</span>
          {turnActions.huScorePreview !== null &&
            turnActions.huScorePreview !== undefined && (
              <span className="rounded-md bg-slate-950/20 px-1.5 py-0.5 text-[11px] font-black">
                {turnActions.huScorePreview} {unit}
              </span>
            )}
          <kbd className="hidden rounded bg-slate-950/20 px-1 py-0.5 font-mono text-[9px] font-bold md:inline-block">
            H
          </kbd>
        </button>
      )}

      {turnActions.concealedKongCodes.map((code) => (
        <button
          key={`ak-${code}`}
          type="button"
          onClick={() => onConcealedKong(code)}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-sky-500 px-3 text-xs font-black text-white shadow transition hover:bg-sky-400"
        >
          <span>暗杠 Kong</span>
          <MahjongTile code={code} size="xs" showIndex={showIndex} />
        </button>
      ))}

      {turnActions.addedKongCodes.map((code) => (
        <button
          key={`jk-${code}`}
          type="button"
          onClick={() => onAddedKong(code)}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-indigo-500 px-3 text-xs font-black text-white shadow transition hover:bg-indigo-400"
        >
          <span>加杠 Add Kong</span>
          <MahjongTile code={code} size="xs" showIndex={showIndex} />
        </button>
      ))}

      {turnActions.huBlockedReason && !turnActions.canSelfDrawHu && (
        <span className="text-[11px] font-semibold text-amber-300">
          Hand complete, but {turnActions.huBlockedReason}
        </span>
      )}
    </div>
  );
}
