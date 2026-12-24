import { memo } from 'react';
import {
  BONUS_TILE_META,
  formatVirtualTileShortIndex,
  isBonusTileCode,
} from '../../../lib/mahjong/virtual/tiles';
import type { VirtualTileCode } from '../../../types';

export type MahjongTileSize = 'xs' | 'sm' | 'md' | 'lg';

const SIZE_CLASSES: Record<MahjongTileSize, string> = {
  xs: 'h-9 w-7 rounded-[5px] text-[10px]',
  sm: 'h-11 w-8 rounded-[6px] text-xs',
  md: 'h-14 w-10 rounded-[7px] text-sm',
  lg: 'h-[62px] w-[44px] sm:h-[70px] sm:w-[50px] rounded-[8px] text-base',
};

const WAN_CHARS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'] as const;
const WIND_CHARS = ['', '東', '南', '西', '北'] as const;

type DotSpec = { cx: number; cy: number; r: number; fill: string };

const DOT_LAYOUTS: Record<number, DotSpec[]> = {
  1: [{ cx: 20, cy: 26, r: 10.5, fill: '#dc2626' }],
  2: [
    { cx: 20, cy: 15, r: 6.2, fill: '#15803d' },
    { cx: 20, cy: 37, r: 6.2, fill: '#1d4ed8' },
  ],
  3: [
    { cx: 11, cy: 13, r: 5.2, fill: '#1d4ed8' },
    { cx: 20, cy: 26, r: 5.2, fill: '#dc2626' },
    { cx: 29, cy: 39, r: 5.2, fill: '#15803d' },
  ],
  4: [
    { cx: 12, cy: 15, r: 5.5, fill: '#1d4ed8' },
    { cx: 28, cy: 15, r: 5.5, fill: '#15803d' },
    { cx: 12, cy: 37, r: 5.5, fill: '#15803d' },
    { cx: 28, cy: 37, r: 5.5, fill: '#1d4ed8' },
  ],
  5: [
    { cx: 11, cy: 13, r: 4.8, fill: '#1d4ed8' },
    { cx: 29, cy: 13, r: 4.8, fill: '#15803d' },
    { cx: 20, cy: 26, r: 4.8, fill: '#dc2626' },
    { cx: 11, cy: 39, r: 4.8, fill: '#15803d' },
    { cx: 29, cy: 39, r: 4.8, fill: '#1d4ed8' },
  ],
  6: [
    { cx: 12, cy: 12, r: 4.8, fill: '#15803d' },
    { cx: 28, cy: 12, r: 4.8, fill: '#15803d' },
    { cx: 12, cy: 27, r: 4.8, fill: '#dc2626' },
    { cx: 28, cy: 27, r: 4.8, fill: '#dc2626' },
    { cx: 12, cy: 40, r: 4.8, fill: '#dc2626' },
    { cx: 28, cy: 40, r: 4.8, fill: '#dc2626' },
  ],
  7: [
    { cx: 10, cy: 11, r: 4.2, fill: '#15803d' },
    { cx: 20, cy: 14, r: 4.2, fill: '#15803d' },
    { cx: 30, cy: 17, r: 4.2, fill: '#15803d' },
    { cx: 12, cy: 29, r: 4.5, fill: '#dc2626' },
    { cx: 28, cy: 29, r: 4.5, fill: '#dc2626' },
    { cx: 12, cy: 41, r: 4.5, fill: '#dc2626' },
    { cx: 28, cy: 41, r: 4.5, fill: '#dc2626' },
  ],
  8: [
    { cx: 12, cy: 10, r: 4.2, fill: '#1d4ed8' },
    { cx: 28, cy: 10, r: 4.2, fill: '#1d4ed8' },
    { cx: 12, cy: 20.5, r: 4.2, fill: '#1d4ed8' },
    { cx: 28, cy: 20.5, r: 4.2, fill: '#1d4ed8' },
    { cx: 12, cy: 31.5, r: 4.2, fill: '#1d4ed8' },
    { cx: 28, cy: 31.5, r: 4.2, fill: '#1d4ed8' },
    { cx: 12, cy: 42, r: 4.2, fill: '#1d4ed8' },
    { cx: 28, cy: 42, r: 4.2, fill: '#1d4ed8' },
  ],
  9: [
    { cx: 10, cy: 12, r: 4.3, fill: '#15803d' },
    { cx: 20, cy: 12, r: 4.3, fill: '#15803d' },
    { cx: 30, cy: 12, r: 4.3, fill: '#15803d' },
    { cx: 10, cy: 26, r: 4.3, fill: '#dc2626' },
    { cx: 20, cy: 26, r: 4.3, fill: '#dc2626' },
    { cx: 30, cy: 26, r: 4.3, fill: '#dc2626' },
    { cx: 10, cy: 40, r: 4.3, fill: '#1d4ed8' },
    { cx: 20, cy: 40, r: 4.3, fill: '#1d4ed8' },
    { cx: 30, cy: 40, r: 4.3, fill: '#1d4ed8' },
  ],
};

type StickSpec = { x: number; y: number; h: number; fill: string; rot?: number };

const BAMBOO_LAYOUTS: Record<number, StickSpec[]> = {
  2: [
    { x: 20, y: 15, h: 14, fill: '#1d4ed8' },
    { x: 20, y: 37, h: 14, fill: '#15803d' },
  ],
  3: [
    { x: 20, y: 15, h: 13, fill: '#1d4ed8' },
    { x: 12, y: 37, h: 13, fill: '#15803d' },
    { x: 28, y: 37, h: 13, fill: '#15803d' },
  ],
  4: [
    { x: 12, y: 15, h: 13, fill: '#1d4ed8' },
    { x: 28, y: 15, h: 13, fill: '#15803d' },
    { x: 12, y: 37, h: 13, fill: '#15803d' },
    { x: 28, y: 37, h: 13, fill: '#1d4ed8' },
  ],
  5: [
    { x: 10, y: 15, h: 13, fill: '#15803d' },
    { x: 30, y: 15, h: 13, fill: '#1d4ed8' },
    { x: 20, y: 26, h: 13, fill: '#dc2626' },
    { x: 10, y: 37, h: 13, fill: '#1d4ed8' },
    { x: 30, y: 37, h: 13, fill: '#15803d' },
  ],
  6: [
    { x: 10, y: 15, h: 13, fill: '#15803d' },
    { x: 20, y: 15, h: 13, fill: '#15803d' },
    { x: 30, y: 15, h: 13, fill: '#15803d' },
    { x: 10, y: 37, h: 13, fill: '#1d4ed8' },
    { x: 20, y: 37, h: 13, fill: '#1d4ed8' },
    { x: 30, y: 37, h: 13, fill: '#1d4ed8' },
  ],
  7: [
    { x: 20, y: 10, h: 10, fill: '#dc2626' },
    { x: 10, y: 25, h: 11, fill: '#15803d' },
    { x: 20, y: 25, h: 11, fill: '#1d4ed8' },
    { x: 30, y: 25, h: 11, fill: '#15803d' },
    { x: 10, y: 40, h: 11, fill: '#15803d' },
    { x: 20, y: 40, h: 11, fill: '#1d4ed8' },
    { x: 30, y: 40, h: 11, fill: '#15803d' },
  ],
  8: [
    { x: 10, y: 14, h: 11, fill: '#15803d' },
    { x: 17, y: 14, h: 11, fill: '#15803d', rot: 22 },
    { x: 23, y: 14, h: 11, fill: '#15803d', rot: -22 },
    { x: 30, y: 14, h: 11, fill: '#15803d' },
    { x: 10, y: 38, h: 11, fill: '#1d4ed8' },
    { x: 17, y: 38, h: 11, fill: '#1d4ed8', rot: -22 },
    { x: 23, y: 38, h: 11, fill: '#1d4ed8', rot: 22 },
    { x: 30, y: 38, h: 11, fill: '#1d4ed8' },
  ],
  9: [
    { x: 10, y: 12, h: 10, fill: '#dc2626' },
    { x: 20, y: 12, h: 10, fill: '#1d4ed8' },
    { x: 30, y: 12, h: 10, fill: '#15803d' },
    { x: 10, y: 26, h: 10, fill: '#dc2626' },
    { x: 20, y: 26, h: 10, fill: '#1d4ed8' },
    { x: 30, y: 26, h: 10, fill: '#15803d' },
    { x: 10, y: 40, h: 10, fill: '#dc2626' },
    { x: 20, y: 40, h: 10, fill: '#1d4ed8' },
    { x: 30, y: 40, h: 10, fill: '#15803d' },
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
          x="3"
          y="3"
          width="34"
          height="46"
          rx="4"
          fill="none"
          stroke={accent}
          strokeWidth="1.2"
          strokeOpacity="0.35"
        />
        <text
          x="32"
          y="13"
          textAnchor="end"
          fontSize="9"
          fontWeight="800"
          fill={accent}
        >
          {meta.number}
        </text>
        <text
          x="20"
          y="36"
          textAnchor="middle"
          fontSize="21"
          fontWeight="800"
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
          y="22"
          textAnchor="middle"
          fontSize="17"
          fontWeight="900"
          fill="#1e293b"
          fontFamily="'Noto Serif SC', 'PingFang SC', 'Microsoft YaHei', serif"
        >
          {WAN_CHARS[rank]}
        </text>
        <text
          x="20"
          y="43"
          textAnchor="middle"
          fontSize="18"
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
              strokeWidth="1.3"
            />
            <circle cx={d.cx} cy={d.cy} r={d.r * 0.22} fill="#fffdf7" />
          </g>
        ))}
      </svg>
    );
  }

  if (suit === 's') {
    if (rank === 1) {
      // Stylized 1-Bamboo bird emblem
      return (
        <svg viewBox="0 0 40 52" className="h-full w-full" aria-hidden="true">
          <circle cx="20" cy="14" r="5" fill="#15803d" />
          <circle cx="21.5" cy="13" r="1.2" fill="#fffdf7" />
          <polygon points="25,13 30,15 25,16.5" fill="#dc2626" />
          <ellipse cx="20" cy="28" rx="9" ry="11" fill="#15803d" />
          <ellipse cx="20" cy="29" rx="5" ry="7" fill="#dc2626" opacity="0.85" />
          <path d="M12 36 L8 45 L16 42 Z" fill="#1d4ed8" />
          <path d="M28 36 L32 45 L24 42 Z" fill="#1d4ed8" />
          <path d="M17 39 L20 47 L23 39 Z" fill="#15803d" />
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
              x={s.x - 2.3}
              y={s.y - s.h / 2}
              width="4.6"
              height={s.h}
              rx="2.2"
              fill={s.fill}
            />
            <line
              x1={s.x - 2.3}
              y1={s.y}
              x2={s.x + 2.3}
              y2={s.y}
              stroke="#fffdf7"
              strokeWidth="1.2"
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
          y="35"
          textAnchor="middle"
          fontSize="24"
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
          y="36"
          textAnchor="middle"
          fontSize="25"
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
          y="35"
          textAnchor="middle"
          fontSize="24"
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
        x="7"
        y="8"
        width="26"
        height="36"
        rx="3"
        fill="none"
        stroke="#1d4ed8"
        strokeWidth="2.8"
      />
      <rect
        x="11"
        y="12"
        width="18"
        height="28"
        rx="1.5"
        fill="none"
        stroke="#1d4ed8"
        strokeWidth="1"
        strokeDasharray="2 2"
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
  freshDraw = false,
  disabled = false,
  showIndex = false,
  onClick,
  className = '',
}: {
  code?: VirtualTileCode;
  size?: MahjongTileSize;
  faceDown?: boolean;
  selected?: boolean;
  highlighted?: boolean;
  freshDraw?: boolean;
  disabled?: boolean;
  showIndex?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  const sizeCls = SIZE_CLASSES[size];

  if (faceDown || !code) {
    return (
      <div
        aria-hidden="true"
        className={`relative shrink-0 select-none border border-emerald-900/80 bg-gradient-to-b from-emerald-600 to-emerald-800 shadow-[0_2px_0_#064e3b] ${sizeCls} ${className}`}
      >
        <div className="absolute inset-[2px] rounded-[4px] border border-emerald-400/25" />
      </div>
    );
  }

  const interactive = Boolean(onClick) && !disabled;
  const Wrapper = interactive ? 'button' : 'div';
  const indexLabel = showIndex ? formatVirtualTileShortIndex(code) : null;

  return (
    <Wrapper
      type={interactive ? 'button' : undefined}
      onClick={interactive ? onClick : undefined}
      aria-label={formatVirtualTileShortIndex(code)}
      className={`relative inline-flex shrink-0 select-none items-center justify-center border bg-gradient-to-b from-[#fffdf7] via-[#faf6ec] to-[#efe8d5] transition-transform duration-150 ${sizeCls} ${
        selected
          ? '-translate-y-3 border-amber-400 ring-2 ring-amber-400 shadow-[0_6px_12px_rgba(0,0,0,0.4)]'
          : highlighted
          ? 'border-amber-400 ring-2 ring-amber-400/90 shadow-[0_3px_0_#b45309]'
          : 'border-[#d6ccb4] shadow-[0_2.5px_0_#0f5132,0_3px_5px_rgba(0,0,0,0.28)]'
      } ${interactive ? 'cursor-pointer hover:-translate-y-1.5 active:translate-y-0' : ''} ${
        freshDraw ? 'ml-2 sm:ml-3' : ''
      } ${disabled ? 'opacity-65' : ''} ${className}`}
    >
      <TileFaceSvg code={code} />
      {indexLabel && size !== 'xs' && (
        <span className="pointer-events-none absolute left-0.5 top-0.5 rounded bg-white/85 px-0.5 text-[8px] font-black leading-none text-slate-600">
          {indexLabel}
        </span>
      )}
    </Wrapper>
  );
});
