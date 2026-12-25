import { useState } from 'react';
import {
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  DoorOpen,
  Eye,
  Flag,
  Sparkles,
  Trophy,
  UserPlus,
  X,
} from 'lucide-react';
import {
  WIND_BY_ID,
  getScoreUnitLabel,
  getSeatWind,
} from '../../../lib/mahjong';
import {
  getBonusTileTooltip,
  hasBotSeats,
  isSeatMatchedBonusTile,
} from '../../../lib/mahjong/virtual';
import type {
  MahjongSeatIndex,
  VirtualClientViewState,
} from '../../../types';
import { MahjongTile } from './MahjongTile';

export function VirtualHandResultModal({
  state,
  currentUid,
  practiceMode = false,
  onReadyNextHand,
  onReturnToLobby,
  onTakeOverBot,
  onRemoveBotInGame,
  onEndSession,
}: {
  state: VirtualClientViewState;
  currentUid: string;
  practiceMode?: boolean;
  onReadyNextHand: () => void;
  onReturnToLobby?: (resetSession?: boolean) => void;
  onTakeOverBot?: (seatIndex: MahjongSeatIndex, targetUid?: string) => void;
  onRemoveBotInGame?: (seatIndex: MahjongSeatIndex) => void;
  onEndSession: () => void;
}) {
  const [showAllHands, setShowAllHands] = useState(false);
  const [peekingTable, setPeekingTable] = useState(false);
  const result = state.lastHandResult;
  if (!result) return null;

  const isHost = currentUid === state.hostId;
  const hasActiveBots = hasBotSeats(state);
  const isBotTable = practiceMode || hasActiveBots || Boolean(state.sessionHadBots);
  const allHumansAfterBotWarmup =
    !practiceMode && !hasActiveBots && Boolean(state.sessionHadBots);
  const mySeat = state.viewerSeat;
  const myReady = mySeat !== null ? Boolean(state.seats[mySeat].player?.ready) : false;
  const readyCount = state.seats.filter((s) => s.player?.ready).length;
  const unit = getScoreUnitLabel(state.config.variant);
  const windMeta = WIND_BY_ID[result.tableWind];

  const isWin = result.outcome === 'win' && result.winnerSeat !== null && result.winnerSeat !== undefined;
  const winnerSeat = isWin ? (result.winnerSeat as MahjongSeatIndex) : null;
  const winnerSeatWind =
    winnerSeat !== null ? getSeatWind(winnerSeat, result.dealerSeat) : null;
  const winnerPlayer = winnerSeat !== null ? state.seats[winnerSeat].player : null;
  const shooterPlayer =
    result.winMethod === 'discard' &&
    result.shooterSeat !== null &&
    result.shooterSeat !== undefined
      ? state.seats[result.shooterSeat].player
      : result.winMethod === 'bao' &&
        result.baoSeat !== null &&
        result.baoSeat !== undefined
      ? state.seats[result.baoSeat].player
      : null;

  const winnerName = winnerPlayer?.displayName ?? 'Winner';
  const paymentFlowLabel = isWin
    ? result.winMethod === 'self_draw'
      ? `All 3 opponents → ${winnerName}`
      : result.winMethod === 'bao'
      ? `${shooterPlayer?.displayName ?? 'Opponent'} pays all → ${winnerName}`
      : `${shooterPlayer?.displayName ?? 'Shooter'} → ${winnerName}`
    : null;

  if (peekingTable) {
    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-3">
        <button
          type="button"
          onClick={() => setPeekingTable(false)}
          className="mj-action-bar-in pointer-events-auto inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-amber-400/60 bg-slate-950/95 px-4 py-2 text-xs font-black text-amber-200 shadow-[0_14px_36px_rgba(0,0,0,0.7)] backdrop-blur-md transition hover:bg-slate-900"
        >
          <Trophy className="h-4 w-4 text-amber-400" />
          <span>Return to Hand Result</span>
          <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
            {readyCount}/4 Ready
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-sm">
      <div className="mj-modal-in max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-emerald-400/30 bg-slate-900 p-4 text-white shadow-2xl sm:p-5">
        {/* Outcome Banner */}
        <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-black uppercase text-emerald-300">
                Round {result.roundNumber} · {windMeta.zh} {windMeta.label}
              </span>
              {isWin && (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-400 px-2 py-0.5 text-[11px] font-black text-slate-950">
                  <Sparkles className="h-3 w-3" />
                  {result.effectiveScore ?? 0} {unit}
                  {result.capped ? ' (Capped)' : ''}
                </span>
              )}
            </div>
            <h2 className="mt-1.5 flex items-center gap-2 text-lg font-black">
              {isWin ? (
                <>
                  <Trophy className="h-5 w-5 shrink-0 text-amber-400" />
                  <span>
                    {winnerName} — {result.primaryHandName || 'Win'}
                  </span>
                </>
              ) : (
                <span>Draw Round (流局) — Wall Exhausted</span>
              )}
            </h2>
            {isWin && (
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-300">
                <span>
                  {result.winMethod === 'self_draw'
                    ? 'Self-Draw (自摸)'
                    : result.winMethod === 'bao'
                    ? `Pay-All (包) by ${shooterPlayer?.displayName ?? 'opponent'}`
                    : `Won off ${shooterPlayer?.displayName ?? 'discard'}`}
                  {result.basePoints !== undefined &&
                    ` · Base ${result.basePoints} pts`}
                </span>
                {paymentFlowLabel && (
                  <span className="rounded-md border border-emerald-400/30 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-200">
                    {paymentFlowLabel}
                  </span>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setPeekingTable(true)}
            title="Temporarily hide modal to inspect the final board"
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 transition hover:bg-white/20"
          >
            <Eye className="h-3.5 w-3.5 text-emerald-300" />
            <span>Peek Table</span>
          </button>
        </div>

        {/* Winning Hand Display */}
        {isWin && winnerSeat !== null && (
          <div className="mt-3 rounded-2xl border border-emerald-500/25 bg-emerald-950/50 p-3">
            <div className="flex flex-wrap items-end gap-1">
              {result.revealedHands[winnerSeat].map((t) => (
                <MahjongTile
                  key={t.uid}
                  code={t.code}
                  size="sm"
                  highlighted={result.winningTile?.uid === t.uid}
                />
              ))}
              {result.revealedMelds[winnerSeat].map((meld, mIdx) => (
                <div
                  key={mIdx}
                  className="ml-1.5 flex items-center gap-0.5 rounded-lg bg-black/25 p-1"
                >
                  {meld.tiles.map((t) => (
                    <MahjongTile key={t.uid} code={t.code} size="xs" />
                  ))}
                </div>
              ))}
            </div>
            {result.revealedBonuses[winnerSeat].length > 0 && winnerSeatWind && (
              <div className="mt-2 flex flex-wrap items-center gap-1 border-t border-white/10 pt-2">
                <span className="mr-1 text-[10px] font-bold uppercase text-emerald-300">
                  Flowers:
                </span>
                {result.revealedBonuses[winnerSeat].map((b) => {
                  const isSeatMatch = isSeatMatchedBonusTile(
                    b.code,
                    winnerSeatWind,
                    state.config.variant
                  );
                  return (
                    <MahjongTile
                      key={b.uid}
                      code={b.code}
                      size="xs"
                      seatMatched={isSeatMatch}
                      dimmed={state.config.variant !== 'mcr' && !isSeatMatch}
                      title={getBonusTileTooltip(
                        b.code,
                        winnerSeatWind,
                        state.config.variant,
                        unit
                      )}
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Scoring Breakdown */}
        {isWin && result.breakdown && result.breakdown.length > 0 && (
          <div className="mt-3 rounded-2xl border border-white/10 bg-white/5 p-3">
            <div className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Score Breakdown
            </div>
            <div className="space-y-1">
              {result.breakdown.map((item, idx) => (
                <div
                  key={`${item.id}-${idx}`}
                  className="flex items-center justify-between text-xs"
                >
                  <span className="text-slate-200">
                    {item.label}{' '}
                    <span className="text-slate-400">({item.zh})</span>
                  </span>
                  <span className="font-black tabular-nums text-amber-300">
                    +{item.value} {unit}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 4-Player Score Deltas */}
        <div className="mt-3 grid grid-cols-2 gap-2">
          {state.seats.map((seat) => {
            const delta = result.deltas[seat.seatIndex] ?? 0;
            const sw = WIND_BY_ID[getSeatWind(seat.seatIndex, result.dealerSeat)];
            const isWinner = winnerSeat === seat.seatIndex;
            const isBotSeat = Boolean(seat.player?.isBot);
            return (
              <div
                key={seat.seatIndex}
                className={`rounded-xl border p-2.5 ${
                  isWinner
                    ? 'border-amber-400/50 bg-amber-500/15'
                    : 'border-white/10 bg-white/5'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-bold text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    {sw.zh} {sw.label}
                    {isBotSeat && <Bot className="h-3 w-3 text-sky-300" />}
                  </span>
                  {seat.player?.ready && (
                    <span className="text-emerald-400">✓ Ready</span>
                  )}
                </div>
                <div className="mt-0.5 truncate text-xs font-extrabold text-white">
                  {seat.player?.displayName ?? `Seat ${seat.seatIndex + 1}`}
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-base font-black tabular-nums">
                    {seat.score}
                  </span>
                  <span
                    className={`text-xs font-black tabular-nums ${
                      delta > 0
                        ? 'text-emerald-400'
                        : delta < 0
                        ? 'text-rose-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {delta > 0 ? `+${delta}` : delta}
                  </span>
                </div>

                {!practiceMode && isBotSeat && (
                  <div className="mt-2 flex flex-wrap gap-1 border-t border-white/10 pt-1.5">
                    {mySeat === null && onTakeOverBot && (
                      <button
                        type="button"
                        onClick={() => onTakeOverBot(seat.seatIndex)}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-500 px-2 py-1 text-[10px] font-black text-slate-950 transition hover:bg-emerald-400"
                      >
                        <UserPlus className="h-3 w-3" />
                        Take Seat
                      </button>
                    )}
                    {isHost && onRemoveBotInGame && (
                      <button
                        type="button"
                        onClick={() => onRemoveBotInGame(seat.seatIndex)}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2 py-1 text-[10px] font-extrabold text-rose-200 transition hover:bg-rose-500/25"
                      >
                        <X className="h-3 w-3" />
                        Remove Bot
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* All-Humans Ranked Transition Banner after Bot Hot-Swap */}
        {allHumansAfterBotWarmup && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2.5 text-xs">
            <div className="min-w-0">
              <p className="font-black text-emerald-200">
                All 4 seats are now human!
              </p>
              <p className="text-[11px] text-emerald-100/80">
                Earlier hands used a bot (unranked). Reset to Lobby to start a
                fresh ranked session for the Leaderboard.
              </p>
            </div>
            {isHost && onReturnToLobby && (
              <button
                type="button"
                onClick={() => onReturnToLobby(true)}
                className="shrink-0 rounded-xl bg-amber-400 px-3 py-1.5 text-[11px] font-black text-slate-950 hover:bg-amber-300"
              >
                Start Ranked Session
              </button>
            )}
          </div>
        )}

        {/* Toggle Reveal All 4 Hands */}
        <button
          type="button"
          onClick={() => setShowAllHands((prev) => !prev)}
          className="mt-3 flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-white/10"
        >
          <span>Inspect All 4 Hands</span>
          {showAllHands ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </button>

        {showAllHands && (
          <div className="mt-2 space-y-2">
            {state.seats.map((seat) => {
              const seatWind = getSeatWind(seat.seatIndex, result.dealerSeat);
              const seatBonuses = result.revealedBonuses[seat.seatIndex];
              return (
                <div
                  key={seat.seatIndex}
                  className="rounded-xl border border-white/10 bg-black/25 p-2"
                >
                  <div className="mb-1 text-[11px] font-bold text-slate-300">
                    {seat.player?.displayName ?? `Seat ${seat.seatIndex + 1}`}{' '}
                    <span className="text-slate-400">
                      ({WIND_BY_ID[seatWind].zh})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-0.5">
                    {result.revealedHands[seat.seatIndex].map((t) => (
                      <MahjongTile key={t.uid} code={t.code} size="xs" />
                    ))}
                    {result.revealedMelds[seat.seatIndex].map((m, idx) => (
                      <div
                        key={idx}
                        className="ml-1 flex items-center gap-0.5 rounded bg-white/10 p-0.5"
                      >
                        {m.tiles.map((t) => (
                          <MahjongTile key={t.uid} code={t.code} size="xs" />
                        ))}
                      </div>
                    ))}
                    {seatBonuses.length > 0 && (
                      <div className="ml-1 flex items-center gap-0.5 rounded border border-rose-400/20 bg-rose-950/35 p-0.5">
                        <span className="px-0.5 text-[8px] font-black text-rose-200">
                          花
                        </span>
                        {seatBonuses.map((b) => {
                          const isSeatMatch = isSeatMatchedBonusTile(
                            b.code,
                            seatWind,
                            state.config.variant
                          );
                          return (
                            <MahjongTile
                              key={b.uid}
                              code={b.code}
                              size="xs"
                              seatMatched={isSeatMatch}
                              dimmed={
                                state.config.variant !== 'mcr' && !isSeatMatch
                              }
                              title={getBonusTileTooltip(
                                b.code,
                                seatWind,
                                state.config.variant,
                                unit
                              )}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Footer Actions */}
        <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-3">
          {mySeat !== null ? (
            <button
              type="button"
              disabled={myReady}
              onClick={onReadyNextHand}
              className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-black transition ${
                myReady
                  ? 'border border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                  : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
              }`}
            >
              <Check className="h-4 w-4" />
              <span>
                {myReady
                  ? `Waiting for Others (${readyCount}/4 Ready)`
                  : `Ready for Next Hand (${readyCount}/4)`}
              </span>
            </button>
          ) : (
            <div className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-white/5 px-3 text-xs font-bold text-slate-300">
              Waiting for players to ready up ({readyCount}/4)
            </div>
          )}

          {isHost && onReturnToLobby && (
            <button
              type="button"
              onClick={() => onReturnToLobby(false)}
              title="Return to room lobby to adjust seats or bots"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 text-xs font-extrabold text-slate-100 hover:bg-white/20"
            >
              <DoorOpen className="h-3.5 w-3.5" />
              <span>Lobby</span>
            </button>
          )}

          {isHost && (
            <button
              type="button"
              onClick={onEndSession}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 text-xs font-extrabold text-rose-200 hover:bg-rose-500/25"
            >
              <Flag className="h-3.5 w-3.5" />
              <span>{isBotTable ? 'End Practice' : 'End & Save'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
