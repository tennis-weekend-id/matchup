import { CalendarDays, History, Trophy, User, Users } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useChatReads } from '../contexts/ChatReadsContext';

const NAV_ITEMS = [
  { to: '/', label: 'Meets', icon: CalendarDays, end: true },
  { to: '/history', label: 'History', icon: History, end: false },
  { to: '/players', label: 'Players', icon: Users, end: false },
  { to: '/leaderboard', label: 'Leaderboard', icon: Trophy, end: false },
  { to: '/profile', label: 'Profile', icon: User, end: false },
];

export function BottomNav() {
  const { unreadActiveCount, unreadHistoryCount } = useChatReads();

  return (
    <nav
      aria-label="Primary navigation"
      className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => {
          const hasUnreadDot =
            (to === '/' && unreadActiveCount > 0) ||
            (to === '/history' && unreadHistoryCount > 0);

          return (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[10px] font-semibold transition ${
                  isActive
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className="relative inline-flex">
                    <Icon
                      className={`h-5 w-5 ${
                        isActive ? 'stroke-[2.4]' : 'stroke-[1.9]'
                      }`}
                    />
                    {hasUnreadDot && (
                      <span
                        aria-label="Unread chat messages"
                        className="absolute -right-1 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-rose-500 dark:border-slate-900"
                      />
                    )}
                  </span>
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
