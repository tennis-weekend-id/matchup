import { useState, type SubmitEvent } from 'react';
import {
  Check,
  Crown,
  Flag,
  Plus,
  Shield,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { RegisteredUserPicker } from '../RegisteredUserPicker';
import type { ParticipantInput } from '../../lib/meetService';
import {
  MAX_CUSTOM_FLAG_LENGTH,
  PAID_FLAG_ID,
  PRESET_PARTICIPANT_FLAGS,
  countPaidParticipants,
  getFlagDisplay,
  hasParticipantFlag,
} from '../../lib/participantFlags';
import type { Meet, Participant, UserProfile } from '../../types';

export function MeetRosterTab({
  meet,
  joined,
  waitlist,
  joinedIdSet,
  waitlistIdSet,
  users,
  currentUserId,
  isHost,
  canAssignCoHosts,
  busy,
  flagBusyId,
  onQuickAddRegistered,
  onOpenPlayerPicker,
  onAddGuest,
  onRemovePlayer,
  onToggleFlag,
  onToggleCoHost,
  onTransferHost,
}: {
  meet: Meet;
  joined: Participant[];
  waitlist: Participant[];
  joinedIdSet: Set<string>;
  waitlistIdSet: Set<string>;
  users: UserProfile[];
  currentUserId?: string;
  isHost: boolean;
  canAssignCoHosts: boolean;
  busy: boolean;
  flagBusyId: string | null;
  onQuickAddRegistered: (participant: ParticipantInput) => Promise<void>;
  onOpenPlayerPicker: () => void;
  onAddGuest: (guestName: string) => Promise<boolean>;
  onRemovePlayer: (participantId: string) => Promise<void>;
  onToggleFlag: (participantId: string, flag: string) => Promise<void>;
  onToggleCoHost: (participantId: string) => Promise<void>;
  onTransferHost: (participant: Participant) => void;
}) {
  const [guestName, setGuestName] = useState('');
  const [openFlagTrayId, setOpenFlagTrayId] = useState<string | null>(null);
  const [customFlagInput, setCustomFlagInput] = useState('');

  const paidJoinedCount = countPaidParticipants(joined);
  const coHostSet = new Set(meet.coHostIds ?? []);
  const anonymousUserIdSet = new Set(
    users.filter((u) => u.isAnonymous).map((u) => u.uid)
  );

  async function handleGuestSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!guestName.trim()) return;
    const ok = await onAddGuest(guestName);
    if (ok) {
      setGuestName('');
    }
  }

  async function handleAddCustomFlag(
    e: SubmitEvent<HTMLFormElement>,
    participantId: string
  ) {
    e.preventDefault();
    const cleaned = customFlagInput.trim();
    if (!cleaned) return;
    await onToggleFlag(participantId, cleaned);
    setCustomFlagInput('');
  }

  function renderParticipantRow(
    p: Participant,
    badgeLabel: string,
    isWaitlistRow: boolean
  ) {
    const isPaid = hasParticipantFlag(p, PAID_FLAG_ID);
    const activeFlags = p.flags ?? [];
    const flagTrayOpen = openFlagTrayId === p.id;
    const isUpdatingFlags = flagBusyId === p.id;
    const isPrimaryHost = p.id === meet.hostId;
    const isCoHost = coHostSet.has(p.id);
    const canPromoteCoHost =
      canAssignCoHosts &&
      !isPrimaryHost &&
      !p.isGuestWalkIn &&
      !anonymousUserIdSet.has(p.id);

    return (
      <li key={p.id} className="px-4 py-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2.5">
            <span
              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                isWaitlistRow
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
              }`}
            >
              {badgeLabel}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {p.displayName}
                </span>
                {isPrimaryHost && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                    <Crown className="h-2.5 w-2.5" />
                    Host
                  </span>
                )}
                {!isPrimaryHost && isCoHost && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800 dark:bg-sky-950/70 dark:text-sky-300">
                    <Shield className="h-2.5 w-2.5" />
                    Co-Host
                  </span>
                )}
                {p.id === currentUserId && (
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                    You
                  </span>
                )}
                {p.isGuestWalkIn ? (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    Guest
                  </span>
                ) : (
                  p.id !== currentUserId &&
                  !isPrimaryHost && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <UserCheck className="h-2.5 w-2.5 text-emerald-600 dark:text-emerald-400" />
                      Registered
                    </span>
                  )
                )}
              </div>

              {activeFlags.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {activeFlags.map((flag) => {
                    const display = getFlagDisplay(flag);
                    return (
                      <span
                        key={display.id}
                        className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold ${display.badgeClass}`}
                      >
                        {display.id === PAID_FLAG_ID && (
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        )}
                        {display.label}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {isHost && (
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={isUpdatingFlags}
                onClick={() => onToggleFlag(p.id, PAID_FLAG_ID)}
                aria-label={
                  isPaid
                    ? `Unmark ${p.displayName} as paid`
                    : `Mark ${p.displayName} as paid`
                }
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[10px] font-extrabold transition disabled:opacity-50 ${
                  isPaid
                    ? 'border-emerald-500 bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'border-slate-200 bg-white text-slate-500 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:border-emerald-700 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-300'
                }`}
              >
                {isPaid && <Check className="h-3 w-3 stroke-[3]" />}
                PAID
              </button>

              {canPromoteCoHost && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onToggleCoHost(p.id)}
                    title={
                      isCoHost
                        ? `Remove ${p.displayName} as Co-Host`
                        : `Make ${p.displayName} a Co-Host`
                    }
                    aria-label={
                      isCoHost
                        ? `Remove ${p.displayName} as Co-Host`
                        : `Make ${p.displayName} a Co-Host`
                    }
                    className={`flex h-8 w-8 items-center justify-center rounded-lg border transition disabled:opacity-50 ${
                      isCoHost
                        ? 'border-sky-500 bg-sky-600 text-white hover:bg-sky-700'
                        : 'border-slate-200 bg-white text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200'
                    }`}
                  >
                    <Shield className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onTransferHost(p)}
                    title={`Transfer Host to ${p.displayName}`}
                    aria-label={`Transfer Host to ${p.displayName}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:border-amber-700 dark:hover:bg-amber-950/60 dark:hover:text-amber-300"
                  >
                    <Crown className="h-3.5 w-3.5" />
                  </button>
                </>
              )}

              <button
                type="button"
                disabled={isUpdatingFlags}
                onClick={() => {
                  setOpenFlagTrayId((prev) => (prev === p.id ? null : p.id));
                  setCustomFlagInput('');
                }}
                aria-label={`Manage flags for ${p.displayName}`}
                className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                  flagTrayOpen
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                    : 'border-slate-200 bg-white text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200'
                }`}
              >
                <Flag className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => onRemovePlayer(p.id)}
                disabled={busy}
                aria-label={`Remove ${p.displayName}`}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-500 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
              >
                <UserMinus className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {isHost && flagTrayOpen && (
          <div className="mt-2.5 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800/70">
            <div className="flex flex-wrap gap-1.5">
              {PRESET_PARTICIPANT_FLAGS.map((presetFlag) => {
                const active = hasParticipantFlag(p, presetFlag.id);
                return (
                  <button
                    key={presetFlag.id}
                    type="button"
                    disabled={isUpdatingFlags}
                    onClick={() => onToggleFlag(p.id, presetFlag.id)}
                    className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-bold transition disabled:opacity-50 ${
                      active
                        ? presetFlag.activeButtonClass
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    {active && <Check className="h-3 w-3" />}
                    {presetFlag.label}
                  </button>
                );
              })}

              {activeFlags
                .filter((f) => !getFlagDisplay(f).isPreset)
                .map((custom) => (
                  <button
                    key={custom}
                    type="button"
                    disabled={isUpdatingFlags}
                    onClick={() => onToggleFlag(p.id, custom)}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-teal-300 bg-teal-600 px-2 text-[11px] font-bold text-white dark:border-teal-700"
                  >
                    <span>{custom}</span>
                    <span className="text-teal-200">×</span>
                  </button>
                ))}
            </div>

            <form
              onSubmit={(e) => handleAddCustomFlag(e, p.id)}
              className="flex gap-1.5"
            >
              <input
                type="text"
                maxLength={MAX_CUSTOM_FLAG_LENGTH}
                value={customFlagInput}
                onChange={(e) => setCustomFlagInput(e.target.value)}
                placeholder="Custom flag (e.g. Need Racket)..."
                className="h-8 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={isUpdatingFlags || !customFlagInput.trim()}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-[11px] font-bold text-white disabled:opacity-40 dark:bg-emerald-600"
              >
                <Plus className="h-3 w-3" />
                Add
              </button>
            </form>
          </div>
        )}
      </li>
    );
  }

  return (
    <div className="space-y-4">
      {isHost && (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <RegisteredUserPicker
            mode="quick-add"
            users={users}
            existingJoinedIds={joinedIdSet}
            existingWaitlistIds={waitlistIdSet}
            onQuickAdd={onQuickAddRegistered}
            busy={busy}
            collapsible
            defaultExpanded={false}
          />

          <div className="h-px bg-slate-100 dark:bg-slate-800" />

          <button
            type="button"
            onClick={onOpenPlayerPicker}
            className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950"
          >
            <Users className="h-4 w-4" />
            Browse All Players &amp; Guests (Multi-Select)
          </button>

          <form onSubmit={handleGuestSubmit} className="flex gap-2">
            <input
              type="text"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Quick add walk-in guest name..."
              className="h-10 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={busy || !guestName.trim()}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white disabled:opacity-50 dark:bg-emerald-600"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Add Guest
            </button>
          </form>
        </div>
      )}

      {/* Joined Roster */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/70">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Active Roster ({joined.length} / {meet.maxPlayers})
          </span>
          {joined.length > 0 && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                paidJoinedCount === joined.length
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                  : 'bg-slate-200/80 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
              }`}
            >
              {paidJoinedCount === joined.length && (
                <Check className="h-3 w-3 stroke-[3]" />
              )}
              {paidJoinedCount}/{joined.length} PAID
            </span>
          )}
        </div>
        {joined.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No players joined yet. Tap Join Meet above!
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {joined.map((p, idx) =>
              renderParticipantRow(p, String(idx + 1), false)
            )}
          </ul>
        )}
      </div>

      {/* Waitlist */}
      {waitlist.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-2xs dark:border-amber-800/70 dark:bg-slate-900">
          <div className="border-b border-amber-100 bg-amber-50 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-300">
            Waitlist Queue ({waitlist.length})
          </div>
          <ul className="divide-y divide-amber-50 dark:divide-amber-950/50">
            {waitlist.map((p, idx) =>
              renderParticipantRow(p, `W${idx + 1}`, true)
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
