import { useMemo, useState, type FormEvent } from 'react';
import { Calendar, Clock, Save, Users, X } from 'lucide-react';
import { RegisteredUserPicker } from './RegisteredUserPicker';
import { VenueField } from './VenueField';
import {
  addParticipantsToMeet,
  updateMeet,
  type ParticipantInput,
} from '../lib/meetService';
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
import type { Meet, ScoringPresetId, Sport, UserProfile } from '../types';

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
  const [date, setDate] = useState(meet.date);
  const [startHour, setStartHour] = useState<number>(meet.startHour);
  const [durationHours, setDurationHours] = useState<1 | 2 | 3 | 4>(
    meet.durationHours
  );
  const [maxPlayers, setMaxPlayers] = useState<number>(meet.maxPlayers);
  const [playersToAdd, setPlayersToAdd] = useState<ParticipantInput[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sportLocked = matchCount > 0;
  const presets = getPresetsForSport(sport);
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
    setScoringPresetId(getDefaultPresetForSport(nextSport));
    if (usesVenueDropdown(nextSport) && !findVenueByName(nextSport, clubName)) {
      setClubName('');
    }
  }

  async function handleSubmit(e: FormEvent) {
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
          date,
          startHour,
          durationHours,
          maxPlayers,
        },
        { syncScheduledMatches: presetChanged && scheduledMatchCount > 0 }
      );

      let addedCount = 0;
      if (playersToAdd.length > 0) {
        const res = await addParticipantsToMeet(meet.id, playersToAdd);
        addedCount = res.addedCount;
      }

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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">Edit Meet</h2>
            <p className="text-xs text-slate-500">
              Update schedule, venue, scoring preset, or add players
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit meet"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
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
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Sport
              </label>
              {sportLocked && (
                <span className="text-[10px] font-semibold text-slate-400">
                  Locked (matches already exist)
                </span>
              )}
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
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
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Title & Venue */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5">
            <div>
              <label
                htmlFor="edit-meet-title"
                className="text-xs font-semibold text-slate-700"
              >
                Meet Title
              </label>
              <input
                id="edit-meet-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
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
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              <Clock className="h-3.5 w-3.5" />
              Date &amp; Time
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="edit-meet-date"
                  className="flex items-center gap-1 text-xs font-semibold text-slate-700"
                >
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  Date
                </label>
                <input
                  id="edit-meet-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-start-hour"
                  className="text-xs font-semibold text-slate-700"
                >
                  Start Time (24h)
                </label>
                <select
                  id="edit-start-hour"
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
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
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
          </div>

          {/* Scoring Preset (Always Editable) */}
          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Scoring Preset
              </div>
              {scheduledMatchCount > 0 && scoringPresetId !== meet.scoringPresetId && (
                <span className="text-[10px] font-semibold text-emerald-700">
                  Syncs to {scheduledMatchCount} unplayed match
                  {scheduledMatchCount === 1 ? '' : 'es'}
                </span>
              )}
            </div>

            <div className="space-y-2">
              {presets.map((p) => {
                const selected = scoringPresetId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setScoringPresetId(p.id)}
                    className={`w-full rounded-xl border p-2.5 text-left transition ${
                      selected
                        ? 'border-emerald-500 bg-emerald-50/80 ring-1 ring-emerald-500'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">
                      {p.label}
                    </div>
                    <div className="text-[11px] text-slate-500">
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
                    <label className="text-xs font-semibold text-slate-700">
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
          </div>

          {/* Max Players */}
          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5">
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
              <span>2</span>
              <span>8</span>
              <span>16</span>
              <span>32</span>
            </div>
            {projectedWaitlist > 0 ? (
              <p className="text-[11px] font-semibold text-amber-700">
                {projectedTotalParticipants} total participants → {projectedWaitlist} on waitlist.
              </p>
            ) : maxPlayers > meet.maxPlayers &&
              currentTotalParticipants > meet.maxPlayers ? (
              <p className="text-[11px] font-semibold text-emerald-700">
                Increasing capacity will auto-promote waitlisted players.
              </p>
            ) : null}
          </div>

          {/* Add Registered Players */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5">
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
            <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-2 pb-1">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-[48px] flex-1 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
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
