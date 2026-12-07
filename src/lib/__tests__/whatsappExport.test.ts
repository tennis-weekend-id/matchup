import { describe, expect, it } from 'vitest';
import {
  formatMeetWhatsAppInvite,
  formatMeetWhatsAppResults,
} from '../whatsappExport';
import type { Match, Meet } from '../../types';

describe('whatsappExport', () => {
  const sampleMeet: Meet = {
    id: 'meet-1',
    title: 'Saturday Morning Padel',
    clubName: 'Sempurna Club',
    sport: 'padel',
    scoringPresetId: 'pad_americano',
    padelTargetPoints: 24,
    date: '2026-12-12',
    startHour: 8,
    durationHours: 2,
    startsAtMs: 1,
    maxPlayers: 2,
    courtBookings: [
      { id: 'cb-1', courtLabel: 'Court 1', startHour: 8, durationHours: 2 },
    ],
    hostId: 'u1',
    hostName: 'Alex',
    status: 'completed',
    participants: [
      {
        id: 'u1',
        displayName: 'Alex',
        isGuestWalkIn: false,
        joinedAt: 1,
        flags: ['paid'],
      },
      {
        id: 'u2',
        displayName: 'Budi',
        isGuestWalkIn: false,
        joinedAt: 2,
      },
      {
        id: 'u3',
        displayName: 'Citra',
        isGuestWalkIn: false,
        joinedAt: 3,
      },
    ],
    participantUids: ['u1', 'u2', 'u3'],
    createdAt: 1,
    updatedAt: 1,
  };

  it('formats invite with court bookings, paid status, and waitlist', () => {
    const text = formatMeetWhatsAppInvite(sampleMeet);
    expect(text).toContain('*Saturday Morning Padel*');
    expect(text).toContain('Court 1 (08:00-10:00)');
    expect(text).toContain('1. Alex [PAID]');
    expect(text).toContain('*Waitlist (1):*');
    expect(text).toContain('W1. Citra');
  });

  it('formats completed match results and standings', () => {
    const match: Match = {
      id: 'm1',
      meetId: 'meet-1',
      sport: 'padel',
      scoringPresetId: 'pad_americano',
      round: 1,
      court: 1,
      format: 'singles',
      generationMode: 'round_robin',
      teamA: { playerIds: ['u1'], playerNames: ['Alex'] },
      teamB: { playerIds: ['u2'], playerNames: ['Budi'] },
      score: {
        sets: [{ a: 14, b: 10 }],
        teamATotal: 14,
        teamBTotal: 10,
        teamASetsWon: 1,
        teamBSetsWon: 0,
        winner: 'A',
      },
      status: 'completed',
      createdAt: 1,
      updatedAt: 1,
    };

    const text = formatMeetWhatsAppResults(sampleMeet, [match]);
    expect(text).toContain('*Saturday Morning Padel — Results*');
    expect(text).toContain('1. Alex — 1W-0L (100%, +4)');
    expect(text).toContain('Alex vs Budi → *14-10*');
  });
});
