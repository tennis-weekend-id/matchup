import { resolveLeaderboardIdentity } from './guestIdentity';
import { computeLeaderboard, getMatchFormat } from './leaderboard';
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
  Match,
  MatchFormat,
  Meet,
} from '../types';

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN_X = 40;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const TOP_MARGIN = 44;
const BOTTOM_MARGIN = 48;

type PdfFont = 'F1' | 'F2';

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

const COLORS = {
  slate900: { r: 15, g: 23, b: 42 },
  slate700: { r: 51, g: 65, b: 85 },
  slate500: { r: 100, g: 116, b: 139 },
  slate200: { r: 226, g: 232, b: 240 },
  slate100: { r: 241, g: 245, b: 249 },
  slate50: { r: 248, g: 250, b: 252 },
  emerald700: { r: 4, g: 120, b: 87 },
  emerald600: { r: 5, g: 150, b: 105 },
  emerald50: { r: 236, g: 253, b: 245 },
  rose600: { r: 225, g: 29, b: 72 },
  white: { r: 255, g: 255, b: 255 },
} as const;

function rgbFill(c: RgbColor): string {
  return `${(c.r / 255).toFixed(3)} ${(c.g / 255).toFixed(3)} ${(c.b / 255).toFixed(3)} rg`;
}

function rgbStroke(c: RgbColor): string {
  return `${(c.r / 255).toFixed(3)} ${(c.g / 255).toFixed(3)} ${(c.b / 255).toFixed(3)} RG`;
}

/**
 * Sanitizes text into ASCII + WinAnsi octal escapes so PDF byte offsets
 * remain exact and text renders cleanly in standard Helvetica fonts.
 */
export function sanitizePdfText(input: string): string {
  const normalized = input
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2192/g, '->')
    .replace(/\u00D7/g, 'x')
    .replace(/\u2026/g, '...');

  let out = '';
  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i);
    if (code === 0x5c || code === 0x28 || code === 0x29) {
      out += `\\${normalized[i]}`;
    } else if (code >= 0x20 && code <= 0x7e) {
      out += normalized[i];
    } else if (code === 0x00b7) {
      // WinAnsi middle dot
      out += '\\267';
    } else if (code >= 0x00a0 && code <= 0x00ff) {
      out += `\\${code.toString(8).padStart(3, '0')}`;
    } else if (code === 0x09 || code === 0x0a || code === 0x0d) {
      out += ' ';
    }
    // Unsupported characters (e.g. emojis) are omitted cleanly
  }
  return out;
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  if (maxChars <= 3) return text.slice(0, maxChars);
  return `${text.slice(0, maxChars - 3).trimEnd()}...`;
}

function wrapText(text: string, maxCharsPerLine: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word.length > maxCharsPerLine ? truncateText(word, maxCharsPerLine) : word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word.length > maxCharsPerLine ? truncateText(word, maxCharsPerLine) : word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

class PdfPageBuilder {
  private pages: string[][] = [[]];
  private currentIdx = 0;
  public y = PAGE_HEIGHT - TOP_MARGIN;

  private cmds(): string[] {
    return this.pages[this.currentIdx];
  }

  newPage(continuationHeader?: () => void) {
    this.pages.push([]);
    this.currentIdx = this.pages.length - 1;
    this.y = PAGE_HEIGHT - TOP_MARGIN;
    continuationHeader?.();
  }

  ensureSpace(requiredHeight: number, continuationHeader?: () => void) {
    if (this.y - requiredHeight < BOTTOM_MARGIN) {
      this.newPage(continuationHeader);
    }
  }

  drawRect(
    x: number,
    bottomY: number,
    width: number,
    height: number,
    options: { fill?: RgbColor; stroke?: RgbColor; lineWidth?: number }
  ) {
    const cmds = this.cmds();
    cmds.push('q');
    if (options.fill) cmds.push(rgbFill(options.fill));
    if (options.stroke) {
      cmds.push(rgbStroke(options.stroke));
      cmds.push(`${options.lineWidth ?? 0.75} w`);
    }
    cmds.push(`${x.toFixed(2)} ${bottomY.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re`);
    if (options.fill && options.stroke) cmds.push('B');
    else if (options.fill) cmds.push('f');
    else if (options.stroke) cmds.push('S');
    cmds.push('Q');
  }

  drawLine(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: RgbColor,
    lineWidth = 0.75
  ) {
    const cmds = this.cmds();
    cmds.push(
      'q',
      rgbStroke(color),
      `${lineWidth} w`,
      `${x1.toFixed(2)} ${y1.toFixed(2)} m`,
      `${x2.toFixed(2)} ${y2.toFixed(2)} l`,
      'S',
      'Q'
    );
  }

  drawText(
    text: string,
    x: number,
    y: number,
    options?: {
      font?: PdfFont;
      size?: number;
      color?: RgbColor;
      align?: 'left' | 'right' | 'center';
    }
  ) {
    const font = options?.font ?? 'F1';
    const size = options?.size ?? 10;
    const color = options?.color ?? COLORS.slate900;
    const align = options?.align ?? 'left';

    const clean = sanitizePdfText(text);
    // Approximate Helvetica average glyph width (~0.52 * fontSize) for right/center offsets
    const approxWidth = text.length * size * 0.52;
    let drawX = x;
    if (align === 'right') drawX = x - approxWidth;
    else if (align === 'center') drawX = x - approxWidth / 2;

    this.cmds().push(
      'BT',
      `/${font} ${size} Tf`,
      rgbFill(color),
      `1 0 0 1 ${drawX.toFixed(2)} ${y.toFixed(2)} Tm`,
      `(${clean}) Tj`,
      'ET'
    );
  }

  finalize(footerLeft: string): Uint8Array {
    const totalPages = this.pages.length;
    for (let i = 0; i < totalPages; i += 1) {
      this.currentIdx = i;
      this.drawLine(
        MARGIN_X,
        34,
        PAGE_WIDTH - MARGIN_X,
        34,
        COLORS.slate200,
        0.6
      );
      this.drawText(footerLeft, MARGIN_X, 21, {
        font: 'F1',
        size: 8,
        color: COLORS.slate500,
      });
      this.drawText(`Page ${i + 1} of ${totalPages}`, PAGE_WIDTH - MARGIN_X, 21, {
        font: 'F1',
        size: 8,
        color: COLORS.slate500,
        align: 'right',
      });
    }

    const objects: string[] = [];
    // 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold
    objects.push('<< /Type /Catalog /Pages 2 0 R >>');
    const pageObjIds: number[] = [];
    const pageEntries: Array<{ pageObjId: number; contentObjId: number; stream: string }> = [];

    let nextObjId = 5;
    for (const pageCmds of this.pages) {
      const contentObjId = nextObjId++;
      const pageObjId = nextObjId++;
      pageObjIds.push(pageObjId);
      pageEntries.push({
        pageObjId,
        contentObjId,
        stream: pageCmds.join('\n'),
      });
    }

    objects.push(
      `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>`
    );
    objects.push(
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
    );
    objects.push(
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
    );

    for (const entry of pageEntries) {
      objects.push(
        `<< /Length ${entry.stream.length} >>\nstream\n${entry.stream}\nendstream`
      );
      objects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${entry.contentObjId} 0 R >>`
      );
    }

    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [0];

    for (let i = 0; i < objects.length; i += 1) {
      offsets.push(pdf.length);
      pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    }

    const xrefStart = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += '0000000000 65535 f \n';
    for (let i = 1; i <= objects.length; i += 1) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

    const bytes = new Uint8Array(pdf.length);
    for (let i = 0; i < pdf.length; i += 1) {
      bytes[i] = pdf.charCodeAt(i) & 0xff;
    }
    return bytes;
  }
}

export interface BuildMeetPdfParams {
  meet: Meet;
  matches: Match[];
  guestLinks?: ReadonlyMap<string, GuestLinkTarget>;
  guestNames?: ReadonlyMap<string, string>;
  userNames?: ReadonlyMap<string, string>;
  exportedAt?: Date;
}

export function buildMeetScorePdfFilename(
  meet: Pick<Meet, 'title' | 'date'>
): string {
  const slug = meet.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const datePart = /^\d{4}-\d{2}-\d{2}$/.test(meet.date)
    ? meet.date
    : 'report';
  return `matchup-${slug || 'meet'}-${datePart}.pdf`;
}

function sortCompletedMatchesForReport(matches: Match[]): Match[] {
  return matches
    .filter((m) => m.status === 'completed')
    .sort((a, b) => {
      if (a.round !== b.round) return a.round - b.round;
      if (a.court !== b.court) return a.court - b.court;
      return (a.order ?? a.createdAt) - (b.order ?? b.createdAt);
    });
}

function drawStandingsSection(
  builder: PdfPageBuilder,
  title: string,
  rows: LeaderboardRow[],
  continuationHeader: () => void
) {
  if (rows.length === 0) return;

  builder.ensureSpace(58, continuationHeader);
  builder.drawText(title, MARGIN_X, builder.y, {
    font: 'F2',
    size: 11,
    color: COLORS.slate900,
  });
  builder.y -= 14;

  const drawTableHeader = () => {
    const headerBottom = builder.y - 18;
    builder.drawRect(MARGIN_X, headerBottom, CONTENT_WIDTH, 20, {
      fill: COLORS.slate100,
      stroke: COLORS.slate200,
    });
    const textY = headerBottom + 6;
    builder.drawText('#', MARGIN_X + 10, textY, {
      font: 'F2',
      size: 8.5,
      color: COLORS.slate700,
    });
    builder.drawText('PLAYER', MARGIN_X + 32, textY, {
      font: 'F2',
      size: 8.5,
      color: COLORS.slate700,
    });
    builder.drawText('MP', MARGIN_X + 278, textY, {
      font: 'F2',
      size: 8.5,
      color: COLORS.slate700,
      align: 'right',
    });
    builder.drawText('W', MARGIN_X + 318, textY, {
      font: 'F2',
      size: 8.5,
      color: COLORS.slate700,
      align: 'right',
    });
    builder.drawText('L', MARGIN_X + 356, textY, {
      font: 'F2',
      size: 8.5,
      color: COLORS.slate700,
      align: 'right',
    });
    builder.drawText('PTS', MARGIN_X + 412, textY, {
      font: 'F2',
      size: 8.5,
      color: COLORS.slate700,
      align: 'right',
    });
    builder.drawText('+/-', MARGIN_X + 458, textY, {
      font: 'F2',
      size: 8.5,
      color: COLORS.slate700,
      align: 'right',
    });
    builder.drawText('WIN%', MARGIN_X + CONTENT_WIDTH - 10, textY, {
      font: 'F2',
      size: 8.5,
      color: COLORS.slate700,
      align: 'right',
    });
    builder.y = headerBottom;
  };

  drawTableHeader();

  rows.forEach((row, index) => {
    const rowHeight = 20;
    if (builder.y - rowHeight < BOTTOM_MARGIN) {
      builder.newPage(continuationHeader);
      builder.drawText(`${title} (cont.)`, MARGIN_X, builder.y, {
        font: 'F2',
        size: 11,
        color: COLORS.slate900,
      });
      builder.y -= 14;
      drawTableHeader();
    }

    const rowBottom = builder.y - rowHeight;
    builder.drawRect(MARGIN_X, rowBottom, CONTENT_WIDTH, rowHeight, {
      fill: index % 2 === 1 ? COLORS.slate50 : COLORS.white,
      stroke: COLORS.slate200,
      lineWidth: 0.5,
    });

    const textY = rowBottom + 6.5;
    const playerLabel = row.isWalkInGuest
      ? `${row.displayName} (Guest)`
      : row.displayName;

    builder.drawText(String(index + 1), MARGIN_X + 10, textY, {
      font: 'F2',
      size: 9,
      color: COLORS.slate700,
    });
    builder.drawText(truncateText(playerLabel, 34), MARGIN_X + 32, textY, {
      font: index < 3 ? 'F2' : 'F1',
      size: 9,
      color: COLORS.slate900,
    });
    builder.drawText(String(row.mp), MARGIN_X + 278, textY, {
      font: 'F1',
      size: 9,
      color: COLORS.slate700,
      align: 'right',
    });
    builder.drawText(String(row.wins), MARGIN_X + 318, textY, {
      font: 'F2',
      size: 9,
      color: COLORS.emerald700,
      align: 'right',
    });
    builder.drawText(String(row.losses), MARGIN_X + 356, textY, {
      font: 'F1',
      size: 9,
      color: COLORS.rose600,
      align: 'right',
    });
    builder.drawText(
      `${row.scoreFor}-${row.scoreAgainst}`,
      MARGIN_X + 412,
      textY,
      {
        font: 'F1',
        size: 8.5,
        color: COLORS.slate700,
        align: 'right',
      }
    );
    builder.drawText(
      row.diff > 0 ? `+${row.diff}` : String(row.diff),
      MARGIN_X + 458,
      textY,
      {
        font: 'F2',
        size: 9,
        color:
          row.diff > 0
            ? COLORS.emerald700
            : row.diff < 0
            ? COLORS.rose600
            : COLORS.slate500,
        align: 'right',
      }
    );
    builder.drawText(
      `${row.winRate.toFixed(0)}%`,
      MARGIN_X + CONTENT_WIDTH - 10,
      textY,
      {
        font: 'F2',
        size: 9,
        color: COLORS.slate900,
        align: 'right',
      }
    );

    builder.y = rowBottom;
  });

  builder.y -= 16;
}

export function buildMeetScorePdfBytes({
  meet,
  matches,
  guestLinks,
  guestNames,
  userNames,
  exportedAt = new Date(),
}: BuildMeetPdfParams): Uint8Array {
  const sportMeta = SPORT_META[meet.sport];
  const preset = getScoringPreset(meet.scoringPresetId);
  const { joined } = splitRoster(meet);
  const completedMatches = sortCompletedMatchesForReport(matches);

  const builder = new PdfPageBuilder();

  const drawContinuationHeader = () => {
    builder.drawText(
      `MatchUp by Tennis Weekend  \u00b7  ${truncateText(meet.title, 48)}`,
      MARGIN_X,
      builder.y,
      { font: 'F2', size: 9, color: COLORS.slate500 }
    );
    builder.y -= 8;
    builder.drawLine(
      MARGIN_X,
      builder.y,
      PAGE_WIDTH - MARGIN_X,
      builder.y,
      COLORS.slate200
    );
    builder.y -= 16;
  };

  // Top Header Banner
  const bannerHeight = 62;
  const bannerBottom = builder.y - bannerHeight;
  builder.drawRect(MARGIN_X, bannerBottom, CONTENT_WIDTH, bannerHeight, {
    fill: COLORS.slate900,
  });
  builder.drawRect(MARGIN_X, bannerBottom, 5, bannerHeight, {
    fill: COLORS.emerald600,
  });
  builder.drawText('MATCHUP BY TENNIS WEEKEND  \u00b7  COMPLETED MEET SCORES', MARGIN_X + 16, bannerBottom + 42, {
    font: 'F2',
    size: 8.5,
    color: { r: 110, g: 231, b: 183 },
  });
  builder.drawText(truncateText(meet.title, 48), MARGIN_X + 16, bannerBottom + 20, {
    font: 'F2',
    size: 16,
    color: COLORS.white,
  });
  builder.drawText(meet.date, PAGE_WIDTH - MARGIN_X - 14, bannerBottom + 22, {
    font: 'F2',
    size: 10,
    color: COLORS.white,
    align: 'right',
  });
  builder.y = bannerBottom - 14;

  // Meet Details Summary Card
  const cardHeight = 66;
  const cardBottom = builder.y - cardHeight;
  builder.drawRect(MARGIN_X, cardBottom, CONTENT_WIDTH, cardHeight, {
    fill: COLORS.slate50,
    stroke: COLORS.slate200,
  });
  const colRightX = MARGIN_X + 275;
  builder.drawText(
    `Sport: ${sportMeta.label} (${preset?.label ?? meet.scoringPresetId})`,
    MARGIN_X + 12,
    cardBottom + 46,
    { font: 'F2', size: 9.5, color: COLORS.slate900 }
  );
  builder.drawText(
    `Venue: ${truncateText(meet.clubName, 42)}`,
    MARGIN_X + 12,
    cardBottom + 30,
    { font: 'F1', size: 9, color: COLORS.slate700 }
  );
  builder.drawText(
    `Host: ${truncateText(meet.hostName, 36)}`,
    MARGIN_X + 12,
    cardBottom + 14,
    { font: 'F1', size: 9, color: COLORS.slate700 }
  );

  builder.drawText(
    `Schedule: ${meet.date}  ${formatTimeRange(meet.startHour, meet.durationHours)}`,
    colRightX,
    cardBottom + 46,
    { font: 'F1', size: 9, color: COLORS.slate700 }
  );
  builder.drawText(
    `Players: ${joined.length} / ${meet.maxPlayers} joined`,
    colRightX,
    cardBottom + 30,
    { font: 'F1', size: 9, color: COLORS.slate700 }
  );
  builder.drawText(
    `Completed Matches: ${completedMatches.length}`,
    colRightX,
    cardBottom + 14,
    { font: 'F2', size: 9, color: COLORS.emerald700 }
  );
  builder.y = cardBottom - 20;

  // Final Standings Section(s)
  const formatsPresent: MatchFormat[] = [];
  if (completedMatches.some((m) => getMatchFormat(m) === 'singles')) {
    formatsPresent.push('singles');
  }
  if (completedMatches.some((m) => getMatchFormat(m) === 'doubles')) {
    formatsPresent.push('doubles');
  }

  for (const fmt of formatsPresent) {
    const rows = computeLeaderboard(completedMatches, meet.sport, {
      formatFilter: fmt,
      includeWalkInGuests: true,
      guestLinks,
      guestNames,
      userNames,
    });
    const label =
      fmt === 'singles'
        ? 'Final Standings - Singles (1v1)'
        : 'Final Standings - Doubles (2v2)';
    drawStandingsSection(builder, label, rows, drawContinuationHeader);
  }

  // Match Scores Section
  builder.ensureSpace(44, drawContinuationHeader);
  builder.drawText(
    `Match Scores (${completedMatches.length})`,
    MARGIN_X,
    builder.y,
    { font: 'F2', size: 11, color: COLORS.slate900 }
  );
  builder.y -= 14;

  if (completedMatches.length === 0) {
    const boxBottom = builder.y - 34;
    builder.drawRect(MARGIN_X, boxBottom, CONTENT_WIDTH, 34, {
      fill: COLORS.slate50,
      stroke: COLORS.slate200,
    });
    builder.drawText(
      'No completed matches were recorded for this meet.',
      MARGIN_X + 12,
      boxBottom + 13,
      { font: 'F1', size: 9.5, color: COLORS.slate500 }
    );
    builder.y = boxBottom - 12;
  } else {
    completedMatches.forEach((match, idx) => {
      const resolveNames = (ids: string[], names: string[]) =>
        ids.map(
          (id, i) =>
            resolveLeaderboardIdentity(
              id,
              names[i] || 'Player',
              guestLinks,
              guestNames,
              userNames
            ).displayName
        );
      const teamAText = resolveNames(
        match.teamA.playerIds,
        match.teamA.playerNames
      ).join(' & ');
      const teamBText = resolveNames(
        match.teamB.playerIds,
        match.teamB.playerNames
      ).join(' & ');
      const scoreSummary = match.score ? formatScoreSummary(match.score) : '-';
      const totalSummary = match.score
        ? `(${match.score.teamATotal}-${match.score.teamBTotal})`
        : '';
      const winnerLabel =
        match.score?.winner === 'A'
          ? 'Team A Won'
          : match.score?.winner === 'B'
          ? 'Team B Won'
          : match.score?.winner === 'draw'
          ? 'Draw'
          : 'Final';

      const matchupLines = wrapText(`${teamAText}  vs  ${teamBText}`, 48);
      const rowHeight = Math.max(36, 20 + matchupLines.length * 12);

      if (builder.y - rowHeight < BOTTOM_MARGIN) {
        builder.newPage(drawContinuationHeader);
        builder.drawText(
          `Match Scores (${completedMatches.length}) (cont.)`,
          MARGIN_X,
          builder.y,
          { font: 'F2', size: 11, color: COLORS.slate900 }
        );
        builder.y -= 14;
      }

      const rowBottom = builder.y - rowHeight;
      builder.drawRect(MARGIN_X, rowBottom, CONTENT_WIDTH, rowHeight, {
        fill: idx % 2 === 1 ? COLORS.slate50 : COLORS.white,
        stroke: COLORS.slate200,
        lineWidth: 0.6,
      });

      const courtLabel = getCourtDisplayLabel(
        meet.sport,
        match.court,
        meet.courtBookings
      );
      const metaLine = `M${idx + 1}  \u00b7  R${match.round}  \u00b7  ${courtLabel}  \u00b7  ${
        match.format === 'singles' ? '1v1' : '2v2'
      }`;
      builder.drawText(metaLine, MARGIN_X + 10, rowBottom + rowHeight - 13, {
        font: 'F2',
        size: 8,
        color: COLORS.slate500,
      });

      matchupLines.forEach((line, lineIdx) => {
        builder.drawText(
          line,
          MARGIN_X + 10,
          rowBottom + rowHeight - 25 - lineIdx * 12,
          {
            font: 'F2',
            size: 9.5,
            color: COLORS.slate900,
          }
        );
      });

      builder.drawText(
        `${scoreSummary} ${totalSummary}`.trim(),
        PAGE_WIDTH - MARGIN_X - 10,
        rowBottom + rowHeight - 16,
        {
          font: 'F2',
          size: 10,
          color: COLORS.emerald700,
          align: 'right',
        }
      );
      builder.drawText(
        winnerLabel,
        PAGE_WIDTH - MARGIN_X - 10,
        rowBottom + rowHeight - 29,
        {
          font: 'F1',
          size: 8,
          color: COLORS.slate500,
          align: 'right',
        }
      );

      builder.y = rowBottom - 4;
    });
  }

  const exportedStamp = `${exportedAt.getFullYear()}-${String(
    exportedAt.getMonth() + 1
  ).padStart(2, '0')}-${String(exportedAt.getDate()).padStart(2, '0')} ${String(
    exportedAt.getHours()
  ).padStart(2, '0')}:${String(exportedAt.getMinutes()).padStart(2, '0')}`;

  return builder.finalize(
    `MatchUp by Tennis Weekend  \u00b7  Exported ${exportedStamp}`
  );
}

export function downloadMeetScorePdf(params: BuildMeetPdfParams): string {
  const bytes = buildMeetScorePdfBytes(params);
  const filename = buildMeetScorePdfFilename(params.meet);
  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
  const blob = new Blob([buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
