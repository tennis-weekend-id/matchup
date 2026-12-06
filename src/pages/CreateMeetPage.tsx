import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Calendar, Clock, Sparkles, Users } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { RegisteredUserPicker } from '../components/RegisteredUserPicker';
import { VenueField } from '../components/VenueField';
import { useAuth } from '../contexts/AuthContext';
import { createMeet, type ParticipantInput } from '../lib/meetService';
import { subscribeRegisteredUsers } from '../lib/playerService';
import {
  DURATION_HOURS,
  SPORTS,
  SPORT_META,
  WHOLE_HOURS,
  formatTimeRange,
  getDefaultPresetForSport,
  getPresetsForSport,
} from '../lib/sports';
import { findVenueByName, usesVenueDropdown } from '../lib/venues';
import type { ScoringPresetId, Sport, UserProfile } from '../types';

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function CreateMeetPage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();

  const [title, setTitle] = useState('');
  const [clubName, setClubName] = useState('');
  const [sport, setSport] = useState<Sport>('tennis');
  const [scoringPresetId, setScoringPresetId] = useState<ScoringPresetId>(
    getDefaultPresetForSport('tennis')
  );
  const [padelGoldenPoint, setPadelGoldenPoint] = useState(true);
  const [padelTiebreak, setPadelTiebreak] = useState(true);
  const [padelTargetPoints, setPadelTargetPoints] = useState(24);
  const [date, setDate] = useState(todayIsoDate);
  const [startHour, setStartHour] = useState<number>(19);
  const [durationHours, setDurationHours] = useState<1 | 2 | 3 | 4>(2);
  const [maxPlayers, setMaxPlayers] = useState<number>(8);
  const [autoJoinHost, setAutoJoinHost] = useState(true);
  const [registeredUsers, setRegisteredUsers] = useState<UserProfile[]>([]);
  const [initialParticipants, setInitialParticipants] = useState<
    ParticipantInput[]
  >([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return subscribeRegisteredUsers(setRegisteredUsers, () => {});
  }, []);

  const presets = getPresetsForSport(sport);
  const padelMeta = SPORT_META.padel;

  const hostExcludeSet = useMemo(
    () => (user?.uid ? new Set([user.uid]) : new Set<string>()),
    [user?.uid]
  );

  function handleSportChange(nextSport: Sport) {
    setSport(nextSport);
    setScoringPresetId(getDefaultPresetForSport(nextSport));
    if (usesVenueDropdown(nextSport) && !findVenueByName(nextSport, clubName)) {
      setClubName('');
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user || !profile) return;

    setSubmitting(true);
    setError(null);
    try {
      const meetId = await createMeet(
        {
          title,
          clubName,
          sport,
          scoringPresetId,
          padelGoldenPoint,
          padelTiebreak,
          padelTargetPoints,
          date,
          startHour,
          durationHours,
          maxPlayers,
          autoJoinHost,
          initialParticipants,
        },
        { uid: user.uid, displayName: profile.displayName }
      );
      navigate(`/meets/${meetId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create meet.');
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 pb-24 pt-4">
      <header>
        <h1 className="text-xl font-black tracking-tight text-slate-900">
          Create a Meet
        </h1>
        <p className="text-xs text-slate-500">
          Whole-hour scheduling with sport-specific scoring presets
        </p>
      </header>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Sport Selector */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Sport
          </label>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {SPORTS.map((s) => {
              const meta = SPORT_META[s];
              const active = sport === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleSportChange(s)}
                  className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl border px-2 py-2 text-xs font-bold transition ${
                    active
                      ? meta.activePillClass
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Meet Info */}
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div>
            <label
              htmlFor="create-meet-title"
              className="text-xs font-semibold text-slate-700"
            >
              Meet Title
            </label>
            <input
              id="create-meet-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Friday Night Rally"
              className="mt-1 h-11 w-full rounded-xl border border-slate-300 px-3 text-sm font-medium focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
            />
          </div>

          <VenueField
            sport={sport}
            value={clubName}
            onChange={setClubName}
            idPrefix="create-venue"
          />
        </section>

        {/* Strict Whole-Hour Schedule */}
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
            <Clock className="h-3.5 w-3.5" />
            Date &amp; Time (Whole Hours Only)
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="flex items-center gap-1 text-xs font-semibold text-slate-700">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                Date
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              />
            </div>

            <div>
              <label
                htmlFor="start-hour-select"
                className="text-xs font-semibold text-slate-700"
              >
                Start Time (24h)
              </label>
              <select
                id="start-hour-select"
                value={startHour}
                onChange={(e) => setStartHour(Number(e.target.value))}
                className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              >
                {WHOLE_HOURS.map((h) => (
                  <option key={h.value} value={h.value}>
                    {h.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">
              Duration (Whole Hours)
            </label>
            <div className="mt-1.5 grid grid-cols-4 gap-2">
              {DURATION_HOURS.map((hrs) => (
                <button
                  key={hrs}
                  type="button"
                  onClick={() => setDurationHours(hrs)}
                  className={`min-h-[44px] rounded-xl border text-sm font-bold transition ${
                    durationHours === hrs
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {hrs}h
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] font-medium text-emerald-700">
              Scheduled slot: {formatTimeRange(startHour, durationHours)}
            </p>
          </div>
        </section>

        {/* Scoring Preset */}
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Scoring Preset
          </div>
          <div className="space-y-2">
            {presets.map((p) => {
              const selected = scoringPresetId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setScoringPresetId(p.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    selected
                      ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="text-sm font-bold text-slate-900">
                    {p.label}
                  </div>
                  <div className="text-xs text-slate-500">{p.description}</div>
                </button>
              );
            })}
          </div>

          {sport === 'padel' && (
            <div className={`space-y-2 rounded-xl p-3 ${padelMeta.softSurfaceClass}`}>
              {scoringPresetId === 'pad_americano' ? (
                <div>
                  <label className="text-xs font-semibold text-slate-700">
                    Points Target per Match
                  </label>
                  <div className="mt-1.5 grid grid-cols-4 gap-2">
                    {[16, 21, 24, 32].map((pts) => (
                      <button
                        key={pts}
                        type="button"
                        onClick={() => setPadelTargetPoints(pts)}
                        className={`min-h-[40px] rounded-lg border text-xs font-bold ${
                          padelTargetPoints === pts
                            ? padelMeta.activeOptionClass
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {pts} pts
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-4 text-xs font-semibold text-slate-700">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={padelGoldenPoint}
                      onChange={(e) => setPadelGoldenPoint(e.target.checked)}
                      className={`h-4 w-4 rounded border-slate-300 ${padelMeta.checkboxClass}`}
                    />
                    Golden Point
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={padelTiebreak}
                      onChange={(e) => setPadelTiebreak(e.target.checked)}
                      className={`h-4 w-4 rounded border-slate-300 ${padelMeta.checkboxClass}`}
                    />
                    Tiebreak at 6-6
                  </label>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Capacity */}
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              <Users className="h-3.5 w-3.5" />
              Max Players
            </label>
            <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
              {maxPlayers} Players
            </span>
          </div>
          <input
            type="range"
            min={2}
            max={32}
            value={maxPlayers}
            onChange={(e) => setMaxPlayers(Number(e.target.value))}
            className="h-2 w-full cursor-pointer accent-emerald-600"
          />
          <div className="flex justify-between text-[11px] text-slate-400">
            <span>2 (1v1)</span>
            <span>8</span>
            <span>16</span>
            <span>32</span>
          </div>

          <label className="flex items-center gap-2.5 pt-1 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={autoJoinHost}
              onChange={(e) => setAutoJoinHost(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-emerald-600"
            />
            Add me to the player roster automatically
          </label>
        </section>

        {/* Pre-Add Registered Players */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <RegisteredUserPicker
            mode="select"
            users={registeredUsers}
            excludeIds={hostExcludeSet}
            selected={initialParticipants}
            onChange={setInitialParticipants}
            maxPlayers={maxPlayers}
            baseParticipantCount={autoJoinHost ? 1 : 0}
            title="Add Registered Players (Optional)"
            subtitle="Add registered users straight to the roster without them needing to join."
          />
        </section>

        {error && (
          <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
        >
          <Sparkles className="h-4 w-4" />
          {submitting ? 'Creating Meet...' : 'Publish Meet'}
        </button>
      </form>
    </div>
  );
}
