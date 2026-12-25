import { memo } from 'react';
import {
  BONUS_TILE_META,
  formatVirtualTileShortIndex,
  isBonusTileCode,
} from '../../../lib/mahjong/virtual/tiles';
import type { VirtualTileCode } from '../../../types';

export type MahjongTileSize = 'xs' | 'discard' | 'sm' | 'md' | 'lg';

const SIZE_CLASSES: Record<MahjongTileSize, string> = {
  xs: 'h-9 w-[28px] rounded-[5px] text-[10px]',
  discard:
    'h-10 w-[30px] sm:h-11 sm:w-[34px] lg:h-[50px] lg:w-[37px] rounded-[6px] text-[11px]',
  sm: 'h-11 w-[34px] rounded-[6px] text-xs',
  md: 'h-14 w-[42px] rounded-[7px] text-sm',
  lg: 'h-[56px] w-[40px] min-[400px]:h-[60px] min-[400px]:w-[43px] sm:h-[68px] sm:w-[48px] lg:h-[74px] lg:w-[52px] rounded-[8px] text-base',
};

const WAN_CHARS = [
  '',
  '一',
  '二',
  '三',
  '四',
  '五',
  '六',
  '七',
  '八',
  '九',
] as const;
const WIND_CHARS = ['', '東', '南', '西', '北'] as const;

type DotSpec = { cx: number; cy: number; r: number; fill: string };

const DOT_LAYOUTS: Record<number, DotSpec[]> = {
  1: [{ cx: 20, cy: 26, r: 11.2, fill: '#dc2626' }],
  2: [
    { cx: 20, cy: 14.5, r: 6.6, fill: '#15803d' },
    { cx: 20, cy: 37.5, r: 6.6, fill: '#1d4ed8' },
  ],
  3: [
    { cx: 10.5, cy: 12.5, r: 5.5, fill: '#1d4ed8' },
    { cx: 20, cy: 26, r: 5.5, fill: '#dc2626' },
    { cx: 29.5, cy: 39.5, r: 5.5, fill: '#15803d' },
  ],
  4: [
    { cx: 11.5, cy: 14.5, r: 5.8, fill: '#1d4ed8' },
    { cx: 28.5, cy: 14.5, r: 5.8, fill: '#15803d' },
    { cx: 11.5, cy: 37.5, r: 5.8, fill: '#15803d' },
    { cx: 28.5, cy: 37.5, r: 5.8, fill: '#1d4ed8' },
  ],
  5: [
    { cx: 10.5, cy: 12.5, r: 5.0, fill: '#1d4ed8' },
    { cx: 29.5, cy: 12.5, r: 5.0, fill: '#15803d' },
    { cx: 20, cy: 26, r: 5.0, fill: '#dc2626' },
    { cx: 10.5, cy: 39.5, r: 5.0, fill: '#15803d' },
    { cx: 29.5, cy: 39.5, r: 5.0, fill: '#1d4ed8' },
  ],
  6: [
    { cx: 11.5, cy: 11.5, r: 5.0, fill: '#15803d' },
    { cx: 28.5, cy: 11.5, r: 5.0, fill: '#15803d' },
    { cx: 11.5, cy: 27, r: 5.0, fill: '#dc2626' },
    { cx: 28.5, cy: 27, r: 5.0, fill: '#dc2626' },
    { cx: 11.5, cy: 40.5, r: 5.0, fill: '#dc2626' },
    { cx: 28.5, cy: 40.5, r: 5.0, fill: '#dc2626' },
  ],
  7: [
    { cx: 9.5, cy: 10, r: 4.4, fill: '#15803d' },
    { cx: 20, cy: 13.5, r: 4.4, fill: '#15803d' },
    { cx: 30.5, cy: 17, r: 4.4, fill: '#15803d' },
    { cx: 11.5, cy: 29.5, r: 4.7, fill: '#dc2626' },
    { cx: 28.5, cy: 29.5, r: 4.7, fill: '#dc2626' },
    { cx: 11.5, cy: 41.5, r: 4.7, fill: '#dc2626' },
    { cx: 28.5, cy: 41.5, r: 4.7, fill: '#dc2626' },
  ],
  8: [
    { cx: 11.5, cy: 9.5, r: 4.5, fill: '#1d4ed8' },
    { cx: 28.5, cy: 9.5, r: 4.5, fill: '#1d4ed8' },
    { cx: 11.5, cy: 20.5, r: 4.5, fill: '#1d4ed8' },
    { cx: 28.5, cy: 20.5, r: 4.5, fill: '#1d4ed8' },
    { cx: 11.5, cy: 31.5, r: 4.5, fill: '#1d4ed8' },
    { cx: 28.5, cy: 31.5, r: 4.5, fill: '#1d4ed8' },
    { cx: 11.5, cy: 42.5, r: 4.5, fill: '#1d4ed8' },
    { cx: 28.5, cy: 42.5, r: 4.5, fill: '#1d4ed8' },
  ],
  9: [
    { cx: 9.5, cy: 11, r: 4.5, fill: '#15803d' },
    { cx: 20, cy: 11, r: 4.5, fill: '#15803d' },
    { cx: 30.5, cy: 11, r: 4.5, fill: '#15803d' },
    { cx: 9.5, cy: 26, r: 4.5, fill: '#dc2626' },
    { cx: 20, cy: 26, r: 4.5, fill: '#dc2626' },
    { cx: 30.5, cy: 26, r: 4.5, fill: '#dc2626' },
    { cx: 9.5, cy: 41, r: 4.5, fill: '#1d4ed8' },
    { cx: 20, cy: 41, r: 4.5, fill: '#1d4ed8' },
    { cx: 30.5, cy: 41, r: 4.5, fill: '#1d4ed8' },
  ],
};

type StickSpec = { x: number; y: number; h: number; fill: string; rot?: number };

const BAMBOO_LAYOUTS: Record<number, StickSpec[]> = {
  2: [
    { x: 20, y: 14.5, h: 15, fill: '#1d4ed8' },
    { x: 20, y: 37.5, h: 15, fill: '#15803d' },
  ],
  3: [
    { x: 20, y: 14.5, h: 14, fill: '#1d4ed8' },
    { x: 11.5, y: 37.5, h: 14, fill: '#15803d' },
    { x: 28.5, y: 37.5, h: 14, fill: '#15803d' },
  ],
  4: [
    { x: 11.5, y: 14.5, h: 14, fill: '#1d4ed8' },
    { x: 28.5, y: 14.5, h: 14, fill: '#15803d' },
    { x: 11.5, y: 37.5, h: 14, fill: '#15803d' },
    { x: 28.5, y: 37.5, h: 14, fill: '#1d4ed8' },
  ],
  5: [
    { x: 9.5, y: 14.5, h: 13.5, fill: '#15803d' },
    { x: 30.5, y: 14.5, h: 13.5, fill: '#1d4ed8' },
    { x: 20, y: 26, h: 13.5, fill: '#dc2626' },
    { x: 9.5, y: 37.5, h: 13.5, fill: '#1d4ed8' },
    { x: 30.5, y: 37.5, h: 13.5, fill: '#15803d' },
  ],
  6: [
    { x: 9.5, y: 14.5, h: 13.5, fill: '#15803d' },
    { x: 20, y: 14.5, h: 13.5, fill: '#15803d' },
    { x: 30.5, y: 14.5, h: 13.5, fill: '#15803d' },
    { x: 9.5, y: 37.5, h: 13.5, fill: '#1d4ed8' },
    { x: 20, y: 37.5, h: 13.5, fill: '#1d4ed8' },
    { x: 30.5, y: 37.5, h: 13.5, fill: '#1d4ed8' },
  ],
  7: [
    { x: 20, y: 9.5, h: 10.5, fill: '#dc2626' },
    { x: 9.5, y: 25, h: 11.5, fill: '#15803d' },
    { x: 20, y: 25, h: 11.5, fill: '#1d4ed8' },
    { x: 30.5, y: 25, h: 11.5, fill: '#15803d' },
    { x: 9.5, y: 40.5, h: 11.5, fill: '#15803d' },
    { x: 20, y: 40.5, h: 11.5, fill: '#1d4ed8' },
    { x: 30.5, y: 40.5, h: 11.5, fill: '#15803d' },
  ],
  8: [
    { x: 9, y: 14, h: 12, fill: '#15803d' },
    { x: 16.8, y: 14, h: 12, fill: '#15803d', rot: 20 },
    { x: 23.2, y: 14, h: 12, fill: '#15803d', rot: -20 },
    { x: 31, y: 14, h: 12, fill: '#15803d' },
    { x: 9, y: 38, h: 12, fill: '#1d4ed8' },
    { x: 16.8, y: 38, h: 12, fill: '#1d4ed8', rot: -20 },
    { x: 23.2, y: 38, h: 12, fill: '#1d4ed8', rot: 20 },
    { x: 31, y: 38, h: 12, fill: '#1d4ed8' },
  ],
  9: [
    { x: 9.5, y: 11, h: 10.5, fill: '#dc2626' },
    { x: 20, y: 11, h: 10.5, fill: '#1d4ed8' },
    { x: 30.5, y: 11, h: 10.5, fill: '#15803d' },
    { x: 9.5, y: 26, h: 10.5, fill: '#dc2626' },
    { x: 20, y: 26, h: 10.5, fill: '#1d4ed8' },
    { x: 30.5, y: 26, h: 10.5, fill: '#15803d' },
    { x: 9.5, y: 41, h: 10.5, fill: '#dc2626' },
    { x: 20, y: 41, h: 10.5, fill: '#1d4ed8' },
    { x: 30.5, y: 41, h: 10.5, fill: '#15803d' },
  ],
};

function TileFaceSvg({ code }: { code: VirtualTileCode }) {
  if (isBonusTileCode(code)) {
    const meta = BONUS_TILE_META[code];
    const isFlower = meta.kind === 'flower';
    const accent = isFlower ? '#be123c' : '#047857';
    return (
      <svg viewBox="0 0 40 52" className="h-full w-full" aria-hidden="true">
        <rect
          x="2.5"
          y="2.5"
          width="35"
          height="47"
          rx="4"
          fill="none"
          stroke={accent}
          strokeWidth="1.4"
          strokeOpacity="0.45"
        />
        {isFlower ? (
          <g opacity="0.16" fill={accent}>
            <circle cx="9.5" cy="9.5" r="2.2" />
            <circle cx="9.5" cy="42.5" r="1.8" />
          </g>
        ) : (
          <g opacity="0.18" fill={accent}>
            <polygon points="9.5,6.8 11.8,9.5 9.5,12.2 7.2,9.5" />
            <polygon points="9.5,40.2 11.4,42.5 9.5,44.8 7.6,42.5" />
          </g>
        )}
        <text
          x="33.5"
          y="13"
          textAnchor="end"
          fontSize="10"
          fontWeight="900"
          fill={accent}
        >
          {meta.number}
        </text>
        <text
          x="20"
          y="37"
          textAnchor="middle"
          fontSize="22"
          fontWeight="900"
          fill={accent}
          fontFamily="'Noto Serif SC', 'PingFang SC', 'Microsoft YaHei', serif"
        >
          {meta.zh}
        </text>
      </svg>
    );
  }

  const suit = code[0];
  const rank = Number(code[1]);

  if (suit === 'm') {
    return (
      <svg viewBox="0 0 40 52" className="h-full w-full" aria-hidden="true">
        <text
          x="20"
          y="22.5"
          textAnchor="middle"
          fontSize="18.5"
          fontWeight="900"
          fill="#0f172a"
          fontFamily="'Noto Serif SC', 'PingFang SC', 'Microsoft YaHei', serif"
        >
          {WAN_CHARS[rank]}
        </text>
        <text
          x="20"
          y="44.5"
          textAnchor="middle"
          fontSize="19"
          fontWeight="900"
          fill="#dc2626"
          fontFamily="'Noto Serif SC', 'PingFang SC', 'Microsoft YaHei', serif"
        >
          萬
        </text>
      </svg>
    );
  }

  if (suit === 'p') {
    const dots = DOT_LAYOUTS[rank] ?? [];
    return (
      <svg viewBox="0 0 40 52" className="h-full w-full" aria-hidden="true">
        {dots.map((d, i) => (
          <g key={i}>
            <circle cx={d.cx} cy={d.cy} r={d.r} fill={d.fill} />
            <circle
              cx={d.cx}
              cy={d.cy}
              r={d.r * 0.56}
              fill="none"
              stroke="#fffdf7"
              strokeWidth="1.35"
            />
            <circle cx={d.cx} cy={d.cy} r={d.r * 0.24} fill="#fffdf7" />
          </g>
        ))}
      </svg>
    );
  }

  if (suit === 's') {
    if (rank === 1) {
      // Crisp 1-Bamboo bird emblem
      return (
        <svg viewBox="0 0 40 52" className="h-full w-full" aria-hidden="true">
          <circle cx="20" cy="13.5" r="5.2" fill="#15803d" />
          <circle cx="21.6" cy="12.5" r="1.3" fill="#fffdf7" />
          <polygon points="25,12.5 31,14.8 25,16.5" fill="#dc2626" />
          <ellipse cx="20" cy="28" rx="9.5" ry="11.5" fill="#15803d" />
          <ellipse cx="20" cy="29" rx="5.2" ry="7.2" fill="#dc2626" opacity="0.88" />
          <path d="M12 36 L7.5 46 L16 42.5 Z" fill="#1d4ed8" />
          <path d="M28 36 L32.5 46 L24 42.5 Z" fill="#1d4ed8" />
          <path d="M16.5 39 L20 48 L23.5 39 Z" fill="#15803d" />
        </svg>
      );
    }
    const sticks = BAMBOO_LAYOUTS[rank] ?? [];
    return (
      <svg viewBox="0 0 40 52" className="h-full w-full" aria-hidden="true">
        {sticks.map((s, i) => (
          <g
            key={i}
            transform={s.rot ? `rotate(${s.rot} ${s.x} ${s.y})` : undefined}
          >
            <rect
              x={s.x - 2.5}
              y={s.y - s.h / 2}
              width="5"
              height={s.h}
              rx="2.4"
              fill={s.fill}
            />
            <line
              x1={s.x - 2.5}
              y1={s.y}
              x2={s.x + 2.5}
              y2={s.y}
              stroke="#fffdf7"
              strokeWidth="1.35"
            />
          </g>
        ))}
      </svg>
    );
  }

  if (suit === 'w') {
    return (
      <svg viewBox="0 0 40 52" className="h-full w-full" aria-hidden="true">
        <text
          x="20"
          y="36"
          textAnchor="middle"
          fontSize="26"
          fontWeight="900"
          fill="#0f172a"
          fontFamily="'Noto Serif SC', 'PingFang SC', 'Microsoft YaHei', serif"
        >
          {WIND_CHARS[rank]}
        </text>
      </svg>
    );
  }

  // Dragons: d1 = Red 中, d2 = Green 發, d3 = White 白
  if (rank === 1) {
    return (
      <svg viewBox="0 0 40 52" className="h-full w-full" aria-hidden="true">
        <text
          x="20"
          y="37"
          textAnchor="middle"
          fontSize="26.5"
          fontWeight="900"
          fill="#dc2626"
          fontFamily="'Noto Serif SC', 'PingFang SC', 'Microsoft YaHei', serif"
        >
          中
        </text>
      </svg>
    );
  }
  if (rank === 2) {
    return (
      <svg viewBox="0 0 40 52" className="h-full w-full" aria-hidden="true">
        <text
          x="20"
          y="36"
          textAnchor="middle"
          fontSize="25.5"
          fontWeight="900"
          fill="#15803d"
          fontFamily="'Noto Serif SC', 'PingFang SC', 'Microsoft YaHei', serif"
        >
          發
        </text>
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 40 52" className="h-full w-full" aria-hidden="true">
      <rect
        x="6.5"
        y="7.5"
        width="27"
        height="37"
        rx="3.2"
        fill="none"
        stroke="#1d4ed8"
        strokeWidth="3.2"
      />
      <rect
        x="11"
        y="12"
        width="18"
        height="28"
        rx="1.5"
        fill="none"
        stroke="#1d4ed8"
        strokeWidth="1.15"
        strokeDasharray="2.2 2"
      />
    </svg>
  );
}

export const MahjongTile = memo(function MahjongTile({
  code,
  size = 'md',
  faceDown = false,
  selected = false,
  highlighted = false,
  matched = false,
  seatMatched = false,
  dimmed = false,
  readyDiscard = false,
  freshDot = false,
  isLatestDiscard = false,
  animateDraw = false,
  freshDraw = false,
  disabled = false,
  showIndex = false,
  cornerTag = null,
  title,
  onClick,
  onMouseEnter,
  onMouseLeave,
  className = '',
}: {
  code?: VirtualTileCode;
  size?: MahjongTileSize;
  faceDown?: boolean;
  selected?: boolean;
  highlighted?: boolean;
  matched?: boolean;
  seatMatched?: boolean;
  dimmed?: boolean;
  readyDiscard?: boolean;
  freshDot?: boolean;
  isLatestDiscard?: boolean;
  animateDraw?: boolean;
  freshDraw?: boolean;
  disabled?: boolean;
  showIndex?: boolean;
  cornerTag?: string | null;
  title?: string;
  onClick?: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  className?: string;
}) {
  const sizeCls = SIZE_CLASSES[size];

  if (faceDown || !code) {
    return (
      <div
        aria-hidden="true"
        className={`relative shrink-0 select-none border border-emerald-950/90 bg-gradient-to-b from-emerald-500 via-emerald-700 to-emerald-900 shadow-[0_2.5px_0_#022c22,0_3px_5px_rgba(0,0,0,0.3)] ${sizeCls} ${className}`}
      >
        <div className="absolute inset-[2px] rounded-[4px] border border-emerald-300/30 bg-emerald-600/20" />
      </div>
    );
  }

  const interactive = Boolean(onClick) && !disabled;
  const Wrapper = interactive ? 'button' : 'div';
  const indexLabel = showIndex ? formatVirtualTileShortIndex(code) : null;
  const compactBadge = size === 'xs' || size === 'discard';
  const effectiveCornerTag = cornerTag ?? (seatMatched ? '+1' : null);

  const faceBgCls = seatMatched
    ? 'bg-gradient-to-b from-[#fffdf0] via-[#fef3c7] to-[#fde68a]'
    : 'bg-gradient-to-b from-[#ffffff] via-[#fcf8ee] to-[#ece3ce]';

  const stateCls = selected
    ? 'z-10 -translate-y-3 border-amber-400 ring-2 ring-amber-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_8px_18px_rgba(0,0,0,0.48)]'
    : (isLatestDiscard || highlighted) && matched
    ? 'z-10 border-sky-300 ring-2 ring-amber-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_0_16px_rgba(56,189,248,0.85),0_2.5px_0_#92400e]'
    : isLatestDiscard || highlighted
    ? 'z-10 border-amber-400 ring-2 ring-amber-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_0_14px_rgba(251,191,36,0.75),0_2.5px_0_#92400e]'
    : matched
    ? 'z-10 border-sky-400 ring-2 ring-sky-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_0_12px_rgba(56,189,248,0.75),0_2.5px_0_#0369a1]'
    : seatMatched
    ? 'z-[5] border-amber-400 ring-1 ring-amber-300/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_0_10px_rgba(251,191,36,0.65),0_2.5px_0_#b45309]'
    : size === 'lg' || size === 'md'
    ? 'border-[#d6ccb4] shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_3px_0_#065f46,0_4px_6px_rgba(0,0,0,0.34)]'
    : 'border-[#d6ccb4] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_2px_0_#065f46,0_3px_4px_rgba(0,0,0,0.28)]';

  const animCls = isLatestDiscard
    ? 'mj-discard-drop'
    : animateDraw
    ? 'mj-draw-in'
    : seatMatched
    ? 'mj-seat-flower-pop'
    : '';

  const dimmedCls =
    dimmed && !seatMatched && !selected && !highlighted && !matched
      ? 'opacity-70 saturate-[0.75]'
      : '';

  return (
    <Wrapper
      type={interactive ? 'button' : undefined}
      onClick={interactive ? onClick : undefined}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      title={title}
      aria-label={
        seatMatched
          ? `${formatVirtualTileShortIndex(code)} seat bonus +1`
          : formatVirtualTileShortIndex(code)
      }
      className={`relative inline-flex shrink-0 select-none items-center justify-center border transition-transform duration-150 ${faceBgCls} ${sizeCls} ${stateCls} ${animCls} ${dimmedCls} ${
        interactive
          ? 'cursor-pointer hover:-translate-y-1.5 active:translate-y-0'
          : ''
      } ${freshDraw ? 'ml-2 sm:ml-3' : ''} ${
        disabled ? 'opacity-65' : ''
      } ${className}`}
    >
      <TileFaceSvg code={code} />

      {isLatestDiscard && (
        <span
          aria-hidden="true"
          className="mj-beacon-bob pointer-events-none absolute -top-2 left-1/2 h-2.5 w-2.5 rounded-full border border-amber-950 bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.95)]"
        />
      )}

      {readyDiscard && !isLatestDiscard && (
        <span
          aria-hidden="true"
          title="Discarding this tile puts you in Ready (听牌)"
          className="pointer-events-none absolute -top-2.5 left-1/2 z-10 -translate-x-1/2 rounded-full border border-emerald-950 bg-gradient-to-b from-emerald-300 to-emerald-500 px-1 py-[0.5px] text-[8px] font-black leading-none text-slate-950 shadow-[0_0_8px_rgba(52,211,153,0.85)]"
        >
          听
        </span>
      )}

      {freshDot && !isLatestDiscard && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border border-slate-950 bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.9)]"
        />
      )}

      {indexLabel && (
        <span
          className={`pointer-events-none absolute left-[1.5px] top-[1.5px] rounded bg-white/92 font-black leading-none text-slate-800 ring-1 ring-slate-900/10 ${
            compactBadge
              ? 'px-[2px] py-[0.5px] text-[7.5px]'
              : 'px-1 py-[1px] text-[8.5px] sm:text-[9px]'
          }`}
        >
          {indexLabel}
        </span>
      )}

      {effectiveCornerTag && (
        <span
          className={`pointer-events-none absolute bottom-[1px] right-[1px] rounded font-black leading-none shadow-2xs ${
            seatMatched && !cornerTag
              ? compactBadge
                ? 'bg-amber-400 px-[2.5px] py-[0.5px] text-[7px] text-slate-950 ring-1 ring-amber-950/35'
                : 'bg-amber-400 px-[3px] py-[0.5px] text-[8px] text-slate-950 ring-1 ring-amber-950/35'
              : 'bg-amber-400/95 px-[3px] py-[0.5px] text-[8px] text-slate-950'
          }`}
        >
          {effectiveCornerTag}
        </span>
      )}
    </Wrapper>
  );
});
