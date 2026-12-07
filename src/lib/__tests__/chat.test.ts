import { describe, expect, it } from 'vitest';
import {
  buildChatPreviewText,
  hasUnreadChat,
  mergeChatReadMaps,
} from '../chatService';
import {
  PHOTO_QUALITY_PRESETS,
  computeScaledDimensions,
  estimateDataUrlBytes,
  formatBytes,
} from '../imageUpload';

describe('chat unread logic', () => {
  it('flags unread only when another user sent a message newer than lastReadAt', () => {
    const meet = {
      lastMessageAt: 5000,
      lastMessageSenderId: 'other-user',
    };

    expect(hasUnreadChat(meet, 'me', 0)).toBe(true);
    expect(hasUnreadChat(meet, 'me', 4999)).toBe(true);
    expect(hasUnreadChat(meet, 'me', 5000)).toBe(false);
    expect(hasUnreadChat(meet, 'me', 6000)).toBe(false);

    // Own messages never trigger unread badge for self
    expect(hasUnreadChat(meet, 'other-user', 0)).toBe(false);

    // No messages yet
    expect(hasUnreadChat({ lastMessageAt: null, lastMessageSenderId: null }, 'me', 0)).toBe(
      false
    );
  });

  it('merges chat read maps keeping the maximum timestamp per meet', () => {
    expect(
      mergeChatReadMaps({ m1: 100, m2: 500 }, { m1: 250, m2: 300, m3: 900 })
    ).toEqual({ m1: 250, m2: 500, m3: 900 });
  });

  it('builds consistent chat preview strings for text and photos', () => {
    expect(buildChatPreviewText('  Court 2 ready!  ', false)).toBe(
      'Court 2 ready!'
    );
    expect(buildChatPreviewText('Nice rally', true, 'standard')).toBe(
      'Photo · Nice rally'
    );
    expect(buildChatPreviewText('', true, 'hd')).toBe('Sent a Full HD photo');
    expect(buildChatPreviewText('', true, 'standard')).toBe('Sent a photo');
    expect(buildChatPreviewText('a'.repeat(150), false)).toHaveLength(120);
  });
});

describe('Spark-optimized image upload utilities', () => {
  it('scales landscape and portrait dimensions proportionally without upscaling', () => {
    // 4000x3000 -> Standard 1024px
    expect(computeScaledDimensions(4000, 3000, 1024)).toEqual({
      width: 1024,
      height: 768,
    });

    // 3000x4000 -> Full HD 1920px
    expect(computeScaledDimensions(3000, 4000, 1920)).toEqual({
      width: 1440,
      height: 1920,
    });

    // Already small image is not upscaled
    expect(computeScaledDimensions(800, 600, 1920)).toEqual({
      width: 800,
      height: 600,
    });
  });

  it('keeps Standard and Full HD Spark budgets safely inside Firestore 1 MiB limit', () => {
    expect(PHOTO_QUALITY_PRESETS.standard.maxDimension).toBe(1024);
    expect(PHOTO_QUALITY_PRESETS.hd.maxDimension).toBe(1920);
    expect(PHOTO_QUALITY_PRESETS.standard.maxDataUrlChars).toBeLessThan(
      PHOTO_QUALITY_PRESETS.hd.maxDataUrlChars
    );
    expect(PHOTO_QUALITY_PRESETS.hd.maxDataUrlChars).toBeLessThan(750_000);
  });

  it('estimates base64 data URL bytes and formats human-readable sizes', () => {
    // "hello" in base64 is "aGVsbG8=" (5 bytes)
    expect(estimateDataUrlBytes('data:text/plain;base64,aGVsbG8=')).toBe(5);
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(120 * 1024)).toBe('120 KB');
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.5 MB');
  });
});
