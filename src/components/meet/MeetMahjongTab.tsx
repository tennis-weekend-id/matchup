import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowLeftRight,
  Camera,
  Compass,
  Crown,
  Gamepad2,
  HelpCircle,
  MinusCircle,
  Pencil,
  Plus,
  RotateCcw,
  Settings2,
  Trophy,
  Zap,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  createVirtualMahjongRoom,
  isMahjongWorkerConfigured,
  subscribeVirtualRoomDirectoryDoc,
} from '../../lib/mahjongVirtualService';
import { isTileScannerAvailable } from '../../lib/mahjong/tileVisionService';
import { ConfirmModal } from '../ConfirmModal';
import { MahjongInstantModal } from '../mahjong/MahjongInstantModal';
import { MahjongHandGuideModal } from '../mahjong/MahjongHandGuideModal';
import { MahjongReplacePlayerModal } from '../mahjong/MahjongReplacePlayerModal';
import { MahjongSeatSetupCard } from '../mahjong/MahjongSeatSetupCard';
import { MahjongWinModal } from '../mahjong/MahjongWinModal';
import {
  ANIMAL_TILES,
  INSTANT_KIND_META,
  MAHJONG_WINDS,
  WIND_BY_ID,
  computeMahjongMeetSummary,
  computeMahjongMultiTableMeetSummary,
  computeMahjongTableState,
  filterMahjongEventsForTable,
  formatMahjongBreakdownItemLabel,
  formatTileLabel,
  getEffectiveMahjongBreakdown,
  getMahjongVariantLabel,
  getOtherTablesSeatedPlayerMap,
  getScoreUnitLabel,
  getSeatWind,
  hasLaterActiveHandEventsOnTable,
  isMahjongSeatReplaceEvent,
  resolveMahjongEventSeatTimeline,
  resolveMahjongTables,
  resolveMahjongWinHandName,
  resolveMeetMahjongConfig,
  type MahjongWinEditPayload,
} from '../../lib/mahjong';
import { formatCompactTimeRange } from '../../lib/sports';
import type {
  MahjongBaoReason,
  MahjongBreakdownItem,
  MahjongEvent,
  MahjongHandComposition,
  MahjongInstantKind,
  MahjongPlayerRef,
  MahjongPlayerSummary,
  MahjongSeat,
  MahjongSeatIndex,
  MahjongWinMethod,
  MahjongWinSelection,
  Meet,
  Participant,
  VirtualRoomDirectoryDoc,
} from '../../types';

export function MeetMahjongTab({
  meet,
  joined,
  allParticipants,
  waitlistIdSet,
  events,
  currentUserId,
  isHost = false,
  canScore,
  canEditWin,
  isCompleted,
  busy = false,
  onSaveSeats,
  onReplacePlayer,
  onRecordWin,
  onEditWin,
  onRecordInstant,
  onRecordDraw,
  onVoidEvent,
  onGoToRoster,
  onManageTables,
}: {
  meet: Meet;
  joined: Participant[];
  allParticipants: Participant[];
  waitlistIdSet?: ReadonlySet<string>;
  events: MahjongEvent[];
  currentUserId?: string;
  isHost?: boolean;
  canScore: boolean;
  canEditWin?: boolean;
  isCompleted: boolean;
  busy?: boolean;
  onSaveSeats: (seats: MahjongSeat[], tableId: string) => Promise<void>;
  onReplacePlayer: (
    seatIndex: MahjongSeatIndex,
    incoming: MahjongPlayerRef,
    tableId: string
  ) => Promise<void>;
  onRecordWin: (payload: {
    tableId: string;
    winnerSeat: MahjongSeatIndex;
    winMethod: MahjongWinMethod;
    shooterSeat: MahjongSeatIndex | null;
    baoSeat: MahjongSeatIndex | null;
    baoReason: MahjongBaoReason | null;
    selection: MahjongWinSelection;
    composition: MahjongHandComposition | null;
    breakdown: MahjongBreakdownItem[];
    primaryHandName: string;
    calculatedScore: number;
    effectiveScore: number;
    overrideScore: number | null;
    overrideNote: string | null;
    basePoints: number;
    deltas: [number, number, number, number];
    roundNumber: number;
    tableWind: 'east' | 'south' | 'west' | 'north';
    dealerSeat: MahjongSeatIndex;
  }) => Promise<void>;
  onEditWin: (eventId: string, payload: MahjongWinEditPayload) => Promise<void>;
  onRecordInstant: (payload: {
    tableId: string;
    instantKind: MahjongInstantKind;
    receiverSeat: MahjongSeatIndex;
    payerSeat: MahjongSeatIndex | null;
    fromDeal: boolean;
    unitAmount: number;
    deltas: [number, number, number, number];
    roundNumber: number;
    tableWind: 'east' | 'south' | 'west' | 'north';
    dealerSeat: MahjongSeatIndex;
  }) => Promise<void>;
  onRecordDraw: (payload: {
    tableId: string;
    roundNumber: number;
    tableWind: 'east' | 'south' | 'west' | 'north';
    dealerSeat: MahjongSeatIndex;
  }) => Promise<void>;
  onVoidEvent: (eventId: string) => Promise<void>;
  onGoToRoster: () => void;
  onManageTables?: () => void;
}) {
  const config = useMemo(
    () => resolveMeetMahjongConfig(meet.scoringPresetId, meet.mahjongConfig),
    [meet.scoringPresetId, meet.mahjongConfig]
  );
  const tables = useMemo(
    () => resolveMahjongTables(meet, events),
    [meet, events]
  );

  const [selectedTableId, setSelectedTableId] = useState<string>(() => {
    if (currentUserId) {
      const myTable = tables.find((t) =>
        t.seats?.some((s) => s.playerId === currentUserId)
      );
      if (myTable) return myTable.tableId;
    }
    return tables[0]?.tableId ?? 'table-1';
  });

  const activeTable = useMemo(
    () => tables.find((t) => t.tableId === selectedTableId) ?? tables[0],
    [tables, selectedTableId]
  );

  const [editingSeats, setEditingSeats] = useState(false);
  const [replaceSeatTarget, setReplaceSeatTarget] =
    useState<MahjongSeatIndex | null>(null);
  const [showWinModal, setShowWinModal] = useState(false);
  const [pendingScanFile, setPendingScanFile] = useState<File | null>(null);
  const [editWinTarget, setEditWinTarget] = useState<MahjongEvent | null>(null);
  const quickScanInputRef = useRef<HTMLInputElement | null>(null);
  const tileScannerAvailable = isTileScannerAvailable();
  const [showInstantModal, setShowInstantModal] = useState(false);
  const [showHandGuide, setShowHandGuide] = useState(false);
  const [confirmDraw, setConfirmDraw] = useState(false);
  const [voidTarget, setVoidTarget] = useState<MahjongEvent | null>(null);
  const [showVoided, setShowVoided] = useState(false);
  const [launchingVirtual, setLaunchingVirtual] = useState(false);
  const [linkedRoom, setLinkedRoom] = useState<VirtualRoomDirectoryDoc | null>(
    null
  );
  const [linkedRoomLoaded, setLinkedRoomLoaded] = useState(false);
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const toast = useToast();
  const workerConfigured = isMahjongWorkerConfigured();

  useEffect(() => {
    if (!meet.virtualRoomId) {
      setLinkedRoom(null);
      setLinkedRoomLoaded(true);
      return;
    }
    setLinkedRoomLoaded(false);
    return subscribeVirtualRoomDirectoryDoc(
      meet.virtualRoomId,
      (docData) => {
        setLinkedRoom(docData);
        setLinkedRoomLoaded(true);
      },
      () => {
        setLinkedRoom(null);
        setLinkedRoomLoaded(true);
      }
    );
  }, [meet.virtualRoomId]);

  const hasLiveVirtualRoom = Boolean(
    meet.virtualRoomId &&
      (!linkedRoomLoaded || (linkedRoom && linkedRoom.status !== 'ended'))
  );
  const hasEndedVirtualRoom = Boolean(
    meet.virtualRoomId && linkedRoomLoaded && linkedRoom?.status === 'ended'
  );

  async function handleLaunchNewVirtualTable() {
    if (!user || !profile) return;
    setLaunchingVirtual(true);
    try {
      const room = await createVirtualMahjongRoom({
        title: meet.title,
        config,
        spectatorOpenHands: false,
        turnTimeLimitSec: 30,
        host: { uid: user.uid, displayName: profile.displayName },
        existingMeetId: meet.id,
        tableId: activeTableId,
      });
      toast.success(`Virtual Table ${room.roomCode} opened!`);
      navigate(`/mahjong/rooms/${room.id}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to open virtual table.'
      );
      setLaunchingVirtual(false);
    }
  }

  async function handleLaunchOrEnterVirtualTable() {
    if (hasLiveVirtualRoom && meet.virtualRoomId) {
      navigate(`/mahjong/rooms/${meet.virtualRoomId}`);
      return;
    }
    await handleLaunchNewVirtualTable();
  }

  const virtualBanner =
    !isCompleted &&
    (hasLiveVirtualRoom ||
      hasEndedVirtualRoom ||
      (isHost && workerConfigured)) ? (
      <section className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-600 to-teal-700 p-3 text-white shadow-2xs dark:border-emerald-800/70">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
            <Gamepad2 className="h-4 w-4 text-emerald-100" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black">
              {hasLiveVirtualRoom
                ? `Virtual Table Active${meet.virtualRoomCode ? ` · ${meet.virtualRoomCode}` : ''}`
                : hasEndedVirtualRoom
                ? `Virtual Session Ended${meet.virtualRoomCode ? ` · ${meet.virtualRoomCode}` : ''}`
                : 'Play Virtually in Browser'}
            </p>
            <p className="truncate text-[11px] text-emerald-100/90">
              {hasLiveVirtualRoom
                ? 'Join a seat or spectate live — hands auto-sync to this meet'
                : hasEndedVirtualRoom
                ? 'Reopen the previous room lobby or launch a fresh virtual table'
                : 'Launch a 4-player live web table using these exact rules'}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {hasEndedVirtualRoom && meet.virtualRoomId && (
            <button
              type="button"
              onClick={() => navigate(`/mahjong/rooms/${meet.virtualRoomId}`)}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border border-white/25 bg-white/15 px-3 text-xs font-extrabold text-white transition hover:bg-white/25"
            >
              Reopen Room →
            </button>
          )}
          {(hasLiveVirtualRoom || (isHost && workerConfigured)) && (
            <button
              type="button"
              disabled={launchingVirtual}
              onClick={() => void handleLaunchOrEnterVirtualTable()}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-black text-emerald-900 shadow-xs transition hover:bg-emerald-50 disabled:opacity-60"
            >
              {launchingVirtual
                ? 'Opening...'
                : hasLiveVirtualRoom
                ? 'Enter Table →'
                : hasEndedVirtualRoom
                ? 'New Table'
                : 'Launch Virtual'}
            </button>
          )}
        </div>
      </section>
    ) : null;

  useEffect(() => {
    setEditingSeats(false);
    setReplaceSeatTarget(null);
    setShowWinModal(false);
    setPendingScanFile(null);
    setEditWinTarget(null);
    setShowInstantModal(false);
    setConfirmDraw(false);
    setVoidTarget(null);
  }, [activeTable?.tableId]);

  function handleQuickScanFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    e.target.value = '';
    if (!file) return;
    setPendingScanFile(file);
    setShowWinModal(true);
  }

  const isMcr = config.variant === 'mcr';
  const unit = getScoreUnitLabel(config.variant);
  const isMultiTable = tables.length > 1;
  const activeTableId = activeTable.tableId;

  const tableEvents = useMemo(
    () => filterMahjongEventsForTable(events, activeTableId, tables),
    [events, activeTableId, tables]
  );

  const seats = useMemo(
    () =>
      activeTable.seats && activeTable.seats.length === 4
        ? [...activeTable.seats].sort((a, b) => a.seatIndex - b.seatIndex)
        : null,
    [activeTable.seats]
  );

  const busyOnOtherTables = useMemo(
    () => getOtherTablesSeatedPlayerMap(tables, activeTableId),
    [tables, activeTableId]
  );

  const tableState = useMemo(
    () => computeMahjongTableState(tableEvents, config),
    [tableEvents, config]
  );

  const tableSummary = useMemo(
    () => (seats ? computeMahjongMeetSummary(seats, tableEvents, config) : null),
    [seats, tableEvents, config]
  );

  const multiTableSummary = useMemo(
    () =>
      isMultiTable
        ? computeMahjongMultiTableMeetSummary(tables, events, config)
        : null,
    [isMultiTable, tables, events, config]
  );

  const tableBadgeStates = useMemo(
    () =>
      tables.map((t) => {
        const tEvents = filterMahjongEventsForTable(events, t.tableId, tables);
        const state = t.seats ? computeMahjongTableState(tEvents, config) : null;
        return {
          table: t,
          state,
        };
      }),
    [tables, events, config]
  );

  const seatTimeline = useMemo(
    () => (seats ? resolveMahjongEventSeatTimeline(seats, tableEvents) : null),
    [seats, tableEvents]
  );

  const playerSummaryById = useMemo(() => {
    const map = new Map<string, MahjongPlayerSummary>();
    for (const p of tableSummary?.players ?? []) {
      map.set(p.playerId, p);
    }
    return map;
  }, [tableSummary]);

  const meetPlayerSummaryById = useMemo(() => {
    const map = new Map<string, MahjongPlayerSummary>();
    for (const p of multiTableSummary?.meetSummary?.players ??
      tableSummary?.players ??
      []) {
      map.set(p.playerId, p);
    }
    return map;
  }, [multiTableSummary, tableSummary]);

  const retiredPlayers = useMemo(
    () => (tableSummary?.players ?? []).filter((p) => p.isSeated === false),
    [tableSummary]
  );

  const activeEvents = useMemo(
    () => tableEvents.filter((e) => !e.voided),
    [tableEvents]
  );
  const latestActiveEventId =
    activeEvents.length > 0 ? activeEvents[activeEvents.length - 1].id : null;
  const visibleEvents = useMemo(
    () => [...(showVoided ? tableEvents : activeEvents)].reverse(),
    [tableEvents, activeEvents, showVoided]
  );

  const canAct = canScore && !isCompleted;
  const effectiveCanEditWin = canEditWin ?? canAct;
  const canEditSeats = canAct && activeEvents.length === 0;

  const tableSwitcher = isMultiTable ? (
    <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Tables ({tables.length})
        </span>
        {isHost && onManageTables && (
          <button
            type="button"
            onClick={onManageTables}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/60"
          >
            <Plus className="h-3 w-3" />
            Manage Tables
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {tableBadgeStates.map(({ table, state }) => {
          const isActive = table.tableId === activeTableId;
          const wind = state ? WIND_BY_ID[state.tableWind] : null;
          const isMyTable = Boolean(
            currentUserId &&
              table.seats?.some((s) => s.playerId === currentUserId)
          );
          return (
            <button
              key={table.tableId}
              type="button"
              onClick={() => setSelectedTableId(table.tableId)}
              className={`flex flex-col rounded-xl border px-2.5 py-2 text-left transition ${
                isActive
                  ? 'border-emerald-600 bg-emerald-600 text-white shadow-2xs'
                  : 'border-slate-200 bg-slate-50/80 text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-xs font-extrabold">
                  {table.label}
                </span>
                {isMyTable && (
                  <span
                    className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-black uppercase ${
                      isActive
                        ? 'bg-emerald-700 text-emerald-100'
                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300'
                    }`}
                  >
                    You
                  </span>
                )}
              </div>
              <div
                className={`mt-0.5 flex items-center justify-between gap-1 text-[10px] font-bold ${
                  isActive
                    ? 'text-emerald-100'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <span>
                  {state && wind
                    ? `R${state.roundNumber} · ${wind.zh} (${state.totalHands}h)`
                    : 'Setup seats'}
                </span>
                {table.isArchivedBooking ? (
                  <span className="rounded bg-amber-100 px-1 text-[9px] text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
                    Archived
                  </span>
                ) : table.booking ? (
                  <span className="truncate opacity-80">
                    {formatCompactTimeRange(
                      table.booking.startHour,
                      table.booking.durationHours
                    )}
                  </span>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  ) : null;

  if (!seats || editingSeats) {
    return (
      <div className="space-y-3">
        {virtualBanner}
        {tableSwitcher}
        {seats && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setEditingSeats(false)}
              className="text-xs font-bold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            >
              Cancel Seat Edit
            </button>
          </div>
        )}
        <MahjongSeatSetupCard
          key={activeTableId}
          participants={joined}
          initialSeats={seats ?? undefined}
          tableLabel={isMultiTable || activeTable.booking ? activeTable.label : undefined}
          busyByPlayerId={busyOnOtherTables}
          canEdit={canAct}
          busy={busy}
          onSaveSeats={async (nextSeats) => {
            await onSaveSeats(nextSeats, activeTableId);
            setEditingSeats(false);
          }}
          onGoToRoster={onGoToRoster}
        />
      </div>
    );
  }

  const tableWindMeta = WIND_BY_ID[tableState.tableWind];
  const dealerInfo = seats[tableState.dealerSeat];
  const startingEastInfo = seats[0];

  return (
    <div className="space-y-4">
      {virtualBanner}
      {tableSwitcher}

      {/* Live Round & Table Wind Status Banner */}
      <section className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/90 via-white to-white p-3.5 shadow-2xs dark:border-emerald-800/70 dark:from-emerald-950/40 dark:via-slate-900 dark:to-slate-900">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-2xl bg-emerald-700 text-white shadow-xs">
              <span className="text-lg font-black leading-none">
                {tableWindMeta.zh}
              </span>
              <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-100">
                {tableWindMeta.label}
              </span>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(isMultiTable || activeTable.booking) && (
                  <span className="rounded-md bg-emerald-700 px-1.5 py-0.5 text-[10px] font-black text-white">
                    {activeTable.label}
                  </span>
                )}
                <span className="text-sm font-black text-slate-900 dark:text-slate-100">
                  Round {tableState.roundNumber} · {tableWindMeta.label} Wind
                </span>
                {tableState.streak > 0 && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                    连庄 ×{tableState.streak}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                East (Dealer):{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {dealerInfo.displayName}
                </strong>{' '}
                · Start East: {startingEastInfo.displayName}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowHandGuide(true)}
              aria-label="Winning Hand Guide"
              title="Winning Hand Guide (SG / HK / MCR)"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>
            {canEditSeats ? (
              <button
                type="button"
                onClick={() => setEditingSeats(true)}
                aria-label="Edit seats"
                title="Edit seats"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <Settings2 className="h-3.5 w-3.5" />
              </button>
            ) : canAct ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setReplaceSeatTarget(tableState.dealerSeat)}
                aria-label="Replace seated player"
                title="Replace seated player"
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border border-sky-200 bg-white px-2.5 text-[11px] font-bold text-sky-700 hover:bg-sky-50 disabled:opacity-50 dark:border-sky-800 dark:bg-slate-800 dark:text-sky-300 dark:hover:bg-sky-950/50"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Replace
              </button>
            ) : null}
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-emerald-100 pt-2 text-[10px] font-bold text-slate-600 dark:border-emerald-900/50 dark:text-slate-400">
          <span className="rounded-md bg-white px-2 py-0.5 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
            {getMahjongVariantLabel(config.variant)}
          </span>
          <span className="rounded-md bg-white px-2 py-0.5 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
            {config.minScore === 0
              ? '0 Min Allowed'
              : `Min ${config.minScore} ${unit}`}
          </span>
          <span className="rounded-md bg-white px-2 py-0.5 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
            {config.maxCap > 0 ? `Cap ${config.maxCap} ${unit}` : 'No Cap'}
          </span>
          {config.variant === 'hongkong' && (
            <span className="rounded-md bg-white px-2 py-0.5 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
              {(config.hkPayoutMode ?? 'full_shooter') === 'full_shooter'
                ? 'Full-Shooter (全銃)'
                : 'Half-Shooter (半銃)'}
            </span>
          )}
          {isMcr && (
            <span className="rounded-md bg-white px-2 py-0.5 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
              Fixed Rotation · Fan + 8
            </span>
          )}
          {config.pointMultiplier > 1 && (
            <span className="rounded-md bg-amber-50 px-2 py-0.5 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800">
              {config.pointMultiplier}× Stakes
            </span>
          )}
        </div>
      </section>

      {/* 2x2 Live Player Score Cards */}
      <section className="grid grid-cols-2 gap-2.5">
        {seats.map((seat) => {
          const sw = WIND_BY_ID[getSeatWind(seat.seatIndex, tableState.dealerSeat)];
          const isDealer = seat.seatIndex === tableState.dealerSeat;
          const isStartEast = seat.seatIndex === 0;
          const net = playerSummaryById.get(seat.playerId)?.netPoints ?? 0;
          const currentPoints = config.startingScore + net;

          return (
            <div
              key={seat.seatIndex}
              className={`rounded-2xl border p-3 shadow-2xs transition ${
                isDealer
                  ? 'border-amber-300 bg-amber-50/50 dark:border-amber-700/70 dark:bg-amber-950/25'
                  : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[10px] font-black ${
                    isDealer
                      ? 'bg-amber-400 text-amber-950'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {isDealer && <Crown className="h-2.5 w-2.5" />}
                  {sw.zh} {sw.label}
                </span>
                <div className="flex items-center gap-1">
                  {isStartEast && (
                    <span
                      title="Starting East seat — Table Wind advances when dealer rotates back here"
                      className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300"
                    >
                      <Compass className="h-2.5 w-2.5" />
                      Start
                    </span>
                  )}
                  {canAct && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setReplaceSeatTarget(seat.seatIndex)}
                      aria-label={`Replace ${seat.displayName}`}
                      title={`Replace ${seat.displayName}`}
                      className="flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 hover:bg-sky-50 hover:text-sky-600 disabled:opacity-40 dark:hover:bg-sky-950/50 dark:hover:text-sky-400"
                    >
                      <ArrowLeftRight className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-2 truncate text-sm font-extrabold text-slate-900 dark:text-slate-100">
                {seat.displayName}
              </div>

              <div className="mt-1.5 flex items-baseline justify-between gap-1">
                <span className="text-xl font-black tabular-nums text-slate-900 dark:text-slate-100">
                  {currentPoints}
                </span>
                <span
                  className={`text-xs font-extrabold tabular-nums ${
                    net > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : net < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-400'
                  }`}
                >
                  {net > 0 ? `+${net}` : net}
                </span>
              </div>
              <div className="mt-0.5 text-[10px] text-slate-400 dark:text-slate-500">
                {isMcr
                  ? `Seat Wind: ${sw.label} (${sw.zh})`
                  : `Flower #${sw.flowerNum} (${sw.flowerZh}/${sw.seasonZh})`}
              </div>
            </div>
          );
        })}
      </section>

      {/* Retired / Subbed-Out Players Strip */}
      {retiredPlayers.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-slate-50/80 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
            <span className="font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Subbed out
            </span>
            {retiredPlayers.map((p) => (
              <span
                key={p.playerId}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 font-bold text-slate-700 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700"
              >
                <span className="max-w-[9rem] truncate">{p.displayName}</span>
                <span
                  className={`font-black tabular-nums ${
                    p.netPoints > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : p.netPoints < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-400'
                  }`}
                >
                  {p.netPoints > 0 ? `+${p.netPoints}` : p.netPoints}
                </span>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Live Action Bar */}
      {canAct && (
        <div className="space-y-2">
          <input
            ref={quickScanInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleQuickScanFileChange}
            className="hidden"
          />
          <div className="grid grid-cols-5 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setPendingScanFile(null);
                setShowWinModal(true);
              }}
              className={`flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-sm font-extrabold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50 ${
                tileScannerAvailable ? 'col-span-3' : 'col-span-5'
              }`}
            >
              <Trophy className="h-4 w-4" />
              Record Win (胡)
            </button>
            {tileScannerAvailable && (
              <button
                type="button"
                disabled={busy}
                onClick={() => quickScanInputRef.current?.click()}
                className="col-span-2 flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-extrabold text-indigo-900 shadow-2xs transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800/80 dark:bg-indigo-950/50 dark:text-indigo-200 dark:hover:bg-indigo-950/80"
              >
                <Camera className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                Scan Tiles
              </button>
            )}
          </div>
          <div
            className={`grid gap-2 ${isMcr ? 'grid-cols-1' : 'grid-cols-2'}`}
          >
            {!isMcr && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowInstantModal(true)}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-amber-300 bg-amber-50 px-3 text-xs font-extrabold text-amber-900 transition hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
              >
                <Zap className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                Kong / Bonus
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDraw(true)}
              className="flex min-h-[44px] items-center justify-center gap-1 rounded-2xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <MinusCircle className="h-3.5 w-3.5" />
              Draw
            </button>
          </div>
        </div>
      )}

      {/* Round Ledger */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isMultiTable ? `${activeTable.label} Ledger` : 'Round Ledger'} (
            {activeEvents.length})
          </h3>
          {tableEvents.length > activeEvents.length && (
            <button
              type="button"
              onClick={() => setShowVoided((prev) => !prev)}
              className="text-[11px] font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              {showVoided
                ? 'Hide voided'
                : `Show voided (${tableEvents.length - activeEvents.length})`}
            </button>
          )}
        </div>

        {visibleEvents.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center dark:border-slate-700 dark:bg-slate-900">
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
              No rounds recorded yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Tap &quot;Record Win&quot; after a hand or &quot;Kong / Bonus&quot; for instant payouts.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {visibleEvents.map((ev) => {
              const evSeats = seatTimeline?.seatsAtEventId.get(ev.id) ?? seats;
              const evWind = WIND_BY_ID[ev.tableWind];
              const isWin = ev.type === 'win';
              const isInstant = ev.type === 'instant';
              const isDraw = ev.type === 'draw';
              const isSeatReplace = isMahjongSeatReplaceEvent(ev);
              const winnerName =
                ev.winnerSeat !== undefined
                  ? evSeats[ev.winnerSeat]?.displayName
                  : null;
              const shooterName =
                ev.winMethod === 'discard' && ev.shooterSeat !== undefined && ev.shooterSeat !== null
                  ? evSeats[ev.shooterSeat]?.displayName
                  : ev.winMethod === 'bao' && ev.baoSeat !== undefined && ev.baoSeat !== null
                  ? evSeats[ev.baoSeat]?.displayName
                  : null;
              const receiverName =
                ev.receiverSeat !== undefined
                  ? evSeats[ev.receiverSeat]?.displayName
                  : null;
              const instantMeta = ev.instantKind
                ? INSTANT_KIND_META[ev.instantKind]
                : null;
              const replacedSeatWind = isSeatReplace
                ? WIND_BY_ID[getSeatWind(ev.replacedSeat, ev.dealerSeat)]
                : null;
              const evHandName = isWin ? resolveMahjongWinHandName(ev) : null;
              const evBreakdown = isWin ? getEffectiveMahjongBreakdown(ev) : [];
              const canEditThisEvent =
                isWin && !ev.voided && effectiveCanEditWin;
              const canVoidThisEvent =
                canAct &&
                !ev.voided &&
                (!isSeatReplace || ev.id === latestActiveEventId);

              return (
                <article
                  key={ev.id}
                  className={`rounded-2xl border p-3 transition ${
                    ev.voided
                      ? 'border-slate-200 bg-slate-50/70 opacity-60 dark:border-slate-800 dark:bg-slate-900/50'
                      : 'border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-black text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          R{ev.roundNumber} · {evWind.zh}
                        </span>
                        {isWin && (
                          <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">
                            {ev.effectiveScore ?? 0} {unit}
                          </span>
                        )}
                        {ev.editedAt && !ev.voided && (
                          <span
                            title={
                              ev.editedByName
                                ? `Edited by ${ev.editedByName}`
                                : 'Edited entry'
                            }
                            className="rounded-md bg-sky-100 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-800 dark:bg-sky-950/80 dark:text-sky-300"
                          >
                            Edited
                          </span>
                        )}
                        {isInstant && (
                          <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
                            Instant
                          </span>
                        )}
                        {isDraw && (
                          <span className="rounded-md bg-slate-200 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            Draw (流局)
                          </span>
                        )}
                        {isSeatReplace && (
                          <span className="rounded-md bg-sky-100 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-800 dark:bg-sky-950/80 dark:text-sky-300">
                            Player Swap
                          </span>
                        )}
                        {ev.voided && (
                          <span className="rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-rose-700 dark:bg-rose-950/80 dark:text-rose-300">
                            Voided
                          </span>
                        )}
                      </div>

                      <div
                        className={`mt-1 text-xs font-extrabold text-slate-900 dark:text-slate-100 ${
                          ev.voided ? 'line-through' : ''
                        }`}
                      >
                        {isWin && (
                          <>
                            {winnerName} won · {evHandName || 'Hand'}
                            {ev.winMethod === 'self_draw'
                              ? ' (Self-Draw)'
                              : ev.winMethod === 'bao'
                              ? ` (Pay-All by ${shooterName ?? 'opponent'})`
                              : ` (off ${shooterName ?? 'discard'})`}
                          </>
                        )}
                        {isInstant && instantMeta && (
                          <>
                            {receiverName} · {instantMeta.label} ({instantMeta.zh})
                            {ev.fromDeal ? ' ×2 Deal' : ''}
                          </>
                        )}
                        {isDraw && 'Draw Round — no payout'}
                        {isSeatReplace && replacedSeatWind && (
                          <>
                            {ev.outgoingPlayer.displayName} retired →{' '}
                            {ev.incomingPlayer.displayName} took Seat{' '}
                            {ev.replacedSeat + 1} ({replacedSeatWind.zh}{' '}
                            {replacedSeatWind.label})
                          </>
                        )}
                      </div>

                      {isWin && evBreakdown.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {evBreakdown.map((b, idx) => (
                            <span
                              key={`${b.id}-${idx}`}
                              className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            >
                              {formatMahjongBreakdownItemLabel(b)} +{b.value}
                            </span>
                          ))}
                        </div>
                      )}

                      {isWin && ev.composition && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1">
                          {ev.composition.melds.map((m, idx) => (
                            <span
                              key={idx}
                              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              {m.tiles.map(formatTileLabel).join('')}
                            </span>
                          ))}
                          {ev.composition.pair && (
                            <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                              {formatTileLabel(ev.composition.pair)}
                              {formatTileLabel(ev.composition.pair)}
                            </span>
                          )}
                          {ev.composition.freeTiles &&
                            ev.composition.freeTiles.length > 0 && (
                              <span className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-800 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
                                {ev.composition.freeTiles
                                  .map(formatTileLabel)
                                  .join(' ')}
                              </span>
                            )}
                          {ev.composition.flowers.map((f) => (
                            <span
                              key={`fl-${f}`}
                              className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                            >
                              {MAHJONG_WINDS[f - 1]?.flowerZh}
                              {f}
                            </span>
                          ))}
                          {ev.composition.seasons.map((s) => (
                            <span
                              key={`se-${s}`}
                              className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300"
                            >
                              {MAHJONG_WINDS[s - 1]?.seasonZh}
                              {s}
                            </span>
                          ))}
                          {(ev.composition.animals ?? []).map((a) => {
                            const am = ANIMAL_TILES.find((item) => item.id === a);
                            return (
                              <span
                                key={`an-${a}`}
                                className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                              >
                                {am?.zh ?? a}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {(canEditThisEvent || canVoidThisEvent) && (
                      <div className="flex shrink-0 items-center gap-0.5">
                        {canEditThisEvent && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setEditWinTarget(ev)}
                            aria-label="Edit winning hand"
                            title="Edit winning hand"
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-emerald-50 hover:text-emerald-600 disabled:opacity-40 dark:hover:bg-emerald-950/50 dark:hover:text-emerald-400"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canVoidThisEvent && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setVoidTarget(ev)}
                            aria-label="Void entry"
                            title={
                              isSeatReplace
                                ? 'Undo player replacement'
                                : 'Void / Undo entry'
                            }
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Per-player deltas */}
                  {!isDraw && !isSeatReplace && (
                    <div className="mt-2 grid grid-cols-4 gap-1 border-t border-slate-100 pt-2 dark:border-slate-800">
                      {evSeats.map((s) => {
                        const d = ev.deltas[s.seatIndex];
                        return (
                          <div
                            key={s.seatIndex}
                            className="truncate text-center text-[11px]"
                          >
                            <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                              {s.displayName}
                            </div>
                            <div
                              className={`font-extrabold tabular-nums ${
                                d > 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : d < 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-400'
                              }`}
                            >
                              {d > 0 ? `+${d}` : d}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {showWinModal && (
        <MahjongWinModal
          seats={seats}
          roundNumber={tableState.roundNumber}
          tableWind={tableState.tableWind}
          dealerSeat={tableState.dealerSeat}
          config={config}
          initialScanFile={pendingScanFile}
          onSave={async (payload) => {
            await onRecordWin({
              ...payload,
              tableId: activeTableId,
              roundNumber: tableState.roundNumber,
              tableWind: tableState.tableWind,
              dealerSeat: tableState.dealerSeat,
            });
          }}
          onClose={() => {
            setShowWinModal(false);
            setPendingScanFile(null);
          }}
        />
      )}

      {editWinTarget && (
        <MahjongWinModal
          key={editWinTarget.id}
          seats={seatTimeline?.seatsAtEventId.get(editWinTarget.id) ?? seats}
          roundNumber={editWinTarget.roundNumber}
          tableWind={editWinTarget.tableWind}
          dealerSeat={editWinTarget.dealerSeat}
          config={config}
          initialEvent={editWinTarget}
          hasLaterHandEvents={hasLaterActiveHandEventsOnTable(
            tableEvents,
            editWinTarget.id
          )}
          onSave={async (payload) => {
            await onEditWin(editWinTarget.id, payload);
          }}
          onClose={() => setEditWinTarget(null)}
        />
      )}

      {showInstantModal && (
        <MahjongInstantModal
          seats={seats}
          dealerSeat={tableState.dealerSeat}
          config={config}
          onSave={async (payload) => {
            await onRecordInstant({
              ...payload,
              tableId: activeTableId,
              roundNumber: tableState.roundNumber,
              tableWind: tableState.tableWind,
              dealerSeat: tableState.dealerSeat,
            });
          }}
          onClose={() => setShowInstantModal(false)}
        />
      )}

      <ConfirmModal
        open={confirmDraw}
        title={`Record Draw Round (${
          isMultiTable ? `${activeTable.label} · ` : ''
        }R${tableState.roundNumber})?`}
        message={
          !isMcr && config.drawRule === 'stay'
            ? `No points change. Round advances to R${
                tableState.roundNumber + 1
              } and ${dealerInfo.displayName} stays as East dealer (连庄).`
            : `No points change. Round advances to R${
                tableState.roundNumber + 1
              } and East dealer rotates to the next player.`
        }
        confirmLabel="Record Draw"
        tone="primary"
        busy={busy}
        onCancel={() => setConfirmDraw(false)}
        onConfirm={async () => {
          setConfirmDraw(false);
          await onRecordDraw({
            tableId: activeTableId,
            roundNumber: tableState.roundNumber,
            tableWind: tableState.tableWind,
            dealerSeat: tableState.dealerSeat,
          });
        }}
      />

      {replaceSeatTarget !== null && (
        <MahjongReplacePlayerModal
          seats={seats}
          tableLabel={isMultiTable || activeTable.booking ? activeTable.label : undefined}
          busyByPlayerId={busyOnOtherTables}
          initialSeatIndex={replaceSeatTarget}
          allParticipants={allParticipants}
          waitlistIdSet={waitlistIdSet}
          playerSummaryById={meetPlayerSummaryById}
          roundNumber={tableState.roundNumber}
          tableWind={tableState.tableWind}
          dealerSeat={tableState.dealerSeat}
          startingScore={config.startingScore}
          onReplace={(seatIndex, incoming) =>
            onReplacePlayer(seatIndex, incoming, activeTableId)
          }
          onGoToRoster={onGoToRoster}
          onClose={() => setReplaceSeatTarget(null)}
        />
      )}

      <ConfirmModal
        open={Boolean(voidTarget)}
        title={
          voidTarget && isMahjongSeatReplaceEvent(voidTarget)
            ? 'Undo Player Replacement?'
            : 'Void This Entry?'
        }
        message={
          voidTarget && isMahjongSeatReplaceEvent(voidTarget)
            ? `This will void the swap and restore ${voidTarget.outgoingPlayer.displayName} back into Seat ${
                voidTarget.replacedSeat + 1
              }.`
            : 'Voiding removes this transaction from scores and recalculates round/dealer state while preserving an audit record.'
        }
        confirmLabel={
          voidTarget && isMahjongSeatReplaceEvent(voidTarget)
            ? 'Undo Replacement'
            : 'Void Entry'
        }
        busy={busy}
        onCancel={() => setVoidTarget(null)}
        onConfirm={async () => {
          if (!voidTarget) return;
          const id = voidTarget.id;
          setVoidTarget(null);
          await onVoidEvent(id);
        }}
      />

      <MahjongHandGuideModal
        open={showHandGuide}
        initialVariant={config.variant}
        onClose={() => setShowHandGuide(false)}
      />
    </div>
  );
}
