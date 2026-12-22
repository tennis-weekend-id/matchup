import { useDialogA11y } from '../hooks/useDialogA11y';
import { useMemo, useState, type SubmitEvent } from 'react';
import { Calendar, Clock, Save, X } from 'lucide-react';
import { CourtBookingsField } from './CourtBookingsField';
import { MahjongConfigFields } from './mahjong/MahjongConfigFields';
import { MaxPlayersSlider } from './MaxPlayersSlider';
import { RegisteredUserPicker } from './RegisteredUserPicker';
import { VenueField } from './VenueField';
import {
  getDefaultMahjongConfig,
  getVariantFromPresetId,
  resolveMeetMahjongConfig,
} from '../lib/mahjong';
import {
  addParticipantsToMeet,
  updateMeet,
  type ParticipantInput,
} from '../lib/meetService';
import { buildGmt7StartsAtMs } from '../lib/meetStatus';
import {
  notifyPushEvent,
  resolveNotificationRecipientUids,
} from '../lib/pushService';
import { useAppData } from '../contexts/AppDataContext';
import {
  DEFAULT_TIMEZONE_LABEL,
  DURATION_HOURS,
  SPORTS,
  SPORT_META,
  WHOLE_HOURS,
  deriveMeetScheduleFromCourtBookings,
  formatTimeRange,
  getDefaultPresetForSport,
  getPresetsForSport,
  getScoringPreset,
} from '../lib/sports';
import { findVenueByName, usesVenueDropdown } from '../lib/venues';
import type {
  CourtBooking,
  MahjongConfig,
  Meet,
  ScoringPresetId,
  Sport,
  UserProfile,
} from '../types';

export function EditMeetModal({
  meet,
  matchCount,
  scheduledMatchCount,
  registeredUsers,
  onClose,
  onSaved,
}: {
  meet: Meet;
  matchCount: number;
  scheduledMatchCount: number;
  registeredUsers: UserProfile[];
  onClose: () => void;
  onSaved?: (message: string) => void;
}) {
  const [sport, setSport] = useState<Sport>(meet.sport);
  const [title, setTitle] = useState(meet.title);
  const [clubName, setClubName] = useState(meet.clubName);
  const [scoringPresetId, setScoringPresetId] = useState<ScoringPresetId>(
    meet.scoringPresetId
  );
  const [padelGoldenPoint, setPadelGoldenPoint] = useState<boolean>(
    meet.padelGoldenPoint ?? true
  );
  const [padelTiebreak, setPadelTiebreak] = useState<boolean>(
    meet.padelTiebreak ?? true
  );
  const [padelTargetPoints, setPadelTargetPoints] = useState<number>(
    meet.padelTargetPoints ?? 24
  );
  const [mahjongConfig, setMahjongConfig] = useState<MahjongConfig>(() =>
    resolveMeetMahjongConfig(meet.scoringPresetId, meet.mahjongConfig)
  );
  const [date, setDate] = useState(meet.date);
  const [startHour, setStartHour] = useState<number>(meet.startHour);
  const [durationHours, setDurationHours] = useState<1 | 2 | 3 | 4>(
    meet.durationHours
  );
  const [courtBookings, setCourtBookings] = useState<CourtBooking[]>(
    meet.courtBookings ?? []
  );
  const [maxPlayers, setMaxPlayers] = useState<number>(meet.maxPlayers);
  const [playersToAdd, setPlayersToAdd] = useState<ParticipantInput[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { guestLinks } = useAppData();
  const { ref: dialogRef, dialogProps } = useDialogA11y(onClose, { disableClose: saving });


  const sportLocked = matchCount > 0;
  const presets = getPresetsForSport(sport);
  const activeLegacyPreset = !presets.some((p) => p.id === scoringPresetId)
    ? getScoringPreset(scoringPresetId)
    : undefined;
  const padelMeta = SPORT_META.padel;

  const existingParticipantIds = useMemo(
    () => new Set((meet.participants ?? []).map((p) => p.id)),
    [meet.participants]
  );

  const currentTotalParticipants = (meet.participants ?? []).length;
  const projectedTotalParticipants =
    currentTotalParticipants + playersToAdd.length;
  const projectedWaitlist = Math.max(0, projectedTotalParticipants - maxPlayers);

  function handleSportChange(nextSport: Sport) {
    if (sportLocked) return;
    setSport(nextSport);
    const nextPreset = getDefaultPresetForSport(nextSport);
    setScoringPresetId(nextPreset);
    if (nextSport === 'mahjong') {
      setMahjongConfig(getDefaultMahjongConfig(getVariantFromPresetId(nextPreset)));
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
        const defaults = getDefaultMahjongConfig(nextVariant);
        setMahjongConfig({
          ...defaults,
          startingScore: mahjongConfig.startingScore,
          pointMultiplier: mahjongConfig.pointMultiplier,
          drawRule: nextVariant === 'mcr' ? 'rotate' : mahjongConfig.drawRule,
          minScore: mahjongConfig.minScore === 0 ? 0 : defaults.minScore,
        });
      }
    }
  }

  function handleCourtBookingsChange(nextBookings: CourtBooking[]) {
    if (sport === 'mahjong' && nextBookings.length > courtBookings.length) {
      setMaxPlayers((prev) =>
        Math.min(32, Math.max(prev, nextBookings.length * 4))
      );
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
    setSaving(true);
    setError(null);

    try {
      const presetChanged = scoringPresetId !== meet.scoringPresetId;
      await updateMeet(
        meet.id,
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
        },
        { syncScheduledMatches: presetChanged && scheduledMatchCount > 0 }
      );

      let addedCount = 0;
      if (playersToAdd.length > 0) {
        const res = await addParticipantsToMeet(meet.id, playersToAdd);
        addedCount = res.addedCount;
      }

      const scheduleChanged =
        date !== meet.date ||
        startHour !== meet.startHour ||
        durationHours !== meet.durationHours;
      const venueChanged = clubName.trim() !== meet.clubName.trim();
      const courtsChanged =
        JSON.stringify(courtBookings) !==
        JSON.stringify(meet.courtBookings ?? []);
      const shouldNotify = scheduleChanged || venueChanged || courtsChanged;

      const changeParts: string[] = [];
      if (scheduleChanged) {
        changeParts.push(`${date} · ${formatTimeRange(startHour, durationHours)}`);
      }
      if (venueChanged) {
        changeParts.push(clubName.trim());
      }
      if (courtsChanged && !scheduleChanged) {
        changeParts.push('court bookings updated');
      }

      const allParticipantIds = [
        meet.hostId,
        ...(meet.coHostIds ?? []),
        ...(meet.participants ?? []).map((p) => p.id),
        ...playersToAdd.map((p) => p.id),
      ];

      void notifyPushEvent({
        type: 'meet_updated',
        notifyParticipants: shouldNotify,
        changeSummary: changeParts.join(' · ') || undefined,
        meet: {
          meetId: meet.id,
          title: title.trim(),
          clubName: clubName.trim(),
          sport,
          date,
          startHour,
          durationHours,
          startsAtMs: buildGmt7StartsAtMs(date, startHour),
          status: meet.status,
          hostId: meet.hostId,
          participantUids: resolveNotificationRecipientUids(
            allParticipantIds,
            guestLinks
          ),
        },
      });

      onSaved?.(
        addedCount > 0
          ? `Meet updated and added ${addedCount} registered player${
              addedCount === 1 ? '' : 's'
            }.`
          : 'Meet details updated.'
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update meet.');
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 px-0 pb-0 pt-[env(safe-area-inset-top)] sm:items-center sm:px-4 sm:pb-4 sm:pt-[max(1rem,env(safe-area-inset-top))] dark:bg-black/75">
      <div aria-label="Edit meet" ref={dialogRef} {...dialogProps} className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl dark:border dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">Edit Meet</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Update schedule, venue, scoring preset, or add players
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit meet"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form
          onSubmit={handleSubmit}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4"
        >
          {/* Sport Selector */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Sport
              </label>
              {sportLocked && (
                <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                  Locked (matches already exist)
                </span>
              )}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {SPORTS.map((s) => {
                const meta = SPORT_META[s];
                const active = sport === s;
                return (
                  <button
                    key={s}
                    type="button"
                    disabled={sportLocked && !active}
                    onClick={() => handleSportChange(s)}
                    className={`flex min-h-[44px] items-center justify-center rounded-xl border px-2 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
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
          </div>

          {/* Title & Venue */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
            <div>
              <label
                htmlFor="edit-meet-title"
                className="text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Meet Title
              </label>
              <input
                id="edit-meet-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-emerald-900/60"
              />
            </div>

            <VenueField
              sport={sport}
              value={clubName}
              onChange={setClubName}
              idPrefix="edit-venue"
            />
          </div>

          {/* Schedule */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Clock className="h-3.5 w-3.5" />
              Date &amp; Time
            </div>

            <div className="grid grid-cols-1 gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                <label
                  htmlFor="edit-meet-date"
                  className="flex items-center gap-1 text-xs font-semibold leading-4 text-slate-700 dark:text-slate-300"
                >
                  <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                  <span>Date</span>
                </label>
                <input
                  id="edit-meet-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="block h-11 w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-emerald-900/60"
                />
              </div>

              <div className="flex min-w-0 flex-col gap-1">
                <label
                  htmlFor="edit-start-hour"
                  className="flex items-center gap-1 text-xs font-semibold leading-4 text-slate-700 dark:text-slate-300"
                >
                  <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                  <span>Start Time (24h · {DEFAULT_TIMEZONE_LABEL})</span>
                </label>
                <select
                  id="edit-start-hour"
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
                Duration
              </label>
              <div className="mt-1.5 grid grid-cols-4 gap-2">
                {DURATION_HOURS.map((hrs) => (
                  <button
                    key={hrs}
                    type="button"
                    onClick={() => setDurationHours(hrs)}
                    className={`min-h-[42px] rounded-xl border text-xs font-bold transition ${
                      durationHours === hrs
                        ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600 dark:text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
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
              disabled={saving}
              idPrefix="edit-court-bookings"
            />
          </div>

          {/* Scoring Preset (Always Editable) */}
          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Scoring Preset
              </div>
              {scheduledMatchCount > 0 && scoringPresetId !== meet.scoringPresetId && (
                <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                  Syncs to {scheduledMatchCount} unplayed match
                  {scheduledMatchCount === 1 ? '' : 'es'}
                </span>
              )}
            </div>

            {activeLegacyPreset && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] font-medium text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300">
                Current legacy preset: <strong>{activeLegacyPreset.label}</strong>
                . Select an updated preset below to switch.
              </div>
            )}

            <div className="space-y-2">
              {presets.map((p) => {
                const selected = scoringPresetId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handlePresetChange(p.id)}
                    className={`w-full rounded-xl border p-2.5 text-left transition ${
                      selected
                        ? 'border-emerald-500 bg-emerald-50/80 ring-1 ring-emerald-500 dark:bg-emerald-950/50'
                        : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {p.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {p.description}
                    </div>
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
                          className={`min-h-[38px] rounded-lg border text-xs font-bold ${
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
                onChange={setMahjongConfig}
                disabled={saving}
              />
            )}
          </div>

          {/* Max Players */}
          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
            <MaxPlayersSlider
              id="edit-max-players"
              value={maxPlayers}
              onChange={setMaxPlayers}
            />
            {projectedWaitlist > 0 ? (
              <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                {projectedTotalParticipants} total participants → {projectedWaitlist} on waitlist.
                {maxPlayers < currentTotalParticipants && scheduledMatchCount > 0
                  ? ' Existing scheduled matches will keep those players unless you tap Recalc.'
                  : ''}
              </p>
            ) : maxPlayers > meet.maxPlayers &&
              currentTotalParticipants > meet.maxPlayers ? (
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                Increasing capacity will auto-promote waitlisted players.
              </p>
            ) : null}
          </div>

          {/* Add Registered Players */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
            <RegisteredUserPicker
              mode="select"
              users={registeredUsers}
              excludeIds={existingParticipantIds}
              selected={playersToAdd}
              onChange={setPlayersToAdd}
              maxPlayers={maxPlayers}
              baseParticipantCount={currentTotalParticipants}
              title="Add Registered Players"
              subtitle="Add registered users directly to this meet without them needing to join."
            />
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-2 pb-1">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-[48px] flex-1 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex min-h-[48px] flex-[2] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-extrabold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving Changes...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
