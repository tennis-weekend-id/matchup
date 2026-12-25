import {
  ROOM_PASSWORD_MAX_LENGTH,
  ROOM_PASSWORD_MIN_LENGTH,
  type VirtualRoomServerState,
} from '../../../src/lib/mahjong/virtual';

export interface RoomAccessRecord {
  isPrivate: boolean;
  saltHex: string;
  passwordHashHex: string;
  unlockedUids: string[];
}

export interface UnlockAttemptWindow {
  count: number;
  resetAt: number;
}

export const UNLOCK_MAX_FAILED_ATTEMPTS = 10;
export const UNLOCK_WINDOW_MS = 60_000;

export function validateRoomPassword(
  raw: unknown
): { ok: true; password: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return {
      ok: false,
      error: `Room password must be between ${ROOM_PASSWORD_MIN_LENGTH} and ${ROOM_PASSWORD_MAX_LENGTH} characters.`,
    };
  }
  const trimmed = raw.trim();
  if (trimmed.length < ROOM_PASSWORD_MIN_LENGTH) {
    return {
      ok: false,
      error: `Room password must be at least ${ROOM_PASSWORD_MIN_LENGTH} characters.`,
    };
  }
  if (trimmed.length > ROOM_PASSWORD_MAX_LENGTH) {
    return {
      ok: false,
      error: `Room password must be at most ${ROOM_PASSWORD_MAX_LENGTH} characters.`,
    };
  }
  return { ok: true, password: trimmed };
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const len = Math.floor(hex.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function hashSaltedPassword(
  saltHex: string,
  password: string
): Promise<string> {
  const data = new TextEncoder().encode(`${saltHex}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export async function createRoomAccessRecord(
  hostId: string,
  password: string
): Promise<RoomAccessRecord> {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const saltHex = bytesToHex(saltBytes);
  const passwordHashHex = await hashSaltedPassword(saltHex, password.trim());

  return {
    isPrivate: true,
    saltHex,
    passwordHashHex,
    unlockedUids: hostId ? [hostId] : [],
  };
}

export async function verifyRoomPassword(
  record: RoomAccessRecord,
  candidate: string
): Promise<boolean> {
  if (!record.isPrivate) return true;
  const trimmed = candidate.trim();
  if (!trimmed) return false;
  const candidateHash = await hashSaltedPassword(record.saltHex, trimmed);
  return constantTimeEqual(
    hexToBytes(record.passwordHashHex),
    hexToBytes(candidateHash)
  );
}

export function isUidAuthorizedForRoom(
  state: Pick<VirtualRoomServerState, 'hostId' | 'seats' | 'isPrivate'>,
  access: RoomAccessRecord | null,
  uid: string
): boolean {
  const isPrivate = Boolean(access?.isPrivate || state.isPrivate);
  if (!isPrivate) return true;
  if (!uid) return false;
  if (state.hostId === uid) return true;
  if (state.seats.some((s) => s.player?.uid === uid)) return true;
  if (access?.unlockedUids.includes(uid)) return true;
  return false;
}

export function addUnlockedUid(
  access: RoomAccessRecord,
  uid: string
): RoomAccessRecord {
  if (!uid || access.unlockedUids.includes(uid)) return access;
  return {
    ...access,
    unlockedUids: [...access.unlockedUids, uid],
  };
}

export function checkUnlockRateLimit(
  tracker: Map<string, UnlockAttemptWindow>,
  uid: string,
  nowMs = Date.now()
): { allowed: true } | { allowed: false; retryAfterSec: number } {
  const entry = tracker.get(uid);
  if (!entry || nowMs >= entry.resetAt) {
    if (entry) tracker.delete(uid);
    return { allowed: true };
  }
  if (entry.count >= UNLOCK_MAX_FAILED_ATTEMPTS) {
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - nowMs) / 1000));
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true };
}

export function recordFailedUnlock(
  tracker: Map<string, UnlockAttemptWindow>,
  uid: string,
  nowMs = Date.now()
): void {
  const entry = tracker.get(uid);
  if (!entry || nowMs >= entry.resetAt) {
    tracker.set(uid, { count: 1, resetAt: nowMs + UNLOCK_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearFailedUnlocks(
  tracker: Map<string, UnlockAttemptWindow>,
  uid: string
): void {
  tracker.delete(uid);
}
