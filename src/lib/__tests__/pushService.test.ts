import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NOTIFICATION_PREFS,
  detectPushEnvironment,
  notifyPushEvent,
  resolveNotificationRecipientUids,
  sanitizeNotificationPrefs,
  urlBase64ToUint8Array,
} from '../pushService';

describe('pushService', () => {
  it('detects iOS Safari tab as requiring Home Screen install', () => {
    const env = detectPushEnvironment({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      platform: 'iPhone',
      maxTouchPoints: 5,
      standalone: false,
      hasServiceWorker: true,
      hasPushManager: false,
      hasNotification: false,
      workerConfigured: true,
    });
    expect(env.isIos).toBe(true);
    expect(env.isStandalone).toBe(false);
    expect(env.requiresHomeScreenInstall).toBe(true);
    expect(env.isSupported).toBe(false);
  });

  it('detects iOS standalone PWA as supported when PushManager & Notification exist', () => {
    const env = detectPushEnvironment({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
      platform: 'iPhone',
      maxTouchPoints: 5,
      standalone: true,
      hasServiceWorker: true,
      hasPushManager: true,
      hasNotification: true,
      permission: 'default',
      workerConfigured: true,
    });
    expect(env.isIos).toBe(true);
    expect(env.isStandalone).toBe(true);
    expect(env.requiresHomeScreenInstall).toBe(false);
    expect(env.isSupported).toBe(true);
    expect(env.permission).toBe('default');
  });

  it('detects Android Chrome as supported without requiring standalone', () => {
    const env = detectPushEnvironment({
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36',
      platform: 'Linux armv8l',
      maxTouchPoints: 5,
      standalone: false,
      hasServiceWorker: true,
      hasPushManager: true,
      hasNotification: true,
      permission: 'granted',
      workerConfigured: true,
    });
    expect(env.isIos).toBe(false);
    expect(env.requiresHomeScreenInstall).toBe(false);
    expect(env.isSupported).toBe(true);
    expect(env.permission).toBe('granted');
  });

  it('decodes base64url VAPID public key into Uint8Array', () => {
    // "hello" in base64url is "aGVsbG8"
    const bytes = urlBase64ToUint8Array('aGVsbG8');
    expect(Array.from(bytes)).toEqual([104, 101, 108, 108, 111]);
  });

  it('sanitizes partial or malformed notification prefs with defaults', () => {
    expect(sanitizeNotificationPrefs(null)).toEqual(DEFAULT_NOTIFICATION_PREFS);
    expect(
      sanitizeNotificationPrefs({
        chatMessages: false,
        newMeets: 'invalid',
      })
    ).toEqual({
      ...DEFAULT_NOTIFICATION_PREFS,
      chatMessages: false,
      newMeets: true,
    });
  });

  it('resolves linked guest IDs to registered UIDs and excludes sender and unlinked guests', () => {
    const guestLinks = new Map([
      ['guest:budi', { userId: 'uid-budi', displayName: 'Budi' }],
    ]);
    const recipients = resolveNotificationRecipientUids(
      ['uid-host', 'uid-player1', 'guest:budi', 'guest:unlinked', 'uid-player1'],
      guestLinks,
      'uid-host'
    );
    expect(recipients).toEqual(['uid-player1', 'uid-budi']);
  });

  it('gracefully no-ops notifyPushEvent when worker URL is not configured', async () => {
    await expect(
      notifyPushEvent({
        type: 'meet_cancelled',
        meetId: 'm1',
        title: 'Test Meet',
        recipientUids: ['u2'],
      })
    ).resolves.toBeUndefined();
  });
});
