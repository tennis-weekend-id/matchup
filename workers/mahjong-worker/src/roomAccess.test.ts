import { describe, expect, it } from 'vitest';
import {
  UNLOCK_MAX_FAILED_ATTEMPTS,
  UNLOCK_WINDOW_MS,
  addUnlockedUid,
  checkUnlockRateLimit,
  clearFailedUnlocks,
  createRoomAccessRecord,
  isUidAuthorizedForRoom,
  recordFailedUnlock,
  validateRoomPassword,
  verifyRoomPassword,
  type UnlockAttemptWindow,
} from './roomAccess';
import {
  createInitialVirtualRoomState,
  getDefaultMahjongConfig,
} from '../../../src/lib/mahjong';

function makeRoomState(isPrivate: boolean) {
  return createInitialVirtualRoomState({
    roomId: 'room-1',
    roomCode: 'ABC123',
    title: 'Test Room',
    isPrivate,
    meetId: null,
    tableId: 'table-1',
    hostId: 'host-uid',
    hostName: 'Host',
    config: getDefaultMahjongConfig('singapore'),
    autoSitHost: true,
    now: 1000,
  });
}

describe('validateRoomPassword', () => {
  it('rejects non-strings, empty, too short, and too long passwords', () => {
    expect(validateRoomPassword(null).ok).toBe(false);
    expect(validateRoomPassword('').ok).toBe(false);
    expect(validateRoomPassword('   ').ok).toBe(false);
    expect(validateRoomPassword('123').ok).toBe(false);
    expect(validateRoomPassword('  ab  ').ok).toBe(false);
    expect(validateRoomPassword('a'.repeat(33)).ok).toBe(false);
  });

  it('accepts and trims valid 4-32 char passwords', () => {
    const res = validateRoomPassword('  mahjong88  ');
    expect(res).toEqual({ ok: true, password: 'mahjong88' });
    expect(validateRoomPassword('1234').ok).toBe(true);
    expect(validateRoomPassword('x'.repeat(32)).ok).toBe(true);
  });
});

describe('createRoomAccessRecord & verifyRoomPassword', () => {
  it('hashes with unique per-room salts and verifies exact case-sensitive match', async () => {
    const recA = await createRoomAccessRecord('host-uid', 'Secret99');
    const recB = await createRoomAccessRecord('host-uid', 'Secret99');

    expect(recA.isPrivate).toBe(true);
    expect(recA.unlockedUids).toEqual(['host-uid']);
    expect(recA.saltHex).not.toBe(recB.saltHex);
    expect(recA.passwordHashHex).not.toBe(recB.passwordHashHex);
    expect(recA.passwordHashHex).not.toContain('Secret99');

    expect(await verifyRoomPassword(recA, 'Secret99')).toBe(true);
    expect(await verifyRoomPassword(recA, '  Secret99  ')).toBe(true);
    expect(await verifyRoomPassword(recA, 'secret99')).toBe(false);
    expect(await verifyRoomPassword(recA, 'WrongPass')).toBe(false);
    expect(await verifyRoomPassword(recA, '')).toBe(false);
  });
});

describe('isUidAuthorizedForRoom', () => {
  it('allows anyone into a public room', () => {
    const state = makeRoomState(false);
    expect(isUidAuthorizedForRoom(state, null, 'stranger-uid')).toBe(true);
  });

  it('allows host, seated players, and unlocked UIDs into a private room, and blocks strangers', async () => {
    const state = makeRoomState(true);
    state.seats[1].player = {
      seatIndex: 1,
      uid: 'seated-uid',
      displayName: 'Seated',
      ready: false,
      connected: false,
      joinedAt: 1001,
    };
    const access = await createRoomAccessRecord('host-uid', '1234');

    expect(isUidAuthorizedForRoom(state, access, 'host-uid')).toBe(true);
    expect(isUidAuthorizedForRoom(state, access, 'seated-uid')).toBe(true);
    expect(isUidAuthorizedForRoom(state, access, 'stranger-uid')).toBe(false);
    expect(isUidAuthorizedForRoom(state, access, '')).toBe(false);

    const updated = addUnlockedUid(access, 'stranger-uid');
    expect(isUidAuthorizedForRoom(state, updated, 'stranger-uid')).toBe(true);
    expect(addUnlockedUid(updated, 'stranger-uid').unlockedUids).toHaveLength(2);
  });
});

describe('unlock rate limiter', () => {
  it('blocks after max failed attempts and resets on clear or window expiry', () => {
    const tracker = new Map<string, UnlockAttemptWindow>();
    const start = 10_000;

    for (let i = 0; i < UNLOCK_MAX_FAILED_ATTEMPTS; i++) {
      expect(checkUnlockRateLimit(tracker, 'u1', start).allowed).toBe(true);
      recordFailedUnlock(tracker, 'u1', start + i * 10);
    }

    const blocked = checkUnlockRateLimit(tracker, 'u1', start + 5_000);
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) {
      expect(blocked.retryAfterSec).toBeGreaterThan(0);
    }

    // Other users are unaffected
    expect(checkUnlockRateLimit(tracker, 'u2', start + 5_000).allowed).toBe(true);

    // Window expiry unblocks
    expect(
      checkUnlockRateLimit(tracker, 'u1', start + UNLOCK_WINDOW_MS + 1).allowed
    ).toBe(true);

    // Clear resets immediately
    for (let i = 0; i < UNLOCK_MAX_FAILED_ATTEMPTS; i++) {
      recordFailedUnlock(tracker, 'u1', start + 100_000);
    }
    expect(checkUnlockRateLimit(tracker, 'u1', start + 100_001).allowed).toBe(false);
    clearFailedUnlocks(tracker, 'u1');
    expect(checkUnlockRateLimit(tracker, 'u1', start + 100_001).allowed).toBe(true);
  });
});
