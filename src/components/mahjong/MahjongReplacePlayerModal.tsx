import { useMemo, useState } from 'react';
import { ArrowLeftRight, Crown, Users, X } from 'lucide-react';
import { useDialogA11y } from '../../hooks/useDialogA11y';
import { WIND_BY_ID, getSeatWind } from '../../lib/mahjong';
import type {
  MahjongPlayerRef,
  MahjongPlayerSummary,
  MahjongSeat,
  MahjongSeatIndex,
  MahjongWind,
  Participant,
} from '../../types';

export function MahjongReplacePlayerModal({
  seats,
  tableLabel,
  busyByPlayerId,
  initialSeatIndex,
  allParticipants,
  waitlistIdSet,
  playerSummaryById,
  roundNumber,
  tableWind,
  dealerSeat,
  startingScore,
  onReplace,
  onGoToRoster,
  onClose,
}: {
  seats: readonly MahjongSeat[];
  tableLabel?: string;
  busyByPlayerId?: ReadonlyMap<string, string>;
  initialSeatIndex?: MahjongSeatIndex;
  allParticipants: readonly Participant[];
  waitlistIdSet?: ReadonlySet<string>;
  playerSummaryById?: ReadonlyMap<string, MahjongPlayerSummary>;
  roundNumber: number;
  tableWind: MahjongWind;
  dealerSeat: MahjongSeatIndex;
  startingScore: number;
  onReplace: (
    seatIndex: MahjongSeatIndex,
    incoming: MahjongPlayerRef
  ) => Promise<void>;
  onGoToRoster?: () => void;
  onClose: () => void;
}) {
  const orderedSeats = useMemo(
    () => [...seats].sort((a, b) => a.seatIndex - b.seatIndex),
    [seats]
  );

  const seatedIdSet = useMemo(
    () => new Set(orderedSeats.map((s) => s.playerId)),
    [orderedSeats]
  );

  const { eligibleParticipants, busyOtherParticipants } = useMemo(() => {
    const seen = new Set<string>();
    const eligible: Participant[] = [];
    const busyOther: Array<{ participant: Participant; tableLabel: string }> = [];
    for (const p of allParticipants) {
      if (seatedIdSet.has(p.id) || seen.has(p.id)) continue;
      seen.add(p.id);
      const otherLabel = busyByPlayerId?.get(p.id);
      if (otherLabel) {
        busyOther.push({ participant: p, tableLabel: otherLabel });
      } else {
        eligible.push(p);
      }
    }
    return { eligibleParticipants: eligible, busyOtherParticipants: busyOther };
  }, [allParticipants, seatedIdSet, busyByPlayerId]);

  const [selectedSeat, setSelectedSeat] = useState<MahjongSeatIndex>(
    initialSeatIndex ?? dealerSeat
  );
  const [selectedIncomingId, setSelectedIncomingId] = useState<string>(
    () => eligibleParticipants[0]?.id ?? ''
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { ref: dialogRef, dialogProps } = useDialogA11y(onClose, {
    disableClose: saving,
  });

  const outgoingSeat = orderedSeats[selectedSeat];
  const incomingParticipant = eligibleParticipants.find(
    (p) => p.id === selectedIncomingId
  );
  const seatWindMeta = WIND_BY_ID[getSeatWind(selectedSeat, dealerSeat)];
  const tableWindMeta = WIND_BY_ID[tableWind];
  const isSelectedDealer = selectedSeat === dealerSeat;
  const incomingPriorSummary = incomingParticipant
    ? playerSummaryById?.get(incomingParticipant.id)
    : undefined;

  async function handleConfirm() {
    if (!outgoingSeat || !incomingParticipant) return;
    setSaving(true);
    setError(null);
    try {
      await onReplace(selectedSeat, {
        playerId: incomingParticipant.id,
        displayName: incomingParticipant.displayName,
        isGuestWalkIn: Boolean(incomingParticipant.isGuestWalkIn),
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to replace seated player.'
      );
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 px-0 pb-0 pt-[env(safe-area-inset-top)] sm:items-center sm:px-4 sm:pb-4 sm:pt-[max(1rem,env(safe-area-inset-top))] dark:bg-black/75">
      <div
        aria-label="Replace seated player"
        ref={dialogRef}
        {...dialogProps}
        className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-3xl dark:border dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="flex items-center gap-1.5 text-base font-black text-slate-900 dark:text-slate-100">
              <ArrowLeftRight className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              Replace Seated Player
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {tableLabel ? `${tableLabel} · ` : ''}R{roundNumber} ·{' '}
              {tableWindMeta.label} Wind ({tableWindMeta.zh}) · Keeps seat
              position &amp; dealer wind
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close replace player"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* 1. Seat to Replace */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              1. Player Retiring (Seat)
            </label>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {orderedSeats.map((s) => {
                const sw = WIND_BY_ID[getSeatWind(s.seatIndex, dealerSeat)];
                const isDealer = s.seatIndex === dealerSeat;
                const active = selectedSeat === s.seatIndex;
                const net = playerSummaryById?.get(s.playerId)?.netPoints ?? 0;
                return (
                  <button
                    key={s.seatIndex}
                    type="button"
                    onClick={() => {
                      setSelectedSeat(s.seatIndex);
                      setError(null);
                    }}
                    className={`flex flex-col rounded-xl border px-3 py-2 text-left transition ${
                      active
                        ? 'border-sky-600 bg-sky-600 text-white shadow-2xs'
                        : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span
                        className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-black ${
                          active
                            ? 'bg-sky-700 text-sky-100'
                            : isDealer
                            ? 'bg-amber-400 text-amber-950'
                            : 'bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-400'
                        }`}
                      >
                        {isDealer && <Crown className="h-2.5 w-2.5" />}
                        {sw.zh} {sw.shortLabel}
                      </span>
                      <span
                        className={`text-[10px] font-extrabold tabular-nums ${
                          active
                            ? 'text-sky-100'
                            : net > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : net < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {net > 0 ? `+${net}` : net}
                      </span>
                    </div>
                    <span className="mt-1 truncate text-xs font-extrabold">
                      {s.displayName}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Incoming Player */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              2. Replacement Player (Meet Participants)
            </label>

            {eligibleParticipants.length === 0 ? (
              <div className="mt-2 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center dark:border-slate-700 dark:bg-slate-800/50">
                <Users className="mx-auto h-7 w-7 text-slate-400" />
                <p className="mt-2 text-xs font-extrabold text-slate-800 dark:text-slate-200">
                  No unseated participants available in this meet
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {busyOtherParticipants.length > 0
                    ? 'All other roster players are currently seated at another table. Add a new player to the Roster or sub someone out of their table first.'
                    : 'Add the replacement player to the meet Roster first, then come back here to swap them into the seat.'}
                </p>
                {onGoToRoster && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onGoToRoster();
                    }}
                    className="mt-3 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <Users className="h-3.5 w-3.5" />
                    Go to Roster
                  </button>
                )}
              </div>
            ) : (
              <div className="mt-1.5 space-y-1.5">
                {eligibleParticipants.map((p) => {
                  const active = selectedIncomingId === p.id;
                  const isWaitlisted = waitlistIdSet?.has(p.id) ?? false;
                  const prior = playerSummaryById?.get(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSelectedIncomingId(p.id);
                        setError(null);
                      }}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition ${
                        active
                          ? 'border-emerald-600 bg-emerald-600 text-white shadow-2xs'
                          : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-extrabold">
                          {p.displayName}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
                          {p.isGuestWalkIn && (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                                active
                                  ? 'bg-emerald-700 text-emerald-100'
                                  : 'bg-slate-100 text-slate-600 dark:bg-slate-900 dark:text-slate-400'
                              }`}
                            >
                              Guest
                            </span>
                          )}
                          {isWaitlisted && (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                                active
                                  ? 'bg-emerald-700 text-emerald-100'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                              }`}
                            >
                              Waitlist
                            </span>
                          )}
                          {prior && (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9px] font-bold tabular-nums ${
                                active
                                  ? 'bg-emerald-700 text-emerald-100'
                                  : 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300'
                              }`}
                            >
                              Returning ·{' '}
                              {prior.netPoints > 0
                                ? `+${prior.netPoints}`
                                : prior.netPoints}{' '}
                              pts
                            </span>
                          )}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 text-[10px] font-bold ${
                          active ? 'text-emerald-100' : 'text-slate-400'
                        }`}
                      >
                        {active ? 'Selected' : 'Select'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {busyOtherParticipants.length > 0 && (
              <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                <span className="font-bold text-slate-600 dark:text-slate-300">
                  Seated at another table:{' '}
                </span>
                {busyOtherParticipants
                  .map((b) => `${b.participant.displayName} (${b.tableLabel})`)
                  .join(', ')}
              </div>
            )}
          </div>

          {/* Summary Preview */}
          {outgoingSeat && incomingParticipant && (
            <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-3 dark:border-sky-900/60 dark:bg-sky-950/30">
              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-extrabold text-sky-900 dark:text-sky-200">
                <span>
                  Seat {selectedSeat + 1} · {seatWindMeta.zh}{' '}
                  {seatWindMeta.label}
                  {isSelectedDealer ? ' (Dealer)' : ''}
                </span>
                <span>Round {roundNumber}</span>
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-xs font-black text-slate-900 dark:text-slate-100">
                <span className="truncate text-slate-600 line-through dark:text-slate-400">
                  {outgoingSeat.displayName}
                </span>
                <span className="text-sky-600 dark:text-sky-400">→</span>
                <span className="truncate text-emerald-700 dark:text-emerald-400">
                  {incomingParticipant.displayName}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                {incomingPriorSummary ? (
                  <>
                    <strong>{outgoingSeat.displayName}</strong> keeps their
                    score &amp; stats from previous rounds.{' '}
                    <strong>{incomingParticipant.displayName}</strong> resumes
                    from their prior{' '}
                    <strong>
                      {incomingPriorSummary.netPoints > 0
                        ? `+${incomingPriorSummary.netPoints}`
                        : incomingPriorSummary.netPoints}
                    </strong>{' '}
                    net score in this exact seat position.
                  </>
                ) : (
                  <>
                    <strong>{outgoingSeat.displayName}</strong> keeps their
                    score &amp; stats from previous rounds.{' '}
                    <strong>{incomingParticipant.displayName}</strong> starts
                    fresh at <strong>0 net</strong>
                    {startingScore > 0 ? ` (${startingScore} pts)` : ''} in this
                    exact seat position.
                  </>
                )}
              </p>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="flex gap-2 pb-1">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[46px] flex-1 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || !incomingParticipant}
              onClick={handleConfirm}
              className="flex min-h-[46px] flex-[2] items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 text-sm font-extrabold text-white shadow-xs transition hover:bg-sky-700 disabled:opacity-50"
            >
              <ArrowLeftRight className="h-4 w-4" />
              {saving ? 'Replacing...' : 'Confirm Replacement'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
