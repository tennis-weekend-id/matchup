import { resolveLeaderboardIdentity } from './guestIdentity';
import { computeLeaderboard } from './leaderboard';
import {
  INSTANT_KIND_META,
  WIND_BY_ID,
  computeMahjongMultiTableMeetSummary,
  filterMahjongEventsForTable,
  formatMahjongBreakdownSummary,
  getMahjongVariantLabel,
  getScoreUnitLabel,
  isMahjongSeatReplaceEvent,
  resolveMahjongEventSeatTimeline,
  resolveMahjongTables,
  resolveMahjongWinHandName,
  resolveMeetMahjongConfig,
} from './mahjong';
import { splitRoster } from './meetService';
import {
  SPORT_META,
  formatScoreSummary,
  formatTimeRange,
  getCourtDisplayLabel,
  getScoringPreset,
} from './sports';
import type {
  GuestLinkTarget,
  LeaderboardRow,
  MahjongEvent,
  Match,
  Meet,
} from '../types';

export const MAX_WHATSAPP_URL_TEXT_LENGTH = 2000;

export function buildWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}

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
    mahjongEvents?: readonly MahjongEvent[];
  }
): string {
  const sportMeta = SPORT_META[meet.sport];

  if (meet.sport === 'mahjong') {
    const cfg = resolveMeetMahjongConfig(
      meet.scoringPresetId,
      meet.mahjongConfig
    );
    const unit = getScoreUnitLabel(cfg.variant);
    const allRawEvents = options?.mahjongEvents ?? [];
    const tables = resolveMahjongTables(meet, allRawEvents);
    const isMultiTable = tables.length > 1;
    const { meetSummary, perTableSummaries } =
      computeMahjongMultiTableMeetSummary(tables, allRawEvents, cfg);
    const summary = meetSummary ?? meet.mahjongSummary;

    const lines: string[] = [
      `*${meet.title} — Mahjong Results*`,
      `${getMahjongVariantLabel(cfg.variant)} · ${meet.date} · ${meet.clubName}`,
    ];

    const appendEventLogLines = (
      tableSeats: NonNullable<(typeof tables)[number]['seats']>,
      tableRawEvents: readonly MahjongEvent[]
    ) => {
      const tableActiveEvents = tableRawEvents.filter((e) => !e.voided);
      if (tableActiveEvents.length === 0) return;
      const timeline = resolveMahjongEventSeatTimeline(
        tableSeats,
        tableRawEvents
      );
      const fallbackSeats = timeline.finalSeats;
      tableActiveEvents.forEach((ev) => {
        const evSeats = timeline.seatsAtEventId.get(ev.id) ?? fallbackSeats;
        const w = WIND_BY_ID[ev.tableWind];
        if (isMahjongSeatReplaceEvent(ev)) {
          lines.push(
            `• R${ev.roundNumber} ${w.label}: ${ev.outgoingPlayer.displayName} replaced by ${ev.incomingPlayer.displayName} (Seat ${ev.replacedSeat + 1})`
          );
        } else if (ev.type === 'win' && ev.winnerSeat !== undefined) {
          const winner = evSeats[ev.winnerSeat]?.displayName ?? 'Player';
          const gain = ev.deltas[ev.winnerSeat];
          const handName = resolveMahjongWinHandName(ev);
          const breakdownSummary = formatMahjongBreakdownSummary(ev);
          const how =
            ev.winMethod === 'self_draw'
              ? 'Self-Draw'
              : ev.winMethod === 'bao'
              ? `Pay-All by ${evSeats[ev.baoSeat ?? 0]?.displayName ?? 'opponent'}`
              : `off ${evSeats[ev.shooterSeat ?? 0]?.displayName ?? 'discard'}`;
          lines.push(
            `• R${ev.roundNumber} ${w.label}: ${winner} — ${handName} (${ev.effectiveScore ?? 0} ${unit}, ${how}, +${gain})`
          );
          if (breakdownSummary) {
            lines.push(`  ↳ ${breakdownSummary}`);
          }
        } else if (
          ev.type === 'instant' &&
          ev.receiverSeat !== undefined &&
          ev.instantKind
        ) {
          const receiver = evSeats[ev.receiverSeat]?.displayName ?? 'Player';
          const meta = INSTANT_KIND_META[ev.instantKind];
          lines.push(
            `• R${ev.roundNumber} ${w.label}: ${receiver} — ${meta.label} (+${ev.deltas[ev.receiverSeat]})`
          );
        } else if (ev.type === 'draw') {
          lines.push(`• R${ev.roundNumber} ${w.label}: Draw round`);
        }
      });
    };

    if (summary && summary.players.length > 0) {
      const ranked = [...summary.players].sort(
        (a, b) => b.netPoints - a.netPoints || b.handsWon - a.handsWon
      );
      lines.push('');
      lines.push(
        isMultiTable
          ? `*Overall Standings (${summary.totalHands} hands across ${tables.length} tables):*`
          : `*Standings (${summary.totalHands} hands):*`
      );
      const formatBestHandInline = (p: (typeof summary.players)[number]) => {
        if (p.highestHandScore <= 0) return '';
        const bestName = resolveMahjongWinHandName({
          primaryHandName: p.highestHandName,
          breakdown: p.highestHandBreakdown,
          effectiveScore: p.highestHandScore,
        });
        const bestBreakdown = formatMahjongBreakdownSummary(
          p.highestHandBreakdown
        );
        if (bestBreakdown) {
          return `, best ${p.highestHandScore} ${unit}: ${bestName} (${bestBreakdown})`;
        }
        return `, best ${p.highestHandScore} ${unit}: ${bestName}`;
      };

      ranked.forEach((p, idx) => {
        const netStr = p.netPoints > 0 ? `+${p.netPoints}` : String(p.netPoints);
        const bestStr = formatBestHandInline(p);
        const statusStr = p.isSeated === false ? ' (subbed out)' : '';
        lines.push(
          `${idx + 1}. ${p.displayName}${statusStr} — *${netStr}* (${p.handsWon}W, ${p.selfDraws} Zimo${bestStr})`
        );
      });
    }

    if (!isMultiTable) {
      const onlyTable = tables[0];
      const activeEvents = allRawEvents.filter((e) => !e.voided);
      if (activeEvents.length > 0 && onlyTable?.seats && onlyTable.seats.length === 4) {
        lines.push('');
        lines.push(`*Round Log (${activeEvents.length}):*`);
        appendEventLogLines(onlyTable.seats, allRawEvents);
      }
    } else {
      for (const table of tables) {
        const tSummary = perTableSummaries.get(table.tableId);
        const tEvents = filterMahjongEventsForTable(
          allRawEvents,
          table.tableId,
          tables
        );
        const tActiveEvents = tEvents.filter((e) => !e.voided);
        if (!tSummary && tActiveEvents.length === 0) continue;

        lines.push('');
        lines.push(
          `*${table.label} (${tSummary?.totalHands ?? 0} hands):*`
        );
        if (tSummary && tSummary.players.length > 0) {
          const ranked = [...tSummary.players].sort(
            (a, b) => b.netPoints - a.netPoints || b.handsWon - a.handsWon
          );
          ranked.forEach((p, idx) => {
            const netStr =
              p.netPoints > 0 ? `+${p.netPoints}` : String(p.netPoints);
            const bestName =
              p.highestHandScore > 0
                ? resolveMahjongWinHandName({
                    primaryHandName: p.highestHandName,
                    breakdown: p.highestHandBreakdown,
                    effectiveScore: p.highestHandScore,
                  })
                : null;
            const bestBreakdown =
              p.highestHandScore > 0
                ? formatMahjongBreakdownSummary(p.highestHandBreakdown)
                : '';
            const bestStr =
              p.highestHandScore > 0 && bestName
                ? bestBreakdown
                  ? `, best ${p.highestHandScore} ${unit}: ${bestName} (${bestBreakdown})`
                  : `, best ${p.highestHandScore} ${unit}: ${bestName}`
                : '';
            const statusStr = p.isSeated === false ? ' (subbed out)' : '';
            lines.push(
              `${idx + 1}. ${p.displayName}${statusStr} — *${netStr}* (${p.handsWon}W, ${p.selfDraws} Zimo${bestStr})`
            );
          });
        }
        if (tActiveEvents.length > 0 && table.seats && table.seats.length === 4) {
          lines.push(`_${table.label} Log (${tActiveEvents.length}):_`);
          appendEventLogLines(table.seats, tEvents);
        }
      }
    }

    return lines.join('\n');
  }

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
