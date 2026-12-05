import { SPORT_META } from '../lib/sports';
import type { Sport } from '../types';

export function SportBadge({
  sport,
  compact = false,
}: {
  sport: Sport;
  compact?: boolean;
}) {
  const meta = SPORT_META[sport];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs'
      } ${meta.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      <span>{meta.label}</span>
    </span>
  );
}
