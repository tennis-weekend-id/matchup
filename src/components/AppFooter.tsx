import { formatAppVersion } from '../lib/version';
import { BrandLogo } from './BrandLogo';

/**
 * Shared club brand and app version footer displayed on auth and profile screens.
 */
export function AppFooter({
  showLogo = true,
  className = '',
}: {
  showLogo?: boolean;
  className?: string;
}) {
  return (
    <footer
      className={`flex items-center justify-center gap-2 text-xs font-semibold text-slate-400 dark:text-slate-500 ${className}`}
    >
      {showLogo && <BrandLogo size="xs" />}
      <span>MatchUp · by Tennis Weekend</span>
      <span className="rounded-full bg-slate-200/70 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
        {formatAppVersion()}
      </span>
    </footer>
  );
}
