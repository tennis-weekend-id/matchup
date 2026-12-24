import { describe, expect, it } from 'vitest';
import {
  buildWhatsAppShareUrl,
  formatMeetWhatsAppInvite,
  formatMeetWhatsAppResults,
} from '../whatsappExport';
import type { MahjongEvent, Match, Meet } from '../../types';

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

  it('formats Mahjong results with mid-meet player replacement preserving historical names', () => {
    const mjMeet: Meet = {
      ...sampleMeet,
      id: 'mj-1',
      title: 'Friday Mahjong',
      sport: 'mahjong',
      scoringPresetId: 'mj_singapore',
      maxPlayers: 4,
      mahjongSeats: [
        { seatIndex: 0, playerId: 'p0', displayName: 'Alice', isGuestWalkIn: false },
        { seatIndex: 1, playerId: 'p1', displayName: 'Bob', isGuestWalkIn: false },
        { seatIndex: 2, playerId: 'p2', displayName: 'Carol', isGuestWalkIn: false },
        { seatIndex: 3, playerId: 'p4', displayName: 'Eve', isGuestWalkIn: false },
      ],
    };

    const mjEvents: MahjongEvent[] = [
      {
        id: 'ev-1',
        meetId: 'mj-1',
        seq: 1,
        type: 'win',
        deltas: [-4, -4, -4, 12],
        voided: false,
        roundNumber: 1,
        tableWind: 'east',
        dealerSeat: 0,
        createdAt: 1000,
        createdBy: 'p0',
        createdByName: 'Alice',
        winnerSeat: 3,
        winMethod: 'self_draw',
        primaryHandName: 'All Chow',
        effectiveScore: 1,
      },
      {
        id: 'ev-2',
        meetId: 'mj-1',
        seq: 2,
        type: 'adjustment',
        adjustmentKind: 'seat_replace',
        deltas: [0, 0, 0, 0],
        voided: false,
        roundNumber: 2,
        tableWind: 'east',
        dealerSeat: 1,
        createdAt: 2000,
        createdBy: 'p0',
        createdByName: 'Alice',
        replacedSeat: 3,
        outgoingPlayer: { playerId: 'p3', displayName: 'Dave', isGuestWalkIn: false },
        incomingPlayer: { playerId: 'p4', displayName: 'Eve', isGuestWalkIn: false },
      },
      {
        id: 'ev-3',
        meetId: 'mj-1',
        seq: 3,
        type: 'win',
        deltas: [-8, -8, -8, 24],
        voided: false,
        roundNumber: 2,
        tableWind: 'east',
        dealerSeat: 1,
        createdAt: 3000,
        createdBy: 'p0',
        createdByName: 'Alice',
        winnerSeat: 3,
        winMethod: 'self_draw',
        primaryHandName: 'Half Flush',
        effectiveScore: 2,
      },
    ];

    const text = formatMeetWhatsAppResults(mjMeet, [], {
      mahjongEvents: mjEvents,
    });
    expect(text).toContain('Dave (subbed out) — *+12*');
    expect(text).toContain('Eve — *+24*');
    expect(text).toContain('• R1 East: Dave — All Chow');
    expect(text).toContain('• R2 East: Dave replaced by Eve (Seat 4)');
    expect(text).toContain('• R2 East: Eve — Half Flush');
  });

  it('exports multi-table Mahjong results with overall standings and per-table sections', () => {
    const multiMeet: Meet = {
      ...sampleMeet,
      id: 'mj-multi-wa',
      title: 'Saturday 2-Table Mahjong',
      sport: 'mahjong',
      scoringPresetId: 'mj_singapore',
      maxPlayers: 8,
      courtBookings: [
        { id: 'cb-1', courtLabel: 'Table 1', startHour: 19, durationHours: 3 },
        { id: 'cb-2', courtLabel: 'VIP Table', startHour: 19, durationHours: 3 },
      ],
      mahjongTables: {
        'cb-1': {
          tableId: 'cb-1',
          label: 'Table 1',
          seats: [
            { seatIndex: 0, playerId: 'p0', displayName: 'Alice', isGuestWalkIn: false },
            { seatIndex: 1, playerId: 'p1', displayName: 'Bob', isGuestWalkIn: false },
            { seatIndex: 2, playerId: 'p2', displayName: 'Carol', isGuestWalkIn: false },
            { seatIndex: 3, playerId: 'p3', displayName: 'Dave', isGuestWalkIn: false },
          ],
          updatedAt: 1000,
        },
        'cb-2': {
          tableId: 'cb-2',
          label: 'VIP Table',
          seats: [
            { seatIndex: 0, playerId: 'p4', displayName: 'Eve', isGuestWalkIn: false },
            { seatIndex: 1, playerId: 'p5', displayName: 'Frank', isGuestWalkIn: false },
            { seatIndex: 2, playerId: 'p6', displayName: 'Grace', isGuestWalkIn: false },
            { seatIndex: 3, playerId: 'p7', displayName: 'Hank', isGuestWalkIn: false },
          ],
          updatedAt: 1000,
        },
      },
    };

    const events: MahjongEvent[] = [
      {
        id: 'ev-1',
        meetId: 'mj-multi-wa',
        tableId: 'cb-1',
        seq: 1,
        type: 'win',
        deltas: [12, -4, -4, -4],
        voided: false,
        roundNumber: 1,
        tableWind: 'east',
        dealerSeat: 0,
        createdAt: 1000,
        createdBy: 'p0',
        createdByName: 'Alice',
        winnerSeat: 0,
        winMethod: 'self_draw',
        primaryHandName: 'All Chow',
        effectiveScore: 1,
      },
      {
        id: 'ev-2',
        meetId: 'mj-multi-wa',
        tableId: 'cb-2',
        seq: 2,
        type: 'win',
        deltas: [24, -8, -8, -8],
        voided: false,
        roundNumber: 1,
        tableWind: 'east',
        dealerSeat: 0,
        createdAt: 2000,
        createdBy: 'p4',
        createdByName: 'Eve',
        winnerSeat: 0,
        winMethod: 'self_draw',
        primaryHandName: 'Half Flush',
        effectiveScore: 2,
      },
    ];

    const text = formatMeetWhatsAppResults(multiMeet, [], {
      mahjongEvents: events,
    });
    expect(text).toContain('*Overall Standings (2 hands across 2 tables):*');
    expect(text).toContain('1. Eve — *+24*');
    expect(text).toContain('2. Alice — *+12*');
    expect(text).toContain('*Table 1 (1 hands):*');
    expect(text).toContain('*VIP Table (1 hands):*');
    expect(text).toContain('• R1 East: Eve — Half Flush');
  });

  it('resolves legacy Base Hand/Chicken Hand to Half Flush and includes all bonuses in Mahjong WhatsApp results', () => {
    const mjMeet: Meet = {
      ...sampleMeet,
      id: 'mj-bonus-wa',
      title: 'SG Bonus Mahjong',
      sport: 'mahjong',
      scoringPresetId: 'mj_singapore',
      maxPlayers: 4,
      mahjongSeats: [
        { seatIndex: 0, playerId: 'p0', displayName: 'Alice', isGuestWalkIn: false },
        { seatIndex: 1, playerId: 'p1', displayName: 'Bob', isGuestWalkIn: false },
        { seatIndex: 2, playerId: 'p2', displayName: 'Carol', isGuestWalkIn: false },
        { seatIndex: 3, playerId: 'p3', displayName: 'Dave', isGuestWalkIn: false },
      ],
    };

    const events: MahjongEvent[] = [
      {
        id: 'ev-legacy-flush',
        meetId: 'mj-bonus-wa',
        seq: 1,
        type: 'win',
        deltas: [96, -32, -32, -32],
        voided: false,
        roundNumber: 1,
        tableWind: 'east',
        dealerSeat: 0,
        createdAt: 1000,
        createdBy: 'p0',
        createdByName: 'Alice',
        winnerSeat: 0,
        winMethod: 'self_draw',
        primaryHandName: 'Base Hand / Chicken Hand',
        effectiveScore: 4,
        breakdown: [
          { id: 'chicken', label: 'Base Hand / Chicken Hand', zh: '鸡糊', value: 0 },
          { id: 'halfColour', label: 'Half Flush (Hun Yi Se)', zh: '混一色', value: 2 },
          { id: 'dragonPung', label: 'Dragon Pong / Kong', zh: '箭刻', value: 1 },
          { id: 'flower', label: 'Matched Seat Flower', zh: '正花', value: 1 },
        ],
      },
    ];

    const text = formatMeetWhatsAppResults(mjMeet, [], {
      mahjongEvents: events,
    });
    expect(text).not.toContain('Base Hand / Chicken Hand');
    expect(text).toContain(
      'best 4 Tai: Half Flush (Half Flush +2, Dragon Pong / Kong +1, Matched Seat Flower +1)'
    );
    expect(text).toContain('• R1 East: Alice — Half Flush (4 Tai, Self-Draw, +96)');
    expect(text).toContain(
      '  ↳ Half Flush +2, Dragon Pong / Kong +1, Matched Seat Flower +1'
    );
    expect(buildWhatsAppShareUrl('Hello World')).toBe(
      'https://wa.me/?text=Hello%20World'
    );
  });
});
