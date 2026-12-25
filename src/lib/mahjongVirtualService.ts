import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import {
  computeMahjongMultiTableMeetSummary,
  getDefaultMahjongConfig,
  resolveMahjongTables,
  resolveMeetMahjongConfig,
} from './mahjong';
import {
  ROOM_PASSWORD_MAX_LENGTH,
  ROOM_PASSWORD_MIN_LENGTH,
  hasBotSeats,
  type CreateVirtualRoomWorkerPayload,
} from './mahjong/virtual';
import {
  buildGmt7StartsAtMs,
  formatIsoDateInGmt7,
} from './meetStatus';
import type {
  MahjongConfig,
  MahjongEvent,
  MahjongSeat,
  MahjongTableRecord,
  Meet,
  Participant,
  ScoringPresetId,
  VirtualClientViewState,
  VirtualRoomDirectoryDoc,
  VirtualRoomDirectorySeatSummary,
} from '../types';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function getMahjongWorkerBaseUrl(): string {
  const raw = import.meta.env.VITE_MAHJONG_WS_URL;
  return typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '';
}

export function isMahjongWorkerConfigured(): boolean {
  return Boolean(getMahjongWorkerBaseUrl());
}

export function toWebSocketUrl(httpBaseUrl: string, path: string): string {
  const normalized = httpBaseUrl.replace(/\/+$/, '');
  const wsBase = normalized.startsWith('https://')
    ? `wss://${normalized.slice('https://'.length)}`
    : normalized.startsWith('http://')
    ? `ws://${normalized.slice('http://'.length)}`
    : normalized;
  return `${wsBase}${path}`;
}

export function generateRoomCode(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 6; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let chars = '';
  for (let i = 0; i < 6; i++) {
    chars += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return chars;
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

/**
 * Deterministic Meet ID for standalone virtual rooms so lazy Meet creation and
 * retries are 100% idempotent, and reopening a room (`sessionNumber + 1`)
 * automatically archives the previous Meet and creates a fresh one.
 */
export function buildLazyVirtualMeetId(
  roomId: string,
  sessionNumber = 1
): string {
  const safeSession = Math.max(1, Math.trunc(sessionNumber || 1));
  return `vm_${roomId}_s${safeSession}`;
}

function variantToPresetId(variant: MahjongConfig['variant']): ScoringPresetId {
  if (variant === 'hongkong') return 'mj_hongkong';
  if (variant === 'mcr') return 'mj_mcr';
  return 'mj_singapore';
}

function getCurrentGmt7Hour(): number {
  const gmt7 = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return Math.max(0, Math.min(23, gmt7.getUTCHours()));
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export interface CreateVirtualRoomInput {
  title: string;
  config: MahjongConfig;
  spectatorOpenHands: boolean;
  turnTimeLimitSec: number;
  host: { uid: string; displayName: string };
  isPrivate?: boolean;
  password?: string;
  /** Optional existing Mahjong Meet to link this virtual table to */
  existingMeetId?: string | null;
  tableId?: string;
}

/**
 * Creates a new Virtual Mahjong room:
 * 1. Links to an existing Mahjong Meet only if explicitly launched from one (`existingMeetId`).
 *    Standalone rooms start decoupled (`meetId: null`) and lazily create a Meet only when a
 *    4-human ranked session records hands / finishes.
 * 2. Initializes the authoritative Cloudflare Durable Object room via POST /rooms.
 * 3. Writes the lightweight Firestore directory document `mahjongRooms/{roomId}` for lobby discovery & code lookup.
 */
export async function createVirtualMahjongRoom(
  input: CreateVirtualRoomInput
): Promise<VirtualRoomDirectoryDoc> {
  if (!db) throw new Error('Firestore is not configured.');
  const workerBase = getMahjongWorkerBaseUrl();
  if (!workerBase) {
    throw new Error(
      'Virtual Mahjong server is not configured (VITE_MAHJONG_WS_URL is missing).'
    );
  }
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new Error('Sign in before creating a Virtual Mahjong room.');
  }

  const isPrivate = Boolean(input.isPrivate);
  const trimmedPassword = (input.password ?? '').trim();
  if (isPrivate) {
    if (trimmedPassword.length < ROOM_PASSWORD_MIN_LENGTH) {
      throw new Error(
        `Private room password must be at least ${ROOM_PASSWORD_MIN_LENGTH} characters.`
      );
    }
    if (trimmedPassword.length > ROOM_PASSWORD_MAX_LENGTH) {
      throw new Error(
        `Private room password must be at most ${ROOM_PASSWORD_MAX_LENGTH} characters.`
      );
    }
  }

  const now = Date.now();
  const roomCode = generateRoomCode();
  const roomRef = doc(collection(db, 'mahjongRooms'));
  const roomId = roomRef.id;
  const title = input.title.trim() || `Virtual Mahjong · ${roomCode}`;
  const tableId = input.tableId || 'table-1';

  // 1. Link to an existing Meet only when launched from inside a Meet
  const meetId = input.existingMeetId ?? null;
  if (meetId) {
    await updateDoc(doc(db, 'meets', meetId), {
      virtualRoomId: roomId,
      virtualRoomCode: roomCode,
      updatedAt: now,
    });
  }

  // 2. Initialize Cloudflare Durable Object
  const idToken = await currentUser.getIdToken();
  const workerPayload: CreateVirtualRoomWorkerPayload = {
    roomId,
    roomCode,
    title,
    isPrivate,
    ...(isPrivate ? { password: trimmedPassword } : {}),
    meetId,
    tableId,
    hostName: input.host.displayName,
    config: input.config,
    spectatorOpenHands: input.spectatorOpenHands,
    turnTimeLimitSec: input.turnTimeLimitSec,
    autoSitHost: true,
  };

  const res = await fetch(`${workerBase}/rooms`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(workerPayload),
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(
      errBody?.error || `Failed to initialize virtual room (${res.status}).`
    );
  }

  // 3. Create Firestore directory doc (never store room password in Firestore)
  const directoryDoc: VirtualRoomDirectoryDoc = {
    id: roomId,
    roomCode,
    title,
    isPrivate,
    meetId,
    tableId,
    sessionNumber: 1,
    sessionHadBots: false,
    hostId: input.host.uid,
    hostName: input.host.displayName,
    variant: input.config.variant,
    config: input.config,
    spectatorOpenHands: input.spectatorOpenHands,
    turnTimeLimitSec: input.turnTimeLimitSec,
    status: 'lobby',
    seats: [
      {
        seatIndex: 0,
        uid: input.host.uid,
        displayName: input.host.displayName,
      },
      null,
      null,
      null,
    ],
    seatUids: [input.host.uid],
    spectatorCount: 0,
    currentRound: 1,
    tableWind: 'east',
    handsCompleted: 0,
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(roomRef, directoryDoc);
  return directoryDoc;
}

export function subscribeActiveVirtualRooms(
  onData: (rooms: VirtualRoomDirectoryDoc[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!db) {
    onData([]);
    return () => {};
  }

  const q = query(
    collection(db, 'mahjongRooms'),
    where('status', 'in', ['lobby', 'countdown', 'playing', 'hand_result'])
  );

  return onSnapshot(
    q,
    (snap) => {
      const list: VirtualRoomDirectoryDoc[] = snap.docs
        .map((d) => ({
          ...(d.data() as Omit<VirtualRoomDirectoryDoc, 'id'>),
          id: d.id,
        }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
      onData(list);
    },
    (err) => onError?.(err)
  );
}

export async function findVirtualRoomByCode(
  rawCode: string
): Promise<VirtualRoomDirectoryDoc | null> {
  if (!db) throw new Error('Firestore is not configured.');
  const code = normalizeRoomCode(rawCode);
  if (code.length < 4) return null;

  const q = query(
    collection(db, 'mahjongRooms'),
    where('roomCode', '==', code)
  );
  const snap = await getDocs(q);
  if (snap.empty) return null;

  const matches = snap.docs
    .map((d) => ({
      ...(d.data() as Omit<VirtualRoomDirectoryDoc, 'id'>),
      id: d.id,
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);

  return matches.find((r) => r.status !== 'ended') ?? matches[0] ?? null;
}

export async function getVirtualRoomDirectoryDoc(
  roomId: string
): Promise<VirtualRoomDirectoryDoc | null> {
  if (!db || !roomId) return null;
  const snap = await getDoc(doc(db, 'mahjongRooms', roomId));
  if (!snap.exists()) return null;
  return {
    ...(snap.data() as Omit<VirtualRoomDirectoryDoc, 'id'>),
    id: snap.id,
  };
}

export function subscribeVirtualRoomDirectoryDoc(
  roomId: string | null | undefined,
  onData: (room: VirtualRoomDirectoryDoc | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!db || !roomId) {
    onData(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'mahjongRooms', roomId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData({
        ...(snap.data() as Omit<VirtualRoomDirectoryDoc, 'id'>),
        id: snap.id,
      });
    },
    (err) => onError?.(err)
  );
}

/**
 * Subscribes to the current host's recently ended virtual rooms so they can
 * re-enter and reopen an ended room in 1 tap without recreating it.
 * Uses a single-field `hostId` query (zero composite Firestore indexes needed).
 */
export function subscribeHostRecentEndedRooms(
  hostId: string | null | undefined,
  onData: (rooms: VirtualRoomDirectoryDoc[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!db || !hostId) {
    onData([]);
    return () => {};
  }

  const q = query(
    collection(db, 'mahjongRooms'),
    where('hostId', '==', hostId)
  );

  return onSnapshot(
    q,
    (snap) => {
      const ended = snap.docs
        .map((d) => ({
          ...(d.data() as Omit<VirtualRoomDirectoryDoc, 'id'>),
          id: d.id,
        }))
        .filter((r) => r.status === 'ended')
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 5);
      onData(ended);
    },
    (err) => onError?.(err)
  );
}

/**
 * Low-frequency sync of the room directory card (only invoked on lobby seat changes,
 * config changes, hand completion, or session end — never per discard!).
 */
export async function syncVirtualRoomDirectory(
  view: VirtualClientViewState
): Promise<void> {
  if (!db) return;
  const seatSummaries: (VirtualRoomDirectorySeatSummary | null)[] =
    view.seats.map((s) =>
      s.player
        ? {
            seatIndex: s.seatIndex,
            uid: s.player.uid,
            displayName: s.player.displayName,
            ...(s.player.isBot ? { isBot: true } : {}),
          }
        : null
    );
  const seatUids = seatSummaries
    .filter((s): s is VirtualRoomDirectorySeatSummary => Boolean(s))
    .map((s) => s.uid);

  const handsCompleted = view.ledgerEvents.filter(
    (e) => !e.voided && (e.type === 'win' || e.type === 'draw')
  ).length;

  await updateDoc(doc(db, 'mahjongRooms', view.roomId), {
    status: view.status,
    meetId: view.meetId ?? null,
    sessionNumber: view.sessionNumber ?? 1,
    sessionHadBots: Boolean(view.sessionHadBots),
    variant: view.config.variant,
    config: view.config,
    spectatorOpenHands: view.spectatorOpenHands,
    turnTimeLimitSec: view.turnTimeLimitSec,
    seats: seatSummaries,
    seatUids,
    spectatorCount: view.spectators.length,
    currentRound: view.roundNumber,
    tableWind: view.tableWind,
    handsCompleted,
    updatedAt: Date.now(),
  });
}

export interface SyncVirtualMeetResult {
  meetId: string | null;
  completed: boolean;
  createdLazyMeet?: boolean;
  cleanedUpEmptyMeet?: boolean;
  skippedReason?: 'bots' | 'no_hands' | 'not_configured';
}

/**
 * Idempotently syncs completed Virtual Mahjong events (`win`, `draw`, `instant`)
 * into the linked MatchUp `Meet` document (`meets/{meetId}/mahjongEvents/{eventId}`
 * + `mahjongTables` + `mahjongSummary`) so every completed 4-human virtual session
 * automatically counts toward the MatchUp Mahjong Leaderboard and History!
 *
 * - Standalone rooms (`view.meetId === null`) lazily create a deterministic Meet
 *   (`vm_{roomId}_s{sessionNumber}`) ONLY once ranked 4-human events exist.
 * - Bot-assisted sessions and 0-hand lobbies never create a Meet (and clean up
 *   any legacy empty auto-created Meet on finalize).
 * - When `finalizeMeetAsCompleted` is true and hands exist, BOTH lazy virtual
 *   Meets and manually-created linked Meets are automatically marked `completed`.
 */
export async function syncVirtualLedgerToMeet(
  view: VirtualClientViewState,
  options?: { finalizeMeetAsCompleted?: boolean }
): Promise<SyncVirtualMeetResult> {
  if (!db) {
    return { meetId: view.meetId, completed: false, skippedReason: 'not_configured' };
  }

  const isBotSession = hasBotSeats(view) || Boolean(view.sessionHadBots);
  if (isBotSession) {
    // Clean up any legacy auto-created empty Meet if a bot session ends
    if (options?.finalizeMeetAsCompleted && view.meetId) {
      const legacyRef = doc(db, 'meets', view.meetId);
      const legacySnap = await getDoc(legacyRef).catch(() => null);
      if (legacySnap?.exists()) {
        const legacyMeet = legacySnap.data() as Omit<Meet, 'id'>;
        const hasRecorded =
          (legacyMeet.mahjongSummary?.totalHands ?? 0) > 0 ||
          (legacyMeet.mahjongSummary?.totalInstants ?? 0) > 0;
        if (legacyMeet.isVirtualMahjong && !hasRecorded) {
          await deleteDoc(legacyRef).catch(() => {});
          return {
            meetId: null,
            completed: false,
            cleanedUpEmptyMeet: true,
            skippedReason: 'bots',
          };
        }
      }
    }
    return { meetId: view.meetId, completed: false, skippedReason: 'bots' };
  }

  const seatedPlayers: MahjongSeat[] = view.seats
    .filter((s) => s.player !== null && !s.player.isBot)
    .map((s) => ({
      seatIndex: s.seatIndex,
      playerId: s.player!.uid,
      displayName: s.player!.displayName,
      isGuestWalkIn: false,
    }));

  if (seatedPlayers.length !== 4) {
    return { meetId: view.meetId, completed: false, skippedReason: 'bots' };
  }

  const hasViewEvents = view.ledgerEvents.some((e) => !e.voided);
  if (!view.meetId && !hasViewEvents) {
    return { meetId: null, completed: false, skippedReason: 'no_hands' };
  }

  const targetMeetId =
    view.meetId || buildLazyVirtualMeetId(view.roomId, view.sessionNumber ?? 1);
  const meetRef = doc(db, 'meets', targetMeetId);
  let meetSnap = await getDoc(meetRef);
  let createdLazyMeet = false;
  const now = Date.now();

  if (!meetSnap.exists()) {
    if (!hasViewEvents) {
      return { meetId: null, completed: false, skippedReason: 'no_hands' };
    }
    const date = formatIsoDateInGmt7(now);
    const startHour = getCurrentGmt7Hour();
    const startsAtMs = buildGmt7StartsAtMs(date, startHour);
    const participants: Participant[] = seatedPlayers.map((s) => ({
      id: s.playerId,
      displayName: s.displayName,
      isGuestWalkIn: false,
      joinedAt: now,
    }));
    const participantUids = seatedPlayers.map((s) => s.playerId);
    const sessionSuffix =
      (view.sessionNumber ?? 1) > 1 ? ` (Session ${view.sessionNumber})` : '';

    // Create with status: 'live' to satisfy firestore.rules `allow create`, then
    // update to 'completed' in the batch below when finalizing.
    const lazyMeetDoc = {
      title: `${view.title}${sessionSuffix}`,
      clubName: 'Virtual Table',
      sport: 'mahjong' as const,
      scoringPresetId: variantToPresetId(view.config.variant),
      mahjongConfig: view.config,
      isVirtualMahjong: true,
      virtualRoomId: view.roomId,
      virtualRoomCode: view.roomCode,
      date,
      startHour,
      durationHours: 2 as const,
      startsAtMs,
      maxPlayers: 4,
      hostId: view.hostId,
      hostName: view.hostName,
      coHostIds: [] as string[],
      status: 'live' as const,
      participants,
      participantUids,
      createdAt: now,
      updatedAt: now,
    };

    await setDoc(meetRef, lazyMeetDoc);
    createdLazyMeet = true;
    await updateDoc(doc(db, 'mahjongRooms', view.roomId), {
      meetId: targetMeetId,
      updatedAt: now,
    }).catch(() => {});
    meetSnap = await getDoc(meetRef);
    if (!meetSnap.exists()) {
      return { meetId: null, completed: false };
    }
  }

  const meet = {
    ...(meetSnap.data() as Omit<Meet, 'id'>),
    id: meetSnap.id,
  };

  // Load any existing events on the meet (in case linked to a multi-table physical+virtual meet)
  const existingSnap = await getDocs(
    collection(db, 'meets', targetMeetId, 'mahjongEvents')
  );
  const existingMap = new Map<string, MahjongEvent>();
  for (const d of existingSnap.docs) {
    existingMap.set(d.id, {
      ...(d.data() as Omit<MahjongEvent, 'id'>),
      id: d.id,
    });
  }

  const eventsToWrite: MahjongEvent[] = [];
  for (const ev of view.ledgerEvents) {
    if (!existingMap.has(ev.id)) {
      const fullEv: MahjongEvent = stripUndefinedDeep({
        ...ev,
        meetId: targetMeetId,
        tableId: view.tableId || 'table-1',
      });
      eventsToWrite.push(fullEv);
      existingMap.set(fullEv.id, fullEv);
    }
  }

  // Short-circuit if already finalized with no new events to write
  if (eventsToWrite.length === 0 && meet.status === 'completed') {
    return { meetId: targetMeetId, completed: true, createdLazyMeet };
  }

  const allEvents = Array.from(existingMap.values());
  const config = resolveMeetMahjongConfig(
    meet.scoringPresetId,
    view.config ?? meet.mahjongConfig ?? getDefaultMahjongConfig()
  );

  // Ensure all 4 seated players are listed on the meet's participants roster
  const existingParticipants = [...(meet.participants ?? [])];
  const existingUidSet = new Set(meet.participantUids ?? []);
  let rosterChanged = false;
  for (const seat of seatedPlayers) {
    if (!existingUidSet.has(seat.playerId)) {
      existingUidSet.add(seat.playerId);
      existingParticipants.push({
        id: seat.playerId,
        displayName: seat.displayName,
        isGuestWalkIn: false,
        joinedAt: now,
      });
      rosterChanged = true;
    }
  }

  const resolvedTables = resolveMahjongTables(meet, allEvents);
  const targetTableId = view.tableId || resolvedTables[0]?.tableId || 'table-1';
  const updatedTables = resolvedTables.map((t) =>
    t.tableId === targetTableId ? { ...t, seats: seatedPlayers } : t
  );
  if (!updatedTables.some((t) => t.tableId === targetTableId)) {
    updatedTables.push({
      tableId: targetTableId,
      tableIndex: updatedTables.length,
      label: `Virtual Table`,
      seats: seatedPlayers,
      storedSummary: null,
    });
  }

  const { meetSummary, perTableSummaries } = computeMahjongMultiTableMeetSummary(
    updatedTables,
    allEvents,
    config,
    now
  );

  const mahjongTables: Record<string, MahjongTableRecord> = {};
  for (const t of updatedTables) {
    const existingRec = meet.mahjongTables?.[t.tableId];
    const summary =
      perTableSummaries.get(t.tableId) ?? existingRec?.summary ?? null;
    if (t.seats && t.seats.length === 4) {
      mahjongTables[t.tableId] = {
        tableId: t.tableId,
        label: t.label,
        seats: t.seats,
        summary,
        updatedAt: t.tableId === targetTableId ? now : existingRec?.updatedAt ?? now,
      };
    }
  }

  const hasHands =
    (meetSummary?.totalHands ?? 0) > 0 || (meetSummary?.totalInstants ?? 0) > 0;

  // Clean up any legacy auto-created virtual Meet that ended with 0 hands
  if (!hasHands) {
    if (options?.finalizeMeetAsCompleted && meet.isVirtualMahjong) {
      await deleteDoc(meetRef).catch(() => {});
      return {
        meetId: null,
        completed: false,
        cleanedUpEmptyMeet: true,
        skippedReason: 'no_hands',
      };
    }
    return {
      meetId: targetMeetId,
      completed: false,
      skippedReason: 'no_hands',
    };
  }

  const shouldComplete =
    Boolean(options?.finalizeMeetAsCompleted) && hasHands;

  const meetUpdates: Record<string, unknown> = {
    mahjongConfig: config,
    mahjongTables,
    mahjongSummary: meetSummary,
    updatedAt: now,
  };
  if (updatedTables[0]?.seats?.length === 4) {
    meetUpdates.mahjongSeats = updatedTables[0].seats;
  }
  if (rosterChanged && meet.isVirtualMahjong) {
    meetUpdates.participants = existingParticipants;
    meetUpdates.participantUids = Array.from(existingUidSet);
    meetUpdates.maxPlayers = Math.max(meet.maxPlayers, existingParticipants.length);
  }
  if (shouldComplete) {
    meetUpdates.status = 'completed';
  }

  const batch = writeBatch(db);
  for (const ev of eventsToWrite) {
    const { id, ...docData } = ev;
    batch.set(doc(db, 'meets', targetMeetId, 'mahjongEvents', id), docData);
  }
  batch.update(meetRef, meetUpdates);
  await batch.commit();

  return {
    meetId: targetMeetId,
    completed: shouldComplete || meet.status === 'completed',
    createdLazyMeet,
  };
}

/**
 * Verifies a password for a private Virtual Mahjong room via POST /rooms/:roomId/unlock.
 * On success, the Durable Object records the user's verified Firebase UID so subsequent
 * WebSocket connections and page refreshes bypass the password prompt automatically.
 */
export async function unlockVirtualMahjongRoom(
  roomId: string,
  password: string
): Promise<void> {
  const workerBase = getMahjongWorkerBaseUrl();
  if (!workerBase) {
    throw new Error('Virtual Mahjong server is not configured.');
  }
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new Error('Sign in before unlocking a Virtual Mahjong room.');
  }

  const trimmed = password.trim();
  if (!trimmed) {
    throw new Error('Enter the room password.');
  }

  const idToken = await currentUser.getIdToken();
  const res = await fetch(
    `${workerBase}/rooms/${encodeURIComponent(roomId)}/unlock`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ password: trimmed }),
    }
  );

  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(
      errBody?.error ||
        (res.status === 403
          ? 'Incorrect room password.'
          : `Unable to unlock room (${res.status}).`)
    );
  }
}

/**
 * Best-effort request to close a Cloudflare Durable Object room so any open
 * WebSocket clients receive the ended state immediately and alarms stop.
 */
export async function closeVirtualRoomOnWorker(roomId: string): Promise<void> {
  const workerBase = getMahjongWorkerBaseUrl();
  const currentUser = auth?.currentUser;
  if (!workerBase || !currentUser || !roomId) return;

  try {
    const idToken = await currentUser.getIdToken();
    await fetch(`${workerBase}/rooms/${encodeURIComponent(roomId)}/close`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
  } catch {
    // Best-effort only: Firestore deletion still removes the room from the lobby
  }
}

/**
 * Cancels / deletes a Virtual Mahjong room from Firestore (`mahjongRooms/{roomId}`),
 * closes the Cloudflare Durable Object best-effort, and cleans up or unlinks its
 * backing `Meet` document:
 * - If auto-created (`isVirtualMahjong === true`) with 0 hands recorded: deletes the empty Meet.
 * - If linked to a physical Meet: clears `virtualRoomId` and `virtualRoomCode`.
 */
export async function cancelVirtualMahjongRoom(params: {
  roomId: string;
  meetId?: string | null;
  handsCompleted?: number;
}): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const { roomId } = params;
  if (!roomId) throw new Error('Room ID is required.');

  let meetId = params.meetId ?? null;
  let handsCompleted = params.handsCompleted ?? 0;

  if (!meetId) {
    const roomSnap = await getDoc(doc(db, 'mahjongRooms', roomId)).catch(
      () => null
    );
    if (roomSnap?.exists()) {
      const data = roomSnap.data() as Partial<VirtualRoomDirectoryDoc>;
      meetId = data.meetId ?? null;
      if (typeof data.handsCompleted === 'number') {
        handsCompleted = Math.max(handsCompleted, data.handsCompleted);
      }
    }
  }

  // 1. Delete room directory entry so it disappears from Live Virtual Tables immediately
  await deleteDoc(doc(db, 'mahjongRooms', roomId));

  // 2. Best-effort close on Cloudflare Worker
  void closeVirtualRoomOnWorker(roomId);

  // 3. Clean up or unlink the backing Meet document
  if (meetId) {
    try {
      const meetRef = doc(db, 'meets', meetId);
      const meetSnap = await getDoc(meetRef);
      if (meetSnap.exists()) {
        const meet = meetSnap.data() as Omit<Meet, 'id'>;
        const hasRecordedEvents =
          handsCompleted > 0 ||
          (meet.mahjongSummary?.totalHands ?? 0) > 0 ||
          (meet.mahjongSummary?.totalInstants ?? 0) > 0;

        if (meet.isVirtualMahjong && !hasRecordedEvents) {
          await deleteDoc(meetRef);
        } else if (meet.virtualRoomId === roomId) {
          await updateDoc(meetRef, {
            virtualRoomId: deleteField(),
            virtualRoomCode: deleteField(),
            updatedAt: Date.now(),
          });
        }
      }
    } catch {
      // Meet may already have been deleted or belong to another host
    }
  }
}
