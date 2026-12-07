import { describe, expect, it } from 'vitest';
import {
  buildMeetScorePdfBytes,
  buildMeetScorePdfFilename,
  sanitizePdfText,
} from '../pdfExport';
import type { Match, Meet } from '../../types';

function makeCompletedMeet(overrides: Partial<Meet> = {}): Meet {
  return {
    id: 'meet-1',
    title: 'Sunday Padel Showdown',
    clubName: 'FlowPadel Medan',
    sport: 'padel',
    scoringPresetId: 'pad_set_6',
    date: '2026-12-07',
    startHour: 19,
    durationHours: 2,
    startsAtMs: new Date(2026, 11, 7, 19, 0, 0).getTime(),
    maxPlayers: 8,
    hostId: 'u1',
    hostName: 'Alex',
    status: 'completed',
    participants: [
      { id: 'u1', displayName: 'Alex', isGuestWalkIn: false, joinedAt: 1 },
      { id: 'u2', displayName: 'Budi', isGuestWalkIn: false, joinedAt: 2 },
      { id: 'u3', displayName: 'Clara', isGuestWalkIn: false, joinedAt: 3 },
      { id: 'u4', displayName: 'Dani', isGuestWalkIn: false, joinedAt: 4 },
    ],
    participantUids: ['u1', 'u2', 'u3', 'u4'],
    createdAt: 1000,
    updatedAt: 2000,
    ...overrides,
  };
}

function makeCompletedMatch(overrides: Partial<Match> = {}): Match {
  return {
    id: 'match-1',
    meetId: 'meet-1',
    sport: 'padel',
    scoringPresetId: 'pad_set_6',
    round: 1,
    court: 1,
    order: 1,
    format: 'doubles',
    generationMode: 'round_robin',
    teamA: {
      playerIds: ['u1', 'u2'],
      playerNames: ['Alex', 'Budi'],
    },
    teamB: {
      playerIds: ['u3', 'u4'],
      playerNames: ['Clara', 'Dani'],
    },
    score: {
      sets: [{ a: 6, b: 4 }],
      teamATotal: 6,
      teamBTotal: 4,
      teamASetsWon: 1,
      teamBSetsWon: 0,
      winner: 'A',
    },
    status: 'completed',
    createdAt: 1000,
    updatedAt: 2000,
    completedAt: 2000,
    ...overrides,
  };
}

describe('pdfExport', () => {
  it('builds a clean filename slug with date', () => {
    expect(
      buildMeetScorePdfFilename({
        title: 'Friday Night Rally (Medan)',
        date: '2026-12-07',
      })
    ).toBe('matchup-friday-night-rally-medan-2026-12-07.pdf');
  });

  it('sanitizes special punctuation and PDF control characters', () => {
    expect(sanitizePdfText('Alex (Host) – 19:00 · Win')).toBe(
      'Alex \\(Host\\) - 19:00 \\267 Win'
    );
  });

  it('generates a valid PDF 1.4 document with standings and match scores', () => {
    const meet = makeCompletedMeet();
    const matches: Match[] = [
      makeCompletedMatch({ id: 'm1', round: 1, court: 1 }),
      makeCompletedMatch({
        id: 'm2',
        round: 2,
        court: 1,
        order: 2,
        teamA: { playerIds: ['u1', 'u3'], playerNames: ['Alex', 'Clara'] },
        teamB: { playerIds: ['u2', 'u4'], playerNames: ['Budi', 'Dani'] },
        score: {
          sets: [{ a: 4, b: 6 }],
          teamATotal: 4,
          teamBTotal: 6,
          teamASetsWon: 0,
          teamBSetsWon: 1,
          winner: 'B',
        },
      }),
      // Scheduled match should be excluded from completed score export
      makeCompletedMatch({
        id: 'm3',
        round: 3,
        status: 'scheduled',
        score: null,
      }),
    ];

    const bytes = buildMeetScorePdfBytes({
      meet,
      matches,
      exportedAt: new Date(2026, 11, 7, 21, 30),
    });

    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('Sunday Padel Showdown');
    expect(text).toContain('FlowPadel Medan');
    expect(text).toContain('Final Standings - Doubles');
    expect(text).toContain('Match Scores \\(2\\)');
    expect(text).toContain('6-4 \\(6-4\\)');
    expect(text).toContain('4-6 \\(4-6\\)');
    expect(text).toContain('Page 1 of 1');
  });

  it('paginates cleanly when a completed meet has many matches', () => {
    const meet = makeCompletedMeet();
    const manyMatches = Array.from({ length: 28 }, (_, idx) =>
      makeCompletedMatch({
        id: `m-${idx + 1}`,
        round: Math.floor(idx / 2) + 1,
        court: (idx % 2) + 1,
        order: idx + 1,
      })
    );

    const bytes = buildMeetScorePdfBytes({
      meet,
      matches: manyMatches,
      exportedAt: new Date(2026, 11, 7, 22, 0),
    });

    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toContain('/Count 2');
    expect(text).toContain('Page 1 of 2');
    expect(text).toContain('Page 2 of 2');
  });

  it('resolves renamed guests and updated registered user names in PDF standings and scores', () => {
    const meet = makeCompletedMeet();
    const match = makeCompletedMatch({
      teamA: { playerIds: ['u1', 'guest_old'], playerNames: ['Alex Old', 'Budi Old'] },
      teamB: { playerIds: ['u3', 'u4'], playerNames: ['Clara', 'Dani'] },
    });

    const bytes = buildMeetScorePdfBytes({
      meet,
      matches: [match],
      guestNames: new Map([['guest_old', 'Budi Renamed']]),
      userNames: new Map([['u1', 'Alex Updated']]),
      exportedAt: new Date(2026, 11, 7, 22, 0),
    });

    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toContain('Alex Updated');
    expect(text).toContain('Budi Renamed');
    expect(text).not.toContain('Alex Old');
    expect(text).not.toContain('Budi Old');
  });
});
