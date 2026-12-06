import { describe, expect, it } from 'vitest';
import {
  PAID_FLAG_ID,
  countPaidParticipants,
  getFlagDisplay,
  hasParticipantFlag,
  normalizeFlag,
  toggleFlagInList,
} from '../participantFlags';

describe('participantFlags utilities', () => {
  it('normalizes built-in presets to canonical IDs and cleans custom flags', () => {
    expect(normalizeFlag('  PAID  ')).toBe('paid');
    expect(normalizeFlag('Confirmed')).toBe('confirmed');
    expect(normalizeFlag('  Need   Racket  ')).toBe('Need Racket');
    expect(normalizeFlag('   ')).toBe('');
  });

  it('toggles PAID and custom flags cleanly without duplicates', () => {
    let flags = toggleFlagInList(undefined, PAID_FLAG_ID);
    expect(flags).toEqual(['paid']);
    expect(hasParticipantFlag({ flags }, 'PAID')).toBe(true);

    flags = toggleFlagInList(flags, 'Need Racket');
    expect(flags).toEqual(['paid', 'Need Racket']);

    // Case-insensitive removal of custom flag
    flags = toggleFlagInList(flags, 'need racket');
    expect(flags).toEqual(['paid']);

    // Toggle PAID off
    flags = toggleFlagInList(flags, 'paid');
    expect(flags).toEqual([]);
  });

  it('counts paid participants and returns display styles', () => {
    const count = countPaidParticipants([
      { flags: ['paid'] },
      { flags: ['confirmed'] },
      { flags: ['PAID', 'balls'] },
      {},
    ]);
    expect(count).toBe(2);

    const paidDisplay = getFlagDisplay('paid');
    expect(paidDisplay.label).toBe('PAID');
    expect(paidDisplay.isPreset).toBe(true);
    expect(paidDisplay.badgeClass).toContain('emerald-');

    const customDisplay = getFlagDisplay('Court 2');
    expect(customDisplay.label).toBe('Court 2');
    expect(customDisplay.isPreset).toBe(false);
  });
});
