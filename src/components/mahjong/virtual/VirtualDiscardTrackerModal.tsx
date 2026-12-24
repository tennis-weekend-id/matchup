import { Layers, X } from 'lucide-react';
import {
  formatVirtualTileShortIndex,
  STANDARD_TILE_CODES,
} from '../../../lib/mahjong/virtual/tiles';
import type { MahjongTileCode, VirtualTileCode } from '../../../types';
import { MahjongTile } from './MahjongTile';

const SUIT_GROUPS: ReadonlyArray<{
  id: string;
  label: string;
  codes: readonly MahjongTileCode[];
}> = [
  {
    id: 'm',
    label: 'Characters (萬)',
    codes: STANDARD_TILE_CODES.slice(0, 9),
  },
  {
    id: 'p',
    label: 'Dots (筒)',
    codes: STANDARD_TILE_CODES.slice(9, 18),
  },
  {
    id: 's',
    label: 'Bamboo (索)',
    codes: STANDARD_TILE_CODES.slice(18, 27),
  },
  {
    id: 'h',
    label: 'Winds & Dragons (字)',
    codes: STANDARD_TILE_CODES.slice(27, 34),
  },
];

export function VirtualDiscardTrackerModal({
  open,
  seenCounts,
  activeCode,
  showIndex,
  wallRemaining,
  onSelectCode,
  onClose,
}: {
  open: boolean;
  seenCounts: ReadonlyMap<VirtualTileCode, number>;
  activeCode: VirtualTileCode | null;
  showIndex: boolean;
  wallRemaining: number;
  onSelectCode: (code: MahjongTileCode) => void;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-2 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[88dvh] w-full max-w-xl overflow-y-auto rounded-3xl border border-emerald-400/30 bg-slate-900/98 p-4 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-black tracking-tight">
                Live Tile Counter
              </h2>
              <p className="text-[11px] text-slate-300">
                Remaining unseen copies (out of 4) · Wall:{' '}
                <strong className="text-emerald-300">{wallRemaining}</strong>{' '}
                left · Tap a tile to highlight it on table
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tile counter"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-slate-200 hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 space-y-3">
          {SUIT_GROUPS.map((group) => (
            <div
              key={group.id}
              className="rounded-2xl border border-white/10 bg-black/25 p-2.5"
            >
              <div className="mb-2 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300/90">
                {group.label}
              </div>
              <div className="grid grid-cols-9 gap-1 sm:gap-1.5">
                {group.codes.map((code) => {
                  const seen = seenCounts.get(code) ?? 0;
                  const left = Math.max(0, 4 - seen);
                  const isActive = activeCode === code;
                  const isDead = left === 0;

                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        onSelectCode(code);
                        onClose();
                      }}
                      title={`${formatVirtualTileShortIndex(code)} — ${seen} seen, ${left} left unseen`}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-1 transition ${
                        isActive
                          ? 'border-sky-400 bg-sky-500/20'
                          : isDead
                          ? 'border-white/5 bg-white/[0.03] opacity-40 hover:opacity-75'
                          : 'border-white/10 bg-white/[0.06] hover:border-emerald-400/50 hover:bg-white/10'
                      }`}
                    >
                      <MahjongTile
                        code={code}
                        size="xs"
                        showIndex={showIndex}
                      />
                      <span
                        className={`text-[10px] font-black tabular-nums leading-none ${
                          left === 0
                            ? 'text-slate-500'
                            : left === 1
                            ? 'text-rose-300'
                            : left === 2
                            ? 'text-amber-300'
                            : 'text-emerald-300'
                        }`}
                      >
                        {left}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
