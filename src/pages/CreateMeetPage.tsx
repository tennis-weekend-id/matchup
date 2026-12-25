import { useEffect, useMemo, useRef, useState, type SubmitEvent } from 'react';
import { Calendar, Clock, CopyPlus, Gamepad2, Sparkles, X } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CourtBookingsField } from '../components/CourtBookingsField';
import { MahjongConfigFields } from '../components/mahjong/MahjongConfigFields';
import { MaxPlayersSlider } from '../components/MaxPlayersSlider';
import { RegisteredUserPicker } from '../components/RegisteredUserPicker';
import { VenueField } from '../components/VenueField';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import {
  getDefaultMahjongConfig,
  getHotWeekStatus,
  getScheduledMahjongConfig,
  getUncappedMaxCap,
  getVariantFromPresetId,
  resolveMeetMahjongConfig,
} from '../lib/mahjong';
import { createMeet, type ParticipantInput } from '../lib/meetService';
import {
  buildGmt7StartsAtMs,
  formatIsoDateInGmt7,
} from '../lib/meetStatus';
import {
  notifyPushEvent,
  resolveNotificationRecipientUids,
} from '../lib/pushService';
import {
  DEFAULT_TIMEZONE_LABEL,
  DURATION_HOURS,
  SPORTS,
  SPORT_META,
  WHOLE_HOURS,
  deriveMeetScheduleFromCourtBookings,
  formatTimeRange,
  getDefaultPreferredSport,
  getDefaultPresetForSport,
  getPresetsForSport,
} from '../lib/sports';
import { findVenueByName, usesVenueDropdown } from '../lib/venues';
import type {
  CloneMeetTemplate,
  CourtBooking,
  MahjongConfig,
  ScoringPresetId,
  Sport,
} from '../types';

function computeNextWeekOrTodayIsoDate(sourceDate: string): string {
  const today = formatIsoDateInGmt7();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sourceDate)) return today;
  const plus7Ms = buildGmt7StartsAtMs(sourceDate, 12) + 7 * 24 * 60 * 60 * 1000;
  const candidate = formatIsoDateInGmt7(plus7Ms);
  return candidate >= today ? candidate : today;
}

export function CreateMeetPage() {
  const { user, profile } = useAuth();
  const { users: registeredUsers, guestLinks } = useAppData();
  const navigate = useNavigate();
  const location = useLocation();
  const cloneFrom = (location.state as { cloneFrom?: CloneMeetTemplate } | null)
    ?.cloneFrom;

  const initialSport: Sport =
    cloneFrom?.sport ?? getDefaultPreferredSport(profile?.preferredSports);
  const sportTouchedRef = useRef(Boolean(cloneFrom));

  const [title, setTitle] = useState(cloneFrom?.title ?? '');
  const [clubName, setClubName] = useState(cloneFrom?.clubName ?? '');
  const [sport, setSport] = useState<Sport>(initialSport);
  const [scoringPresetId, setScoringPresetId] = useState<ScoringPresetId>(
    cloneFrom?.scoringPresetId ?? getDefaultPresetForSport(initialSport)
  );
  const [padelGoldenPoint, setPadelGoldenPoint] = useState(
    cloneFrom?.padelGoldenPoint ?? true
  );
  const [padelTiebreak, setPadelTiebreak] = useState(
    cloneFrom?.padelTiebreak ?? true
  );
  const [padelTargetPoints, setPadelTargetPoints] = useState(
    cloneFrom?.padelTargetPoints ?? 24
  );
  const [date, setDate] = useState(() =>
    cloneFrom ? computeNextWeekOrTodayIsoDate(cloneFrom.date) : formatIsoDateInGmt7()
  );
  const [mahjongConfig, setMahjongConfig] = useState<MahjongConfig>(() => {
    const initialDate = cloneFrom
      ? computeNextWeekOrTodayIsoDate(cloneFrom.date)
      : formatIsoDateInGmt7();
    if (cloneFrom?.mahjongConfig) {
      return resolveMeetMahjongConfig(
        cloneFrom.scoringPresetId ?? 'mj_singapore',
        cloneFrom.mahjongConfig
      );
    }
    return getScheduledMahjongConfig(
      getVariantFromPresetId(cloneFrom?.scoringPresetId ?? 'mj_singapore'),
      initialDate
    ).config;
  });
  const capManuallyEditedRef = useRef(Boolean(cloneFrom?.mahjongConfig));
  const [startHour, setStartHour] = useState<number>(
    cloneFrom?.startHour ?? 19
  );
  const [durationHours, setDurationHours] = useState<1 | 2 | 3 | 4>(
    cloneFrom?.durationHours ?? 2
  );
  const [courtBookings, setCourtBookings] = useState<CourtBooking[]>(
    () =>
      cloneFrom?.courtBookings?.map((cb, idx) => ({
        ...cb,
        id: `cb-clone-${Date.now()}-${idx}`,
      })) ?? []
  );
  const [maxPlayers, setMaxPlayers] = useState<number>(
    cloneFrom?.maxPlayers ?? 8
  );
  const [autoJoinHost, setAutoJoinHost] = useState(true);
  const [initialParticipants, setInitialParticipants] = useState<
    ParticipantInput[]
  >(() =>
    cloneFrom
      ? cloneFrom.participants.filter(
          (p) => !p.isGuestWalkIn && p.id !== user?.uid
        )
      : []
  );
  const [clonedGuests, setClonedGuests] = useState<ParticipantInput[]>(() =>
    cloneFrom ? cloneFrom.participants.filter((p) => p.isGuestWalkIn) : []
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const preferred = getDefaultPreferredSport(profile?.preferredSports);
    if (!sportTouchedRef.current) {
      setSport(preferred);
      setScoringPresetId(getDefaultPresetForSport(preferred));
    }
  }, [profile?.preferredSports]);

  const presets = getPresetsForSport(sport);
  const padelMeta = SPORT_META.padel;
  const hotWeek = useMemo(() => getHotWeekStatus(date), [date]);

  useEffect(() => {
    if (sport !== 'mahjong' || capManuallyEditedRef.current) return;
    const expectedCap = hotWeek.isHotWeek
      ? getUncappedMaxCap(mahjongConfig.variant)
      : getDefaultMahjongConfig(mahjongConfig.variant).maxCap;
    if (mahjongConfig.maxCap !== expectedCap) {
      setMahjongConfig((prev) => ({ ...prev, maxCap: expectedCap }));
    }
  }, [sport, hotWeek.isHotWeek, mahjongConfig.variant, mahjongConfig.maxCap]);

  function handleMahjongConfigChange(next: MahjongConfig) {
    if (next.maxCap !== mahjongConfig.maxCap) {
      capManuallyEditedRef.current = true;
    }
    setMahjongConfig(next);
  }

  const hostExcludeSet = useMemo(
    () => (user?.uid ? new Set([user.uid]) : new Set<string>()),
    [user?.uid]
  );

  function handleSportChange(nextSport: Sport) {
    sportTouchedRef.current = true;
    setSport(nextSport);
    const nextPreset = getDefaultPresetForSport(nextSport);
    setScoringPresetId(nextPreset);
    if (nextSport === 'mahjong') {
      setMaxPlayers(Math.min(32, Math.max(4, courtBookings.length * 4)));
      capManuallyEditedRef.current = false;
      setMahjongConfig(
        getScheduledMahjongConfig(getVariantFromPresetId(nextPreset), date)
          .config
      );
    } else if (sport === 'mahjong' && maxPlayers === 4) {
      setMaxPlayers(8);
    }
    if (usesVenueDropdown(nextSport) && !findVenueByName(nextSport, clubName)) {
      setClubName('');
    }
  }

  function handlePresetChange(nextPreset: ScoringPresetId) {
    setScoringPresetId(nextPreset);
    if (sport === 'mahjong') {
      const nextVariant = getVariantFromPresetId(nextPreset);
      if (mahjongConfig.variant !== nextVariant) {
        capManuallyEditedRef.current = false;
        const defaults = getScheduledMahjongConfig(nextVariant, date).config;
        setMahjongConfig({
          ...defaults,
          startingScore: mahjongConfig.startingScore,
          pointMultiplier: mahjongConfig.pointMultiplier,
          drawRule: nextVariant === 'mcr' ? 'rotate' : mahjongConfig.drawRule,
          // Preserve Chicken Hand mode if host explicitly selected 0 min
          minScore: mahjongConfig.minScore === 0 ? 0 : defaults.minScore,
        });
      }
    }
  }

  function handleCourtBookingsChange(nextBookings: CourtBooking[]) {
    if (sport === 'mahjong' && nextBookings.length !== courtBookings.length) {
      setMaxPlayers(Math.min(32, Math.max(4, nextBookings.length * 4)));
    }
    setCourtBookings(nextBookings);
    const derived = deriveMeetScheduleFromCourtBookings(nextBookings);
    if (derived) {
      setStartHour(derived.startHour);
      setDurationHours(derived.durationHours);
    }
  }

  async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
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
          ...(sport === 'mahjong' ? { mahjongConfig } : {}),
          date,
          startHour,
          durationHours,
          maxPlayers,
          courtBookings,
          autoJoinHost,
          initialParticipants: [...initialParticipants, ...clonedGuests],
        },
        { uid: user.uid, displayName: profile.displayName }
      );
      const initialIds = [
        ...(autoJoinHost ? [user.uid] : []),
        ...initialParticipants.map((p) => p.id),
        ...clonedGuests.map((p) => p.id),
      ];
      void notifyPushEvent({
        type: 'meet_created',
        hostName: profile.displayName,
        meet: {
          meetId,
          title: title.trim(),
          clubName: clubName.trim(),
          sport,
          date,
          startHour,
          durationHours,
          startsAtMs: buildGmt7StartsAtMs(date, startHour),
          status: 'upcoming',
          hostId: user.uid,
          participantUids: resolveNotificationRecipientUids(
            [user.uid, ...initialIds],
            guestLinks
          ),
        },
      });
      navigate(`/meets/${meetId}`, { state: { justCreated: true } });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create meet.');
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 pb-24 pt-4">
      <header>
        <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-slate-100">
          {cloneFrom ? 'Clone Meet' : 'Create a Meet'}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {cloneFrom
            ? `Cloned from "${cloneFrom.title}" · Date shifted forward automatically`
            : 'Whole-hour scheduling with sport-specific scoring presets'}
        </p>
      </header>

      {cloneFrom && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200">
          <CopyPlus className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            Review date, court times, and roster below before publishing.
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Sport Selector */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Sport
          </label>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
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
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Direct Virtual Mahjong Shortcut (No Meet Needed) */}
        {sport === 'mahjong' && (
          <Link
            to="/mahjong/virtual"
            className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-3 text-emerald-950 transition hover:bg-emerald-100/80 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-100 dark:hover:bg-emerald-950/80"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-2xs">
                <Gamepad2 className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-black">
                  Playing Online? Skip Creating a Meet
                </p>
                <p className="truncate text-[11px] text-emerald-800/90 dark:text-emerald-300/90">
                  Open Virtual Mahjong directly — ranked 4-player games auto-save
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-[11px] font-extrabold text-white">
              Open →
            </span>
          </Link>
        )}

        {/* Meet Info */}
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div>
            <label
              htmlFor="create-meet-title"
              className="text-xs font-semibold text-slate-700 dark:text-slate-300"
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
              className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-emerald-900/60"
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
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Clock className="h-3.5 w-3.5" />
            Date &amp; Time (Whole Hours Only)
          </div>

          <div className="grid grid-cols-1 gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="create-meet-date"
                className="flex items-center gap-1 text-xs font-semibold leading-4 text-slate-700 dark:text-slate-300"
              >
                <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                <span>Date</span>
              </label>
              <input
                id="create-meet-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="block h-11 w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-emerald-900/60"
              />
            </div>

            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="start-hour-select"
                className="flex items-center gap-1 text-xs font-semibold leading-4 text-slate-700 dark:text-slate-300"
              >
                <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                <span>Start Time (24h · {DEFAULT_TIMEZONE_LABEL})</span>
              </label>
              <select
                id="start-hour-select"
                value={startHour}
                onChange={(e) => setStartHour(Number(e.target.value))}
                className="block h-11 w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-emerald-900/60"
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
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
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
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {hrs}h
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              Scheduled slot: {formatTimeRange(startHour, durationHours)}
            </p>
          </div>

          <CourtBookingsField
            sport={sport}
            meetStartHour={startHour}
            meetDurationHours={durationHours}
            bookings={courtBookings}
            onChange={handleCourtBookingsChange}
            disabled={submitting}
            idPrefix="create-court-bookings"
          />
        </section>

        {/* Scoring Preset */}
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Scoring Preset
          </div>
          <div className="space-y-2">
            {presets.map((p) => {
              const selected = scoringPresetId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handlePresetChange(p.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    selected
                      ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500 dark:bg-emerald-950/50'
                      : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {p.label}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{p.description}</div>
                </button>
              );
            })}
          </div>

          {sport === 'padel' && (
            <div className={`space-y-2 rounded-xl p-3 ${padelMeta.softSurfaceClass}`}>
              {scoringPresetId === 'pad_americano' ? (
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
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
                            : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {pts} pts
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-4 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={padelGoldenPoint}
                      onChange={(e) => setPadelGoldenPoint(e.target.checked)}
                      className={`h-4 w-4 rounded border-slate-300 dark:border-slate-600 ${padelMeta.checkboxClass}`}
                    />
                    Golden Point
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={padelTiebreak}
                      onChange={(e) => setPadelTiebreak(e.target.checked)}
                      className={`h-4 w-4 rounded border-slate-300 dark:border-slate-600 ${padelMeta.checkboxClass}`}
                    />
                    Tiebreak at 6-6
                  </label>
                </div>
              )}
            </div>
          )}
          {sport === 'mahjong' && (
            <MahjongConfigFields
              config={mahjongConfig}
              onChange={handleMahjongConfigChange}
              disabled={submitting}
              hotWeek={hotWeek}
            />
          )}
        </section>
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <MaxPlayersSlider
            id="create-max-players"
            value={maxPlayers}
            onChange={setMaxPlayers}
          />

          <label className="flex items-center gap-2.5 pt-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={autoJoinHost}
              onChange={(e) => setAutoJoinHost(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-emerald-600 dark:border-slate-600"
            />
            Add me to the player roster automatically
          </label>
        </section>

        {/* Pre-Add Registered Players */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <RegisteredUserPicker
            mode="select"
            users={registeredUsers}
            excludeIds={hostExcludeSet}
            selected={initialParticipants}
            onChange={setInitialParticipants}
            maxPlayers={maxPlayers}
            baseParticipantCount={(autoJoinHost ? 1 : 0) + clonedGuests.length}
            title="Add Registered Players (Optional)"
            subtitle="Add registered users straight to the roster without them needing to join."
          />

          {clonedGuests.length > 0 && (
            <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <span>Cloned Walk-in Guests ({clonedGuests.length})</span>
                <button
                  type="button"
                  onClick={() => setClonedGuests([])}
                  className="text-[11px] font-semibold normal-case text-rose-600 hover:text-rose-700 dark:text-rose-400"
                >
                  Clear guests
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {clonedGuests.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() =>
                      setClonedGuests((prev) =>
                        prev.filter((item) => item.id !== g.id)
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-200 dark:bg-amber-950/70 dark:text-amber-300"
                  >
                    <span>{g.displayName}</span>
                    <X className="h-3 w-3" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {error && (
          <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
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
