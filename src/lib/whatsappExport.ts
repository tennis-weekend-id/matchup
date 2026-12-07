import { resolveLeaderboardIdentity } from './guestIdentity';
import { computeLeaderboard } from './leaderboard';
import { splitRoster } from './meetService';
import {
  SPORT_META,
  formatScoreSummary,
  formatTimeRange,
  getCourtDisplayLabel,
  getScoringPreset,
} from './sports';
import type { GuestLinkTarget, LeaderboardRow, Match, Meet } from '../types';

/**
 * Formats a meet's details, booked courts, joined roster, and waitlist into
 * clean WhatsApp-ready text for sharing in club groups.
 */
export function formatMeetWhatsAppInvite(
  meet: Pick<
    Meet,
    | 'title'
    | 'clubName'
    | 'sport'
    | 'scoringPresetId'
    | 'date'
    | 'startHour'
    | 'durationHours'
    | 'maxPlayers'
    | 'participants'
    | 'courtBookings'
  >
): string {
  const sportMeta = SPORT_META[meet.sport];
  const preset = getScoringPreset(meet.scoringPresetId);
  const { joined, waitlist } = splitRoster(meet);

  const lines: string[] = [
    `*${meet.title}*`,
    `${sportMeta.label}${preset ? ` · ${preset.label}` : ''}`,
    `Date: ${meet.date}`,
    `Time: ${formatTimeRange(meet.startHour, meet.durationHours)}`,
    `Venue: ${meet.clubName}`,
  ];

  if (meet.courtBookings && meet.courtBookings.length > 0) {
    const courtsSummary = meet.courtBookings
      .map(
        (cb) =>
          `${cb.courtLabel} (${String(cb.startHour).padStart(2, '0')}:00-${String(
            (cb.startHour + cb.durationHours) % 24
          ).padStart(2, '0')}:00)`
      )
      .join(', ');
    lines.push(`Courts: ${courtsSummary}`);
  }

  lines.push('');
  lines.push(`*Roster (${joined.length}/${meet.maxPlayers}):*`);
  if (joined.length === 0) {
    lines.push('_(No players yet)_');
  } else {
    joined.forEach((p, idx) => {
      const paid = p.flags?.some((f) => f.toLowerCase() === 'paid')
        ? ' [PAID]'
        : '';
      lines.push(`${idx + 1}. ${p.displayName}${paid}`);
    });
  }

  if (waitlist.length > 0) {
    lines.push('');
    lines.push(`*Waitlist (${waitlist.length}):*`);
    waitlist.forEach((p, idx) => {
      lines.push(`W${idx + 1}. ${p.displayName}`);
    });
  }

  return lines.join('\n');
}

/**
 * Formats a meet's completed match scores and standings into clean
 * WhatsApp-ready text.
 */
export function formatMeetWhatsAppResults(
  meet: Meet,
  matches: Match[],
  options?: {
    guestLinks?: ReadonlyMap<string, GuestLinkTarget>;
    guestNames?: ReadonlyMap<string, string>;
    userNames?: ReadonlyMap<string, string>;
    standings?: LeaderboardRow[];
  }
): string {
  const sportMeta = SPORT_META[meet.sport];
  const completed = matches
    .filter((m) => m.status === 'completed' && m.score)
    .sort((a, b) => a.round - b.round || a.court - b.court);

  const standings =
    options?.standings ??
    computeLeaderboard(matches, meet.sport, {
      guestLinks: options?.guestLinks,
      guestNames: options?.guestNames,
      userNames: options?.userNames,
    });

  const lines: string[] = [
    `*${meet.title} — Results*`,
    `${sportMeta.label} · ${meet.date} · ${meet.clubName}`,
  ];

  if (standings.length > 0) {
    lines.push('');
    lines.push('*Standings:*');
    standings.forEach((row, idx) => {
      const diffStr = row.diff > 0 ? `+${row.diff}` : String(row.diff);
      lines.push(
        `${idx + 1}. ${row.displayName} — ${row.wins}W-${row.losses}L (${row.winRate.toFixed(
          0
        )}%, ${diffStr})`
      );
    });
  }

  if (completed.length > 0) {
    lines.push('');
    lines.push(`*Match Scores (${completed.length}):*`);
    completed.forEach((m) => {
      const courtLabel = getCourtDisplayLabel(
        meet.sport,
        m.court,
        meet.courtBookings
      );
      const scoreText = m.score ? formatScoreSummary(m.score) : '-';
      const teamA = m.teamA.playerIds
        .map(
          (id, idx) =>
            resolveLeaderboardIdentity(
              id,
              m.teamA.playerNames[idx] || 'Player',
              options?.guestLinks,
              options?.guestNames,
              options?.userNames
            ).displayName
        )
        .join(' & ');
      const teamB = m.teamB.playerIds
        .map(
          (id, idx) =>
            resolveLeaderboardIdentity(
              id,
              m.teamB.playerNames[idx] || 'Player',
              options?.guestLinks,
              options?.guestNames,
              options?.userNames
            ).displayName
        )
        .join(' & ');
      lines.push(
        `• R${m.round} ${courtLabel}: ${teamA} vs ${teamB} → *${scoreText}*`
      );
    });
  }

  return lines.join('\n');
}
