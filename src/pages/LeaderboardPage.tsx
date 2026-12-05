import { useEffect, useMemo, useState } from 'react';
import { Award, Filter } from 'lucide-react';
import { LeaderboardTable } from '../components/LeaderboardTable';
import { buildGuestLinkMap } from '../lib/guestIdentity';
import { computeLeaderboard } from '../lib/leaderboard';
import { subscribeCompletedMatches } from '../lib/matchService';
import { subscribeMeets } from '../lib/meetService';
import {
  subscribeGuests,
  subscribeRegisteredUsers,
} from '../lib/playerService';
import { SPORTS, SPORT_META } from '../lib/sports';
import type { GuestPlayer, Match, Meet, Sport, UserProfile } from '../types';

export function LeaderboardPage() {
  const [matches, setMatches] = useState<Match[]>([]);
  const [meets, setMeets] = useState<Meet[]>([]);
  const [guests, setGuests] = useState<GuestPlayer[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [sportFilter, setSportFilter] = useState<Sport | 'all'>('all');
  const [scope, setScope] = useState<'overall' | 'meet'>('overall');
  const [selectedMeetId, setSelectedMeetId] = useState<string>('');
  const [includeGuests, setIncludeGuests] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubMatches = subscribeCompletedMatches(
      (list) => {
        setMatches(list);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );
    const unsubMeets = subscribeMeets((list) => {
      setMeets(list);
      if (list.length > 0) {
        setSelectedMeetId((prev) => prev || list[0].id);
      }
    });
    const unsubGuests = subscribeGuests(setGuests, () => {});
    const unsubUsers = subscribeRegisteredUsers(setUsers, () => {});
    return () => {
      unsubMatches();
      unsubMeets();
      unsubGuests();
      unsubUsers();
    };
  }, []);

  const guestLinks = useMemo(
    () => buildGuestLinkMap(guests, users),
    [guests, users]
  );

  const scopedMatches = useMemo(() => {
    if (scope === 'meet' && selectedMeetId) {
      return matches.filter((m) => m.meetId === selectedMeetId);
    }
    return matches;
  }, [matches, scope, selectedMeetId]);

  const rows = useMemo(
    () =>
      computeLeaderboard(scopedMatches, sportFilter, {
        includeWalkInGuests: includeGuests,
        guestLinks,
      }),
    [scopedMatches, sportFilter, includeGuests, guestLinks]
  );

  const completedCount = useMemo(() => {
    if (sportFilter === 'all') return scopedMatches.length;
    return scopedMatches.filter((m) => m.sport === sportFilter).length;
  }, [scopedMatches, sportFilter]);

  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 pb-24 pt-4">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-black tracking-tight text-slate-900">
            Leaderboard
          </h1>
          <p className="text-xs text-slate-500">
            Ranked by Win Rate % → Wins → Differential (+/-)
          </p>
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
          <Award className="h-5 w-5" />
        </div>
      </header>

      {/* Overall vs Meet Scope Toggle */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-200/70 p-1">
        <button
          type="button"
          onClick={() => setScope('overall')}
          className={`min-h-[40px] rounded-xl text-xs font-bold transition ${
            scope === 'overall'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-600'
          }`}
        >
          Overall Rankings
        </button>
        <button
          type="button"
          onClick={() => setScope('meet')}
          className={`min-h-[40px] rounded-xl text-xs font-bold transition ${
            scope === 'meet'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-600'
          }`}
        >
          Meet Leaderboard
        </button>
      </div>

      {scope === 'meet' && (
        <div>
          <label className="text-xs font-semibold text-slate-600">
            Select Meet
          </label>
          <select
            value={selectedMeetId}
            onChange={(e) => setSelectedMeetId(e.target.value)}
            className="mt-1 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900"
          >
            {meets.length === 0 ? (
              <option value="">No meets available</option>
            ) : (
              meets.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} ({m.date})
                </option>
              ))
            )}
          </select>
        </div>
      )}

      {/* Sport Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSportFilter('all')}
          className={`min-h-[38px] shrink-0 rounded-full border px-3.5 text-xs font-bold transition ${
            sportFilter === 'all'
              ? 'border-slate-900 bg-slate-900 text-white'
              : 'border-slate-200 bg-white text-slate-600'
          }`}
        >
          All Sports
        </button>
        {SPORTS.map((s) => {
          const meta = SPORT_META[s];
          const active = sportFilter === s;
          return (
            <button
              key={s}
              type="button"
              onClick={() => setSportFilter(s)}
              className={`min-h-[38px] shrink-0 rounded-full border px-3.5 text-xs font-bold transition ${
                active
                  ? meta.activePillClass
                  : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              {meta.label}
            </button>
          );
        })}
      </div>

      {/* Summary & Guest Filter */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
        <div className="font-semibold text-slate-600">
          {rows.length} players · {completedCount} completed matches
        </div>
        <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
          <Filter className="h-3.5 w-3.5 text-slate-400" />
          <input
            type="checkbox"
            checked={includeGuests}
            onChange={(e) => setIncludeGuests(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-emerald-600"
          />
          Walk-in Guests
        </label>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 animate-pulse rounded-2xl bg-white" />
      ) : (
        <LeaderboardTable
          rows={rows}
          showSportBadge={sportFilter === 'all'}
          emptyMessage="No completed matches for this filter yet."
        />
      )}
    </div>
  );
}
