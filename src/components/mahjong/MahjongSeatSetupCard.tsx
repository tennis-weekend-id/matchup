import { useEffect, useMemo, useState } from 'react';
import { Check, Compass, Shuffle, Users } from 'lucide-react';
import { MAHJONG_WINDS } from '../../lib/mahjong';
import type { MahjongSeat, MahjongSeatIndex, Participant } from '../../types';

export function MahjongSeatSetupCard({
  participants,
  initialSeats,
  tableLabel,
  busyByPlayerId,
  canEdit,
  busy = false,
  onSaveSeats,
  onGoToRoster,
}: {
  participants: Participant[];
  initialSeats?: MahjongSeat[];
  tableLabel?: string;
  busyByPlayerId?: ReadonlyMap<string, string>;
  canEdit: boolean;
  busy?: boolean;
  onSaveSeats: (seats: MahjongSeat[]) => Promise<void>;
  onGoToRoster?: () => void;
}) {
  const availableParticipants = useMemo(
    () => participants.filter((p) => !busyByPlayerId?.has(p.id)),
    [participants, busyByPlayerId]
  );

  const busyOtherCount = participants.length - availableParticipants.length;

  const [selectedIds, setSelectedIds] = useState<[string, string, string, string]>(() => {
    if (initialSeats && initialSeats.length === 4) {
      const sorted = [...initialSeats].sort((a, b) => a.seatIndex - b.seatIndex);
      return [
        sorted[0].playerId,
        sorted[1].playerId,
        sorted[2].playerId,
        sorted[3].playerId,
      ];
    }
    return [
      availableParticipants[0]?.id ?? '',
      availableParticipants[1]?.id ?? '',
      availableParticipants[2]?.id ?? '',
      availableParticipants[3]?.id ?? '',
    ];
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialSeats && initialSeats.length === 4) return;
    setSelectedIds((prev) => {
      const next = [...prev] as [string, string, string, string];
      const used = new Set(
        next.filter(
          (id) =>
            Boolean(id) &&
            availableParticipants.some((p) => p.id === id)
        )
      );
      for (let i = 0; i < 4; i++) {
        if (
          !next[i] ||
          !availableParticipants.some((p) => p.id === next[i])
        ) {
          const candidate = availableParticipants.find((p) => !used.has(p.id));
          if (candidate) {
            next[i] = candidate.id;
            used.add(candidate.id);
          } else {
            next[i] = '';
          }
        }
      }
      return next;
    });
  }, [availableParticipants, initialSeats]);

  function handleSelectSeat(seatIdx: MahjongSeatIndex, playerId: string) {
    setError(null);
    if (playerId && busyByPlayerId?.has(playerId)) {
      const otherLabel = busyByPlayerId.get(playerId);
      setError(`This player is already seated at ${otherLabel}.`);
      return;
    }
    setSelectedIds((prev) => {
      const next = [...prev] as [string, string, string, string];
      const existingIdx = next.findIndex((id, idx) => idx !== seatIdx && id === playerId);
      if (existingIdx !== -1 && playerId) {
        // Swap with the seat that already had this player
        next[existingIdx] = prev[seatIdx];
      }
      next[seatIdx] = playerId;
      return next;
    });
  }

  function handleShuffle() {
    setError(null);
    const pool = [...selectedIds].filter(
      (id) => Boolean(id) && !busyByPlayerId?.has(id)
    );
    if (pool.length < 4) {
      const fromRoster = availableParticipants.slice(0, 4).map((p) => p.id);
      if (fromRoster.length < 4) return;
      pool.splice(0, pool.length, ...fromRoster);
    }
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    setSelectedIds([pool[0], pool[1], pool[2], pool[3]]);
  }

  async function handleSubmit() {
    setError(null);
    if (selectedIds.some((id) => !id)) {
      setError('Select a player for all 4 seats (East, South, West, North).');
      return;
    }
    if (new Set(selectedIds).size !== 4) {
      setError('All 4 seats must have different players.');
      return;
    }
    for (const id of selectedIds) {
      const otherLabel = busyByPlayerId?.get(id);
      if (otherLabel) {
        const p = participants.find((item) => item.id === id);
        setError(
          `${p?.displayName ?? 'Selected player'} is already seated at ${otherLabel}.`
        );
        return;
      }
    }
    const seats: MahjongSeat[] = ([0, 1, 2, 3] as MahjongSeatIndex[]).map((idx) => {
      const p = participants.find((item) => item.id === selectedIds[idx]);
      return {
        seatIndex: idx,
        playerId: selectedIds[idx],
        displayName: p?.displayName ?? `Player ${idx + 1}`,
        isGuestWalkIn: Boolean(p?.isGuestWalkIn),
      };
    });
    try {
      await onSaveSeats(seats);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save seats.');
    }
  }

  const canBuildFourSeats =
    availableParticipants.length >= 4 || (initialSeats?.length === 4);

  if (!canBuildFourSeats) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-8 text-center dark:border-slate-700 dark:bg-slate-900">
        <Users className="mx-auto h-8 w-8 text-emerald-500" />
        <p className="mt-2 text-sm font-extrabold text-slate-900 dark:text-slate-100">
          Need 4 {busyOtherCount > 0 ? 'Available ' : ''}Players to Start{' '}
          {tableLabel || 'Table'} ({availableParticipants.length}/4{' '}
          {busyOtherCount > 0 ? 'free' : 'on Roster'})
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {busyOtherCount > 0
            ? `${busyOtherCount} player${
                busyOtherCount === 1 ? ' is' : 's are'
              } currently seated on another table. Add more players to the Roster tab or sub someone out first.`
            : 'Add at least 4 registered players or walk-in guests to the Roster tab, then assign East, South, West, and North seats here.'}
        </p>
        {onGoToRoster && (
          <button
            type="button"
            onClick={onGoToRoster}
            className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <Users className="h-4 w-4" />
            Go to Roster
          </button>
        )}
      </div>
    );
  }

  return (
    <section className="space-y-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900 dark:text-slate-100">
            <Compass className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Assign {tableLabel ? `${tableLabel} ` : 'Table '}Seats (E / S / W / N)
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Seat 1 (East 東) is the starting dealer. When dealer rotates back to this player, Table Wind advances East → South → West → North.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            disabled={busy}
            onClick={handleShuffle}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Shuffle className="h-3.5 w-3.5" />
            Shuffle
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {MAHJONG_WINDS.map((w) => {
          const seatIdx = w.index;
          return (
            <div
              key={w.id}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/50"
            >
              <label
                htmlFor={`mj-seat-${seatIdx}`}
                className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200"
              >
                <span className="flex items-center gap-1.5">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-100 text-xs font-black text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">
                    {w.zh}
                  </span>
                  <span>
                    {w.label}
                    {seatIdx === 0 ? ' (Starting Dealer)' : ''}
                  </span>
                </span>
                <span className="text-[10px] font-semibold text-slate-400">
                  Flower #{w.flowerNum} {w.flowerZh}/{w.seasonZh}
                </span>
              </label>

              <select
                id={`mj-seat-${seatIdx}`}
                disabled={!canEdit || busy}
                value={selectedIds[seatIdx]}
                onChange={(e) => handleSelectSeat(seatIdx, e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 focus:border-emerald-500 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="">Select player...</option>
                {participants.map((p) => {
                  const busyAt = busyByPlayerId?.get(p.id);
                  return (
                    <option
                      key={p.id}
                      value={p.id}
                      disabled={Boolean(busyAt)}
                    >
                      {p.displayName}
                      {p.isGuestWalkIn ? ' (Guest)' : ''}
                      {busyAt ? ` — Seated at ${busyAt}` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      {canEdit ? (
        <button
          type="button"
          disabled={busy}
          onClick={handleSubmit}
          className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-sm font-extrabold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
        >
          <Check className="h-4 w-4" />
          {busy
            ? 'Saving Seats...'
            : initialSeats?.length === 4
            ? `Update ${tableLabel || 'Table'} Seats`
            : `Start ${tableLabel || 'Mahjong Table'} (Round 1 · East)`}
        </button>
      ) : (
        <p className="text-center text-xs text-slate-500 dark:text-slate-400">
          Waiting for the host or a joined player to assign table seats.
        </p>
      )}
    </section>
  );
}
