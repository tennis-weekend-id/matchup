import {
  DEFAULT_HEATMAP_BOUNDS,
  computeEventDensityGrid,
  getSideTeamLabel,
  intensityToInfernoRgba,
} from './courtHeatmapMath';
import { ITF_COURT } from './courtSightSchema';
import { resolveLeaderboardIdentity } from './guestIdentity';
import { computeLeaderboard, getMatchFormat } from './leaderboard';
import {
  INSTANT_KIND_META,
  WIND_BY_ID,
  computeMahjongMultiTableMeetSummary,
  filterMahjongEventsForTable,
  formatMahjongBreakdownSummary,
  getMahjongEventTableId,
  getMahjongVariantLabel,
  getScoreUnitLabel,
  isMahjongSeatReplaceEvent,
  resolveMahjongEventSeatTimeline,
  resolveMahjongTables,
  resolveMahjongWinHandName,
  resolveMeetMahjongConfig,
} from './mahjong';
import { getMahjongEvents } from './mahjongService';
import { getMatchCourtSightAnalytics } from './matchAnalyticsService';
import { splitRoster } from './meetService';
import { getMeetStartsAtMs } from './meetStatus';
import {
  SPORT_META,
  formatScoreSummary,
  formatTimeRange,
  getCourtDisplayLabel,
  getScoringPreset,
} from './sports';
import type {
  CourtSightMatchAnalytics,
  GuestLinkTarget,
  LeaderboardRow,
  MahjongEvent,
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
  slate800: { r: 30, g: 41, b: 59 },
  slate700: { r: 51, g: 65, b: 85 },
  slate500: { r: 100, g: 116, b: 139 },
  slate300: { r: 203, g: 213, b: 225 },
  slate200: { r: 226, g: 232, b: 240 },
  slate100: { r: 241, g: 245, b: 249 },
  slate50: { r: 248, g: 250, b: 252 },
  emerald700: { r: 4, g: 120, b: 87 },
  emerald600: { r: 5, g: 150, b: 105 },
  emerald500: { r: 34, g: 197, b: 94 },
  emerald50: { r: 236, g: 253, b: 245 },
  amber700: { r: 180, g: 83, b: 9 },
  amber500: { r: 245, g: 158, b: 11 },
  amber100: { r: 254, g: 243, b: 199 },
  amber50: { r: 255, g: 251, b: 235 },
  rose600: { r: 225, g: 29, b: 72 },
  rose500: { r: 239, g: 68, b: 68 },
  sky400: { r: 56, g: 189, b: 248 },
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

  drawCircle(
    cx: number,
    cy: number,
    radius: number,
    options: { fill?: RgbColor; stroke?: RgbColor; lineWidth?: number }
  ) {
    const k = 0.5522847498 * radius;
    const cmds = this.cmds();
    cmds.push('q');
    if (options.fill) cmds.push(rgbFill(options.fill));
    if (options.stroke) {
      cmds.push(rgbStroke(options.stroke));
      cmds.push(`${options.lineWidth ?? 0.5} w`);
    }
    cmds.push(
      `${(cx + radius).toFixed(2)} ${cy.toFixed(2)} m`,
      `${(cx + radius).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx + k).toFixed(2)} ${(cy + radius).toFixed(2)} ${cx.toFixed(2)} ${(cy + radius).toFixed(2)} c`,
      `${(cx - k).toFixed(2)} ${(cy + radius).toFixed(2)} ${(cx - radius).toFixed(2)} ${(cy + k).toFixed(2)} ${(cx - radius).toFixed(2)} ${cy.toFixed(2)} c`,
      `${(cx - radius).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx - k).toFixed(2)} ${(cy - radius).toFixed(2)} ${cx.toFixed(2)} ${(cy - radius).toFixed(2)} c`,
      `${(cx + k).toFixed(2)} ${(cy - radius).toFixed(2)} ${(cx + radius).toFixed(2)} ${(cy - k).toFixed(2)} ${(cx + radius).toFixed(2)} ${cy.toFixed(2)} c`
    );
    if (options.fill && options.stroke) cmds.push('B');
    else if (options.fill) cmds.push('f');
    else if (options.stroke) cmds.push('S');
    cmds.push('Q');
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
  mahjongEvents?: readonly MahjongEvent[];
  guestLinks?: ReadonlyMap<string, GuestLinkTarget>;
  guestNames?: ReadonlyMap<string, string>;
  userNames?: ReadonlyMap<string, string>;
  analyticsByMatchId?: ReadonlyMap<string, CourtSightMatchAnalytics>;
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

function blendRgbaOverBackground(
  rgba: [number, number, number, number],
  bg: RgbColor
): RgbColor {
  const alpha = Math.min(1, Math.max(0, rgba[3] / 255));
  return {
    r: Math.round(bg.r * (1 - alpha) + rgba[0] * alpha),
    g: Math.round(bg.g * (1 - alpha) + rgba[1] * alpha),
    b: Math.round(bg.b * (1 - alpha) + rgba[2] * alpha),
  };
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
    builder.drawText('#', MARGIN_X + 8, textY, {
      font: 'F2',
      size: 8,
      color: COLORS.slate700,
    });
    builder.drawText('PLAYER', MARGIN_X + 26, textY, {
      font: 'F2',
      size: 8,
      color: COLORS.slate700,
    });
    builder.drawText('MP', MARGIN_X + 216, textY, {
      font: 'F2',
      size: 8,
      color: COLORS.slate700,
      align: 'right',
    });
    builder.drawText('W-L', MARGIN_X + 258, textY, {
      font: 'F2',
      size: 8,
      color: COLORS.slate700,
      align: 'right',
    });
    builder.drawText('PTS', MARGIN_X + 306, textY, {
      font: 'F2',
      size: 8,
      color: COLORS.slate700,
      align: 'right',
    });
    builder.drawText('+/-', MARGIN_X + 344, textY, {
      font: 'F2',
      size: 8,
      color: COLORS.slate700,
      align: 'right',
    });
    builder.drawText('AVG', MARGIN_X + 382, textY, {
      font: 'F2',
      size: 8,
      color: COLORS.slate700,
      align: 'right',
    });
    builder.drawText('STK', MARGIN_X + 418, textY, {
      font: 'F2',
      size: 8,
      color: COLORS.slate700,
      align: 'right',
    });
    builder.drawText('FORM', MARGIN_X + 470, textY, {
      font: 'F2',
      size: 8,
      color: COLORS.slate700,
      align: 'right',
    });
    builder.drawText('WIN%', MARGIN_X + CONTENT_WIDTH - 8, textY, {
      font: 'F2',
      size: 8,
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
    const avgDiff = row.avgDiff ?? (row.mp > 0 ? Number((row.diff / row.mp).toFixed(1)) : 0);
    const streakText = row.currentStreak
      ? `${row.currentStreak.count}${row.currentStreak.type}`
      : '-';
    const formText =
      row.recentForm && row.recentForm.length > 0
        ? row.recentForm.join('')
        : '-';

    builder.drawText(String(index + 1), MARGIN_X + 8, textY, {
      font: 'F2',
      size: 8.5,
      color: COLORS.slate700,
    });
    builder.drawText(truncateText(playerLabel, 24), MARGIN_X + 26, textY, {
      font: index < 3 ? 'F2' : 'F1',
      size: 8.5,
      color: COLORS.slate900,
    });
    builder.drawText(String(row.mp), MARGIN_X + 216, textY, {
      font: 'F1',
      size: 8.5,
      color: COLORS.slate700,
      align: 'right',
    });
    builder.drawText(`${row.wins}-${row.losses}`, MARGIN_X + 258, textY, {
      font: 'F2',
      size: 8.5,
      color: COLORS.emerald700,
      align: 'right',
    });
    builder.drawText(
      `${row.scoreFor}-${row.scoreAgainst}`,
      MARGIN_X + 306,
      textY,
      {
        font: 'F1',
        size: 8,
        color: COLORS.slate700,
        align: 'right',
      }
    );
    builder.drawText(
      row.diff > 0 ? `+${row.diff}` : String(row.diff),
      MARGIN_X + 344,
      textY,
      {
        font: 'F2',
        size: 8.5,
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
      avgDiff > 0 ? `+${avgDiff.toFixed(1)}` : avgDiff.toFixed(1),
      MARGIN_X + 382,
      textY,
      {
        font: 'F1',
        size: 8,
        color: COLORS.slate700,
        align: 'right',
      }
    );
    builder.drawText(streakText, MARGIN_X + 418, textY, {
      font: row.currentStreak?.type === 'W' && row.currentStreak.count >= 2 ? 'F2' : 'F1',
      size: 8,
      color:
        row.currentStreak?.type === 'W' && row.currentStreak.count >= 2
          ? COLORS.amber700
          : COLORS.slate500,
      align: 'right',
    });
    builder.drawText(formText, MARGIN_X + 470, textY, {
      font: 'F1',
      size: 8,
      color: COLORS.slate700,
      align: 'right',
    });
    builder.drawText(
      `${row.winRate.toFixed(0)}%`,
      MARGIN_X + CONTENT_WIDTH - 8,
      textY,
      {
        font: 'F2',
        size: 8.5,
        color: COLORS.slate900,
        align: 'right',
      }
    );

    builder.y = rowBottom;
  });

  builder.y -= 14;
}

function drawProHighlightsSection(
  builder: PdfPageBuilder,
  allRows: LeaderboardRow[],
  completedMatches: Match[],
  analyticsByMatchId: ReadonlyMap<string, CourtSightMatchAnalytics> | undefined,
  continuationHeader: () => void
) {
  if (allRows.length === 0) return;

  const winLeader = allRows[0];
  const diffLeader = [...allRows].sort(
    (a, b) => b.diff - a.diff || b.winRate - a.winRate
  )[0];
  const streakLeader = [...allRows].sort(
    (a, b) =>
      (b.bestWinStreak ?? 0) - (a.bestWinStreak ?? 0) ||
      b.wins - a.wins
  )[0];

  const trackedSummaries = completedMatches
    .map((m) => m.courtStatsSummary)
    .filter((s): s is NonNullable<typeof s> => Boolean(s));
  const trackedDocs = completedMatches
    .map((m) => analyticsByMatchId?.get(m.id))
    .filter((d): d is CourtSightMatchAnalytics => Boolean(d));

  const hasCourtTelemetry = trackedSummaries.length > 0 || trackedDocs.length > 0;

  builder.ensureSpace(74, continuationHeader);
  builder.drawText('Pro Player Statistics Highlights', MARGIN_X, builder.y, {
    font: 'F2',
    size: 11,
    color: COLORS.slate900,
  });
  builder.y -= 12;

  const boxHeight = 46;
  const gap = 8;
  const cardW = (CONTENT_WIDTH - gap * 2) / 3;
  const boxBottom = builder.y - boxHeight;

  const drawHighlightCard = (
    idx: number,
    label: string,
    headline: string,
    subline: string,
    accent: RgbColor
  ) => {
    const x = MARGIN_X + idx * (cardW + gap);
    builder.drawRect(x, boxBottom, cardW, boxHeight, {
      fill: COLORS.slate50,
      stroke: COLORS.slate200,
      lineWidth: 0.6,
    });
    builder.drawRect(x, boxBottom, 3.5, boxHeight, { fill: accent });
    builder.drawText(label, x + 10, boxBottom + 33, {
      font: 'F2',
      size: 7.5,
      color: COLORS.slate500,
    });
    builder.drawText(truncateText(headline, 24), x + 10, boxBottom + 20, {
      font: 'F2',
      size: 9.5,
      color: COLORS.slate900,
    });
    builder.drawText(truncateText(subline, 28), x + 10, boxBottom + 8, {
      font: 'F1',
      size: 8,
      color: COLORS.slate700,
    });
  };

  drawHighlightCard(
    0,
    'TOP STANDING',
    winLeader.displayName,
    `${winLeader.winRate.toFixed(0)}% Win (${winLeader.wins}W-${winLeader.losses}L) · ${winLeader.scoreFor} PF`,
    COLORS.emerald600
  );

  const diffAvg =
    diffLeader.avgDiff ??
    (diffLeader.mp > 0 ? Number((diffLeader.diff / diffLeader.mp).toFixed(1)) : 0);
  drawHighlightCard(
    1,
    'SCORING MARGIN LEADER',
    diffLeader.displayName,
    `Net ${diffLeader.diff > 0 ? '+' : ''}${diffLeader.diff} (${diffAvg > 0 ? '+' : ''}${diffAvg.toFixed(1)}/match)`,
    COLORS.slate900
  );

  if (hasCourtTelemetry) {
    const peakSpeed = Math.max(
      0,
      ...trackedDocs.map((d) => d.maxShotSpeedKmh),
      ...trackedSummaries.map((s) => s.maxShotSpeedKmh)
    );
    const inPcts =
      trackedDocs.length > 0
        ? trackedDocs.map((d) => d.inPercentage)
        : trackedSummaries.map((s) => s.inPercentage);
    const avgIn =
      inPcts.length > 0
        ? inPcts.reduce((sum, v) => sum + v, 0) / inPcts.length
        : 0;
    const totalRallies =
      trackedDocs.length > 0
        ? trackedDocs.reduce((sum, d) => sum + d.totalRallies, 0)
        : trackedSummaries.reduce((sum, s) => sum + s.totalRallies, 0);
    const count = Math.max(trackedDocs.length, trackedSummaries.length);

    drawHighlightCard(
      2,
      'COURTSIGHT PRO PEAK',
      `${peakSpeed.toFixed(0)} km/h Max Shot`,
      `${avgIn.toFixed(1)}% In · ${totalRallies} rallies (${count} tracked)`,
      COLORS.amber500
    );
  } else {
    drawHighlightCard(
      2,
      'BEST WIN STREAK',
      streakLeader.displayName,
      `Best ${streakLeader.bestWinStreak ?? 0}W · Current ${
        streakLeader.currentStreak
          ? `${streakLeader.currentStreak.count}${streakLeader.currentStreak.type}`
          : '-'
      }`,
      COLORS.amber500
    );
  }

  builder.y = boxBottom - 16;
}

function drawPdfCourtHeatmap(
  builder: PdfPageBuilder,
  analytics: CourtSightMatchAnalytics,
  teamANames: readonly string[],
  teamBNames: readonly string[],
  boxX: number,
  boxBottomY: number,
  boxW: number,
  boxH: number
) {
  const bounds = analytics.heatmaps?.bounds ?? DEFAULT_HEATMAP_BOUNDS;
  const gridCols = analytics.heatmaps?.gridCols ?? ITF_COURT.defaultGridCols;
  const gridRows = analytics.heatmaps?.gridRows ?? ITF_COURT.defaultGridRows;
  const totalWidth = Math.max(1e-6, bounds.xMax - bounds.xMin);
  const totalHeight = Math.max(1e-6, bounds.yMax - bounds.yMin);

  const farInfo = getSideTeamLabel(
    'far',
    analytics.nearSideTeam,
    teamANames,
    teamBNames
  );
  const nearInfo = getSideTeamLabel(
    'near',
    analytics.nearSideTeam,
    teamANames,
    teamBNames
  );

  // FAR label above court
  builder.drawText(
    truncateText(`FAR (${farInfo.team}): ${farInfo.label}`, 28),
    boxX + boxW / 2,
    boxBottomY + boxH + 4,
    { font: 'F2', size: 6.5, color: COLORS.slate700, align: 'center' }
  );

  // Dark court background
  builder.drawRect(boxX, boxBottomY, boxW, boxH, {
    fill: COLORS.slate900,
    stroke: COLORS.slate700,
    lineWidth: 0.75,
  });

  // Heatmap density cells (player coverage preferred, else bounce/hit density)
  const densityGrid =
    analytics.heatmaps?.playerCoverage?.all ??
    (analytics.courtPoints.length > 0
      ? computeEventDensityGrid(
          analytics.courtPoints,
          bounds,
          gridCols,
          gridRows,
          1.65
        )
      : null);

  if (densityGrid && densityGrid.length === gridCols * gridRows) {
    const cellW = boxW / gridCols;
    const cellH = boxH / gridRows;
    for (let r = 0; r < gridRows; r += 1) {
      const cellBottom = boxBottomY + boxH - (r + 1) * cellH;
      for (let c = 0; c < gridCols; c += 1) {
        const val = densityGrid[r * gridCols + c];
        if (val <= 3) continue;
        const blended = blendRgbaOverBackground(
          intensityToInfernoRgba(val),
          COLORS.slate900
        );
        builder.drawRect(boxX + c * cellW, cellBottom, cellW + 0.15, cellH + 0.15, {
          fill: blended,
        });
      }
    }
  }

  const mapX = (cx: number) => boxX + ((cx - bounds.xMin) / totalWidth) * boxW;
  const mapY = (cy: number) =>
    boxBottomY + boxH - ((cy - bounds.yMin) / totalHeight) * boxH;

  // ITF Tennis Court Lines
  const leftDoubles = mapX(0);
  const rightDoubles = mapX(ITF_COURT.widthDoublesM);
  const leftSingles = mapX(ITF_COURT.alleyWidthM);
  const rightSingles = mapX(ITF_COURT.widthDoublesM - ITF_COURT.alleyWidthM);
  const centerX = mapX(ITF_COURT.centerXM);
  const farBaseline = mapY(0);
  const nearBaseline = mapY(ITF_COURT.lengthM);
  const farService = mapY(ITF_COURT.farServiceYM);
  const nearService = mapY(ITF_COURT.nearServiceYM);
  const netY = mapY(ITF_COURT.netYM);

  // Outer doubles court rectangle (nearBaseline is lower PDF Y than farBaseline)
  builder.drawRect(
    leftDoubles,
    nearBaseline,
    rightDoubles - leftDoubles,
    farBaseline - nearBaseline,
    { stroke: COLORS.white, lineWidth: 0.7 }
  );
  // Singles sidelines
  builder.drawLine(leftSingles, nearBaseline, leftSingles, farBaseline, COLORS.white, 0.55);
  builder.drawLine(rightSingles, nearBaseline, rightSingles, farBaseline, COLORS.white, 0.55);
  // Service lines & center service line
  builder.drawLine(leftSingles, farService, rightSingles, farService, COLORS.white, 0.55);
  builder.drawLine(leftSingles, nearService, rightSingles, nearService, COLORS.white, 0.55);
  builder.drawLine(centerX, nearService, centerX, farService, COLORS.white, 0.55);
  // Net
  builder.drawLine(
    mapX(-0.4),
    netY,
    mapX(ITF_COURT.widthDoublesM + 0.4),
    netY,
    COLORS.slate200,
    0.9
  );

  // Bounce markers (IN green, OUT red, FAULT amber)
  let renderedBounceCount = 0;
  for (const pt of analytics.courtPoints) {
    if (pt.type !== 'BOUNCE') continue;
    if (
      pt.x < bounds.xMin ||
      pt.x > bounds.xMax ||
      pt.y < bounds.yMin ||
      pt.y > bounds.yMax
    ) {
      continue;
    }
    const px = mapX(pt.x);
    const py = mapY(pt.y);
    const color =
      pt.call === 'IN'
        ? COLORS.emerald500
        : pt.call === 'FAULT'
        ? COLORS.amber500
        : COLORS.rose500;
    builder.drawCircle(px, py, 1.45, { fill: color, stroke: COLORS.slate900, lineWidth: 0.25 });
    renderedBounceCount += 1;
  }

  if (!densityGrid && renderedBounceCount === 0 && analytics.heatmapImageDataUrl) {
    builder.drawText('PNG Heatmap Imported', boxX + boxW / 2, boxBottomY + boxH / 2 + 4, {
      font: 'F2',
      size: 6.5,
      color: COLORS.slate200,
      align: 'center',
    });
    builder.drawText('(View image in MatchUp)', boxX + boxW / 2, boxBottomY + boxH / 2 - 5, {
      font: 'F1',
      size: 6,
      color: COLORS.slate300,
      align: 'center',
    });
  }

  // NEAR label below court
  builder.drawText(
    truncateText(`NEAR (${nearInfo.team}): ${nearInfo.label}`, 28),
    boxX + boxW / 2,
    boxBottomY - 9,
    { font: 'F2', size: 6.5, color: COLORS.emerald700, align: 'center' }
  );
}

function drawCourtAnalyticsAndHeatmapsSection(
  builder: PdfPageBuilder,
  meet: Meet,
  completedMatches: Match[],
  analyticsByMatchId: ReadonlyMap<string, CourtSightMatchAnalytics> | undefined,
  resolveNames: (ids: string[], names: string[]) => string[],
  continuationHeader: () => void
) {
  if (!analyticsByMatchId || analyticsByMatchId.size === 0) return;

  const trackedMatches = completedMatches
    .map((match, idx) => ({
      match,
      matchIndex: idx,
      analytics: analyticsByMatchId.get(match.id),
    }))
    .filter(
      (
        item
      ): item is {
        match: Match;
        matchIndex: number;
        analytics: CourtSightMatchAnalytics;
      } => Boolean(item.analytics)
    );

  if (trackedMatches.length === 0) return;

  builder.ensureSpace(260, continuationHeader);
  builder.drawText(
    `Pro Court Analytics & Heatmaps (${trackedMatches.length})`,
    MARGIN_X,
    builder.y,
    { font: 'F2', size: 11, color: COLORS.slate900 }
  );
  builder.y -= 14;

  trackedMatches.forEach(({ match, matchIndex, analytics }, cardIdx) => {
    const cardHeight = 236;
    if (builder.y - cardHeight < BOTTOM_MARGIN) {
      builder.newPage(continuationHeader);
      builder.drawText(
        `Pro Court Analytics & Heatmaps (${trackedMatches.length}) (cont.)`,
        MARGIN_X,
        builder.y,
        { font: 'F2', size: 11, color: COLORS.slate900 }
      );
      builder.y -= 14;
    }

    const cardBottom = builder.y - cardHeight;
    builder.drawRect(MARGIN_X, cardBottom, CONTENT_WIDTH, cardHeight, {
      fill: COLORS.white,
      stroke: COLORS.slate200,
      lineWidth: 0.75,
    });

    const teamANames = resolveNames(
      match.teamA.playerIds,
      match.teamA.playerNames
    );
    const teamBNames = resolveNames(
      match.teamB.playerIds,
      match.teamB.playerNames
    );
    const teamAText = teamANames.join(' & ');
    const teamBText = teamBNames.join(' & ');
    const scoreSummary = match.score ? formatScoreSummary(match.score) : '-';
    const courtLabel = getCourtDisplayLabel(
      meet.sport,
      match.court,
      meet.courtBookings
    );

    // Card header bar
    const headerBarH = 26;
    const headerBottom = cardBottom + cardHeight - headerBarH;
    builder.drawRect(MARGIN_X, headerBottom, CONTENT_WIDTH, headerBarH, {
      fill: COLORS.slate100,
      stroke: COLORS.slate200,
      lineWidth: 0.5,
    });
    builder.drawText(
      truncateText(
        `M${matchIndex + 1} · R${match.round} · ${courtLabel} · ${teamAText} vs ${teamBText}`,
        66
      ),
      MARGIN_X + 10,
      headerBottom + 9,
      { font: 'F2', size: 8.5, color: COLORS.slate900 }
    );
    builder.drawText(scoreSummary, PAGE_WIDTH - MARGIN_X - 10, headerBottom + 9, {
      font: 'F2',
      size: 9,
      color: COLORS.emerald700,
      align: 'right',
    });

    // Left Column: 2D Court Heatmap
    const courtW = 112;
    const courtH = 178;
    const courtX = MARGIN_X + 14;
    const courtBottom = cardBottom + 16;
    drawPdfCourtHeatmap(
      builder,
      analytics,
      teamANames,
      teamBNames,
      courtX,
      courtBottom,
      courtW,
      courtH
    );

    // Right Column: Telemetry KPIs + Team Comparison + Tactical Breakdown
    const rightX = courtX + courtW + 18;
    const rightW = MARGIN_X + CONTENT_WIDTH - 10 - rightX;

    // 4 KPI pills
    const kpiGap = 6;
    const kpiW = (rightW - kpiGap * 3) / 4;
    const kpiH = 34;
    const kpiBottom = headerBottom - 8 - kpiH;

    const kpis: Array<{ label: string; value: string; sub: string }> = [
      {
        label: 'RALLIES',
        value: String(analytics.totalRallies),
        sub: `avg ${analytics.avgRallyShots.toFixed(1)} shots`,
      },
      {
        label: 'IN-BOUNDS',
        value: `${analytics.inPercentage.toFixed(1)}%`,
        sub: `${analytics.bouncesIn}/${analytics.totalBounces}`,
      },
      {
        label: 'SERVE IN',
        value: `${analytics.serveInPercentage.toFixed(1)}%`,
        sub: `max ${analytics.maxServeSpeedKmh.toFixed(0)} km/h`,
      },
      {
        label: 'PEAK SHOT',
        value: `${analytics.maxShotSpeedKmh.toFixed(0)} km/h`,
        sub: `avg ${analytics.avgShotSpeedKmh.toFixed(0)} km/h`,
      },
    ];

    kpis.forEach((kpi, kIdx) => {
      const kx = rightX + kIdx * (kpiW + kpiGap);
      builder.drawRect(kx, kpiBottom, kpiW, kpiH, {
        fill: COLORS.slate50,
        stroke: COLORS.slate200,
        lineWidth: 0.5,
      });
      builder.drawText(kpi.label, kx + 6, kpiBottom + 24, {
        font: 'F2',
        size: 6.5,
        color: COLORS.slate500,
      });
      builder.drawText(kpi.value, kx + 6, kpiBottom + 13, {
        font: 'F2',
        size: 8.5,
        color: COLORS.slate900,
      });
      builder.drawText(kpi.sub, kx + 6, kpiBottom + 4, {
        font: 'F1',
        size: 6.5,
        color: COLORS.slate500,
      });
    });

    // Team A vs Team B Comparison Table
    const teamASideKey = analytics.nearSideTeam === 'A' ? 'near' : 'far';
    const teamBSideKey = analytics.nearSideTeam === 'A' ? 'far' : 'near';
    const sideA = analytics.sides[teamASideKey];
    const sideB = analytics.sides[teamBSideKey];

    const compHeaderBottom = kpiBottom - 10 - 16;
    builder.drawRect(rightX, compHeaderBottom, rightW, 16, {
      fill: COLORS.slate100,
      stroke: COLORS.slate200,
      lineWidth: 0.5,
    });
    builder.drawText('METRIC', rightX + 6, compHeaderBottom + 5, {
      font: 'F2',
      size: 7,
      color: COLORS.slate700,
    });
    builder.drawText(
      truncateText(`A: ${teamAText}`, 18),
      rightX + rightW - 92,
      compHeaderBottom + 5,
      { font: 'F2', size: 7, color: COLORS.emerald700, align: 'right' }
    );
    builder.drawText(
      truncateText(`B: ${teamBText}`, 18),
      rightX + rightW - 6,
      compHeaderBottom + 5,
      { font: 'F2', size: 7, color: COLORS.slate900, align: 'right' }
    );

    const compRows = [
      {
        label: 'Distance Run',
        aVal: `${sideA.distanceRunM.toFixed(1)} m`,
        bVal: `${sideB.distanceRunM.toFixed(1)} m`,
      },
      {
        label: 'Peak Sprint',
        aVal: `${sideA.maxSprintKmh.toFixed(1)} km/h`,
        bVal: `${sideB.maxSprintKmh.toFixed(1)} km/h`,
      },
      {
        label: 'Net Approach',
        aVal: `${sideA.netApproachPct.toFixed(1)}%`,
        bVal: `${sideB.netApproachPct.toFixed(1)}%`,
      },
      {
        label: 'Avg Baseline Depth',
        aVal: `${sideA.avgDepthFromBaselineM.toFixed(2)} m`,
        bVal: `${sideB.avgDepthFromBaselineM.toFixed(2)} m`,
      },
      {
        label: 'Total Shots',
        aVal: String(sideA.totalShots),
        bVal: String(sideB.totalShots),
      },
      {
        label: 'Avg / Max Speed',
        aVal: `${sideA.avgShotSpeedKmh.toFixed(0)}/${sideA.maxShotSpeedKmh.toFixed(0)} km/h`,
        bVal: `${sideB.avgShotSpeedKmh.toFixed(0)}/${sideB.maxShotSpeedKmh.toFixed(0)} km/h`,
      },
    ];

    let curY = compHeaderBottom;
    compRows.forEach((row, rIdx) => {
      const rH = 16;
      const rBottom = curY - rH;
      builder.drawRect(rightX, rBottom, rightW, rH, {
        fill: rIdx % 2 === 1 ? COLORS.slate50 : COLORS.white,
        stroke: COLORS.slate200,
        lineWidth: 0.4,
      });
      builder.drawText(row.label, rightX + 6, rBottom + 5, {
        font: 'F1',
        size: 7.5,
        color: COLORS.slate700,
      });
      builder.drawText(row.aVal, rightX + rightW - 92, rBottom + 5, {
        font: 'F2',
        size: 7.5,
        color: COLORS.slate900,
        align: 'right',
      });
      builder.drawText(row.bVal, rightX + rightW - 6, rBottom + 5, {
        font: 'F2',
        size: 7.5,
        color: COLORS.slate900,
        align: 'right',
      });
      curY = rBottom;
    });

    // Tactical / Stroke Summary line at bottom right
    const topStrokes = Object.entries(analytics.strokeBreakdown)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([stroke, count]) => `${stroke}: ${count}`)
      .join(' · ');

    const tacticalParts: string[] = [];
    if (topStrokes) tacticalParts.push(`Strokes: ${topStrokes}`);
    if (analytics.tactical) {
      const bz = analytics.tactical.bounceZones;
      const shortC = bz.near.short + bz.far.short;
      const midC = bz.near.mid + bz.far.mid;
      const deepC = bz.near.deep + bz.far.deep;
      if (shortC + midC + deepC > 0) {
        tacticalParts.push(`Depth S/M/D: ${shortC}/${midC}/${deepC}`);
      }
    }
    if (analytics.quality) {
      tacticalParts.push(
        `Trust: ${analytics.quality.trustScore.toFixed(0)} (${analytics.quality.trustGrade})`
      );
    }

    if (tacticalParts.length > 0) {
      builder.drawText(
        truncateText(tacticalParts.join('  |  '), 72),
        rightX,
        cardBottom + 14,
        { font: 'F1', size: 7, color: COLORS.slate500 }
      );
    }

    // Legend note under tactical line
    builder.drawText(
      'Heatmap: Player coverage density  ·  Dots: Green=IN, Red=OUT, Amber=FAULT',
      rightX,
      cardBottom + 5,
      { font: 'F1', size: 6.5, color: COLORS.slate500 }
    );

    builder.y = cardBottom - (cardIdx === trackedMatches.length - 1 ? 14 : 10);
  });
}

export function buildMeetScorePdfBytes({
  meet,
  matches,
  mahjongEvents,
  guestLinks,
  guestNames,
  userNames,
  analyticsByMatchId,
  exportedAt = new Date(),
}: BuildMeetPdfParams): Uint8Array {
  const sportMeta = SPORT_META[meet.sport];
  const preset = getScoringPreset(meet.scoringPresetId);
  const { joined } = splitRoster(meet);
  const completedMatches = sortCompletedMatchesForReport(matches);
  const meetDateById = new Map([[meet.id, meet.date]]);
  const meetStartsAtMsById = new Map([[meet.id, getMeetStartsAtMs(meet)]]);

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
  const mjPrecomputed =
    meet.sport === 'mahjong'
      ? (() => {
          const cfg = resolveMeetMahjongConfig(
            meet.scoringPresetId,
            meet.mahjongConfig
          );
          const tables = resolveMahjongTables(meet, mahjongEvents ?? []);
          const { meetSummary, perTableSummaries } =
            computeMahjongMultiTableMeetSummary(
              tables,
              mahjongEvents ?? [],
              cfg
            );
          return {
            cfg,
            tables,
            meetSummary: meetSummary ?? meet.mahjongSummary ?? null,
            perTableSummaries,
          };
        })()
      : null;

  builder.drawText(
    meet.sport === 'mahjong'
      ? `Hands Played: ${mjPrecomputed?.meetSummary?.totalHands ?? 0}${
          mjPrecomputed && mjPrecomputed.tables.length > 1
            ? ` (${mjPrecomputed.tables.length} tables)`
            : ''
        }`
      : `Completed Matches: ${completedMatches.length}`,
    colRightX,
    cardBottom + 14,
    { font: 'F2', size: 9, color: COLORS.emerald700 }
  );
  builder.y = cardBottom - 20;

  if (meet.sport === 'mahjong' && mjPrecomputed) {
    const { cfg: mjConfig, tables, meetSummary: summary, perTableSummaries } =
      mjPrecomputed;
    const isMultiTable = tables.length > 1;
    const unit = getScoreUnitLabel(mjConfig.variant);
    const allRawEvents = mahjongEvents ?? [];

    const drawMahjongStandingsTable = (
      title: string,
      players: NonNullable<typeof summary>['players']
    ) => {
      builder.ensureSpace(56, drawContinuationHeader);
      builder.drawText(title, MARGIN_X, builder.y, {
        font: 'F2',
        size: 11,
        color: COLORS.slate900,
      });
      builder.y -= 14;

      const ranked = [...players].sort(
        (a, b) => b.netPoints - a.netPoints || b.handsWon - a.handsWon
      );
      const headerHeight = 20;
      const headerBottom = builder.y - headerHeight;
      builder.drawRect(MARGIN_X, headerBottom, CONTENT_WIDTH, headerHeight, {
        fill: COLORS.slate100,
        stroke: COLORS.slate200,
      });
      builder.drawText('#', MARGIN_X + 8, headerBottom + 6.5, {
        font: 'F2',
        size: 8,
        color: COLORS.slate700,
      });
      builder.drawText('Player', MARGIN_X + 26, headerBottom + 6.5, {
        font: 'F2',
        size: 8,
        color: COLORS.slate700,
      });
      builder.drawText('Wins', MARGIN_X + 250, headerBottom + 6.5, {
        font: 'F2',
        size: 8,
        color: COLORS.slate700,
        align: 'right',
      });
      builder.drawText('Zimo', MARGIN_X + 300, headerBottom + 6.5, {
        font: 'F2',
        size: 8,
        color: COLORS.slate700,
        align: 'right',
      });
      builder.drawText('Deal-in', MARGIN_X + 360, headerBottom + 6.5, {
        font: 'F2',
        size: 8,
        color: COLORS.slate700,
        align: 'right',
      });
      builder.drawText(`Best ${unit}`, MARGIN_X + 430, headerBottom + 6.5, {
        font: 'F2',
        size: 8,
        color: COLORS.slate700,
        align: 'right',
      });
      builder.drawText('Net Pts', PAGE_WIDTH - MARGIN_X - 8, headerBottom + 6.5, {
        font: 'F2',
        size: 8,
        color: COLORS.slate700,
        align: 'right',
      });
      builder.y = headerBottom;

      ranked.forEach((p, idx) => {
        const bestHandName =
          p.highestHandScore > 0
            ? resolveMahjongWinHandName({
                primaryHandName: p.highestHandName,
                breakdown: p.highestHandBreakdown,
                effectiveScore: p.highestHandScore,
              })
            : null;
        const bestBreakdownSummary =
          p.highestHandScore > 0
            ? formatMahjongBreakdownSummary(p.highestHandBreakdown)
            : '';
        const bestDetailText =
          p.highestHandScore > 0 && bestHandName
            ? bestBreakdownSummary
              ? `Best ${p.highestHandScore} ${unit}: ${bestHandName} (${bestBreakdownSummary})`
              : `Best ${p.highestHandScore} ${unit}: ${bestHandName}`
            : '';
        const bestDetailLines = bestDetailText
          ? wrapText(bestDetailText, 82)
          : [];
        const rowHeight =
          bestDetailLines.length > 0 ? 22 + bestDetailLines.length * 10 : 20;

        builder.ensureSpace(rowHeight + 4, drawContinuationHeader);
        const rowBottom = builder.y - rowHeight;
        builder.drawRect(MARGIN_X, rowBottom, CONTENT_WIDTH, rowHeight, {
          fill: idx % 2 === 1 ? COLORS.slate50 : COLORS.white,
          stroke: COLORS.slate200,
          lineWidth: 0.5,
        });
        const textY =
          bestDetailLines.length > 0 ? rowBottom + rowHeight - 13 : rowBottom + 6.5;
        const netStr = p.netPoints > 0 ? `+${p.netPoints}` : String(p.netPoints);
        builder.drawText(String(idx + 1), MARGIN_X + 8, textY, {
          font: 'F2',
          size: 8.5,
          color: COLORS.slate700,
        });
        const playerLabel =
          p.isSeated === false ? `${p.displayName} (Subbed out)` : p.displayName;
        builder.drawText(truncateText(playerLabel, 26), MARGIN_X + 26, textY, {
          font: idx === 0 ? 'F2' : 'F1',
          size: 8.5,
          color: COLORS.slate900,
        });
        builder.drawText(String(p.handsWon), MARGIN_X + 250, textY, {
          font: 'F1',
          size: 8.5,
          color: COLORS.slate700,
          align: 'right',
        });
        builder.drawText(String(p.selfDraws), MARGIN_X + 300, textY, {
          font: 'F1',
          size: 8.5,
          color: COLORS.slate700,
          align: 'right',
        });
        builder.drawText(String(p.dealIns), MARGIN_X + 360, textY, {
          font: 'F1',
          size: 8.5,
          color: COLORS.slate700,
          align: 'right',
        });
        builder.drawText(
          p.highestHandScore > 0 ? `${p.highestHandScore}` : '-',
          MARGIN_X + 430,
          textY,
          { font: 'F1', size: 8.5, color: COLORS.slate700, align: 'right' }
        );
        builder.drawText(netStr, PAGE_WIDTH - MARGIN_X - 8, textY, {
          font: 'F2',
          size: 9,
          color:
            p.netPoints > 0
              ? COLORS.emerald700
              : p.netPoints < 0
              ? COLORS.rose600
              : COLORS.slate700,
          align: 'right',
        });
        bestDetailLines.forEach((line, lineIdx) => {
          builder.drawText(line, MARGIN_X + 26, textY - 11 - lineIdx * 10, {
            font: 'F1',
            size: 7.5,
            color: COLORS.slate500,
          });
        });
        builder.y = rowBottom;
      });
      builder.y -= 14;
    };

    const seatTimelinesByTableId = new Map(
      tables
        .filter((t) => t.seats && t.seats.length === 4)
        .map((t) => [
          t.tableId,
          resolveMahjongEventSeatTimeline(
            t.seats!,
            filterMahjongEventsForTable(allRawEvents, t.tableId, tables)
          ),
        ])
    );

    const drawHighestHandBox = (
      scopeEvents: readonly MahjongEvent[],
      labelPrefix?: string
    ) => {
      let best: MahjongEvent | null = null;
      for (const ev of scopeEvents) {
        if (ev.voided || ev.type !== 'win' || ev.winnerSeat === undefined) continue;
        const sc = ev.effectiveScore ?? 0;
        const bestSc = best?.effectiveScore ?? -1;
        if (
          sc > bestSc ||
          (sc === bestSc &&
            (ev.deltas[ev.winnerSeat] ?? 0) >
              (best?.deltas[best.winnerSeat ?? 0] ?? 0))
        ) {
          best = ev;
        }
      }
      if (!best || best.winnerSeat === undefined) return;

      const tid = getMahjongEventTableId(best, tables);
      const evSeats = seatTimelinesByTableId.get(tid)?.seatsAtEventId.get(best.id);
      const winnerName =
        evSeats?.[best.winnerSeat]?.displayName ??
        summary?.players.find((p) => p.seatIndex === best.winnerSeat)
          ?.displayName ??
        'Player';
      const handName = resolveMahjongWinHandName(best);
      const breakdownSummary = formatMahjongBreakdownSummary(best);
      const breakdownLines = breakdownSummary
        ? wrapText(`Bonuses: ${breakdownSummary}`, 84)
        : [];
      const boxHeight = 36 + breakdownLines.length * 11;

      builder.ensureSpace(boxHeight + 12, drawContinuationHeader);
      const boxBottom = builder.y - boxHeight;
      builder.drawRect(MARGIN_X, boxBottom, CONTENT_WIDTH, boxHeight, {
        fill: COLORS.amber50,
        stroke: COLORS.amber100,
        lineWidth: 0.75,
      });
      builder.drawRect(MARGIN_X, boxBottom, 3.5, boxHeight, {
        fill: COLORS.amber500,
      });
      builder.drawText(
        labelPrefix ? `HIGHEST HAND · ${labelPrefix.toUpperCase()}` : 'HIGHEST HAND',
        MARGIN_X + 12,
        boxBottom + boxHeight - 12,
        { font: 'F2', size: 7.5, color: COLORS.amber700 }
      );
      builder.drawText(
        `${best.effectiveScore ?? 0} ${unit} (+${best.deltas[best.winnerSeat]})`,
        PAGE_WIDTH - MARGIN_X - 10,
        boxBottom + boxHeight - 12,
        { font: 'F2', size: 8.5, color: COLORS.amber700, align: 'right' }
      );
      builder.drawText(
        truncateText(`${winnerName} · ${handName}`, 76),
        MARGIN_X + 12,
        boxBottom + boxHeight - 25,
        { font: 'F2', size: 9.5, color: COLORS.slate900 }
      );
      breakdownLines.forEach((line, lineIdx) => {
        builder.drawText(
          line,
          MARGIN_X + 12,
          boxBottom + boxHeight - 37 - lineIdx * 11,
          { font: 'F1', size: 8, color: COLORS.slate700 }
        );
      });
      builder.y = boxBottom - 14;
    };

    const drawMahjongLedgerSection = (
      title: string,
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
      builder.ensureSpace(40, drawContinuationHeader);
      builder.drawText(title, MARGIN_X, builder.y, {
        font: 'F2',
        size: 11,
        color: COLORS.slate900,
      });
      builder.y -= 14;

      tableActiveEvents.forEach((ev) => {
        const evSeats = timeline.seatsAtEventId.get(ev.id) ?? fallbackSeats;
        const w = WIND_BY_ID[ev.tableWind];
        let desc = `R${ev.roundNumber} (${w.label}): Draw round`;
        let breakdownLines: string[] = [];
        if (isMahjongSeatReplaceEvent(ev)) {
          desc = `R${ev.roundNumber} (${w.label}): ${ev.outgoingPlayer.displayName} replaced by ${ev.incomingPlayer.displayName} (Seat ${ev.replacedSeat + 1})`;
        } else if (ev.type === 'win' && ev.winnerSeat !== undefined) {
          const winner = evSeats[ev.winnerSeat]?.displayName ?? 'Player';
          const handName = resolveMahjongWinHandName(ev);
          const breakdownSummary = formatMahjongBreakdownSummary(ev);
          const how =
            ev.winMethod === 'self_draw'
              ? 'Self-Draw'
              : ev.winMethod === 'bao'
              ? `Pay-All by ${evSeats[ev.baoSeat ?? 0]?.displayName ?? 'opponent'}`
              : `off ${evSeats[ev.shooterSeat ?? 0]?.displayName ?? 'discard'}`;
          desc = `R${ev.roundNumber} (${w.label}): ${winner} - ${handName} (${
            ev.effectiveScore ?? 0
          } ${unit}, ${how}, +${ev.deltas[ev.winnerSeat]})`;
          if (breakdownSummary) {
            breakdownLines = wrapText(`Bonuses: ${breakdownSummary}`, 84);
          }
        } else if (
          ev.type === 'instant' &&
          ev.receiverSeat !== undefined &&
          ev.instantKind
        ) {
          const receiver = evSeats[ev.receiverSeat]?.displayName ?? 'Player';
          const meta = INSTANT_KIND_META[ev.instantKind];
          desc = `R${ev.roundNumber} (${w.label}): ${receiver} - ${meta.label} (+${
            ev.deltas[ev.receiverSeat]
          })`;
        }

        const descLines = wrapText(desc, 88);
        const entryHeight =
          descLines.length * 12 + breakdownLines.length * 10.5 + 4;
        builder.ensureSpace(entryHeight + 4, drawContinuationHeader);

        descLines.forEach((line, idx) => {
          builder.drawText(line, MARGIN_X + 6, builder.y - 10 - idx * 12, {
            font: ev.type === 'win' && idx === 0 ? 'F2' : 'F1',
            size: 8.5,
            color: COLORS.slate800,
          });
        });
        breakdownLines.forEach((line, idx) => {
          builder.drawText(
            line,
            MARGIN_X + 16,
            builder.y - 10 - descLines.length * 12 - idx * 10.5,
            {
              font: 'F1',
              size: 7.5,
              color: COLORS.slate500,
            }
          );
        });
        builder.y -= entryHeight;
      });
      builder.y -= 8;
    };

    if (!summary || summary.players.length === 0) {
      builder.drawText(
        `Mahjong Standings (${getMahjongVariantLabel(mjConfig.variant)})`,
        MARGIN_X,
        builder.y,
        { font: 'F2', size: 11, color: COLORS.slate900 }
      );
      builder.y -= 14;
      builder.drawText(
        'No Mahjong hands recorded for this meet yet.',
        MARGIN_X,
        builder.y,
        { font: 'F1', size: 9, color: COLORS.slate500 }
      );
      builder.y -= 16;
    } else {
      drawMahjongStandingsTable(
        isMultiTable
          ? `Mahjong Standings - All Tables (${getMahjongVariantLabel(mjConfig.variant)})`
          : `Mahjong Standings (${getMahjongVariantLabel(mjConfig.variant)})`,
        summary.players
      );
      drawHighestHandBox(allRawEvents);
    }

    if (!isMultiTable) {
      const onlyTable = tables[0];
      const activeEvents = allRawEvents.filter((e) => !e.voided);
      if (activeEvents.length > 0 && onlyTable?.seats && onlyTable.seats.length === 4) {
        drawMahjongLedgerSection(
          `Round Ledger (${activeEvents.length} entries)`,
          onlyTable.seats,
          allRawEvents
        );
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

        if (tSummary && tSummary.players.length > 0) {
          drawMahjongStandingsTable(
            `${table.label} - Standings (${tSummary.totalHands} hands)`,
            tSummary.players
          );
        }
        if (tActiveEvents.length > 0 && table.seats && table.seats.length === 4) {
          drawMahjongLedgerSection(
            `${table.label} - Round Ledger (${tActiveEvents.length} entries)`,
            table.seats,
            tEvents
          );
        }
      }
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

  // Final Standings Section(s)
  const formatsPresent: MatchFormat[] = [];
  if (completedMatches.some((m) => getMatchFormat(m) === 'singles')) {
    formatsPresent.push('singles');
  }
  if (completedMatches.some((m) => getMatchFormat(m) === 'doubles')) {
    formatsPresent.push('doubles');
  }

  const allFormatRows: LeaderboardRow[] = [];

  for (const fmt of formatsPresent) {
    const rows = computeLeaderboard(completedMatches, meet.sport, {
      formatFilter: fmt,
      includeWalkInGuests: true,
      guestLinks,
      guestNames,
      userNames,
      meetDateById,
      meetStartsAtMsById,
    });
    allFormatRows.push(...rows);
    const label =
      fmt === 'singles'
        ? 'Final Standings - Singles (1v1)'
        : 'Final Standings - Doubles (2v2)';
    drawStandingsSection(builder, label, rows, drawContinuationHeader);
  }

  // Overall Pro Player Statistics Highlights
  const overallRows =
    formatsPresent.length > 1
      ? computeLeaderboard(completedMatches, meet.sport, {
          formatFilter: 'all',
          includeWalkInGuests: true,
          guestLinks,
          guestNames,
          userNames,
          meetDateById,
          meetStartsAtMsById,
        })
      : allFormatRows;
  drawProHighlightsSection(
    builder,
    overallRows,
    completedMatches,
    analyticsByMatchId,
    drawContinuationHeader
  );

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
      const summaryStatsLine = match.courtStatsSummary
        ? `Pro Stats: Peak ${match.courtStatsSummary.maxShotSpeedKmh.toFixed(0)} km/h  ·  ${match.courtStatsSummary.inPercentage.toFixed(1)}% In  ·  ${match.courtStatsSummary.totalRallies} rallies`
        : null;
      const rowHeight = Math.max(
        36,
        20 + matchupLines.length * 12 + (summaryStatsLine ? 12 : 0)
      );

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

      if (summaryStatsLine) {
        builder.drawText(
          summaryStatsLine,
          MARGIN_X + 10,
          rowBottom + 7,
          {
            font: 'F1',
            size: 7.5,
            color: COLORS.amber700,
          }
        );
      }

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

  // Pro Court Analytics & Vector Heatmaps Section (when CourtSight analytics are available)
  drawCourtAnalyticsAndHeatmapsSection(
    builder,
    meet,
    completedMatches,
    analyticsByMatchId,
    resolveNames,
    drawContinuationHeader
  );

  const exportedStamp = `${exportedAt.getFullYear()}-${String(
    exportedAt.getMonth() + 1
  ).padStart(2, '0')}-${String(exportedAt.getDate()).padStart(2, '0')} ${String(
    exportedAt.getHours()
  ).padStart(2, '0')}:${String(exportedAt.getMinutes()).padStart(2, '0')}`;

  return builder.finalize(
    `MatchUp by Tennis Weekend  \u00b7  Exported ${exportedStamp}`
  );
}

export async function loadMeetCourtSightAnalyticsMap(
  matches: readonly Match[]
): Promise<Map<string, CourtSightMatchAnalytics>> {
  const map = new Map<string, CourtSightMatchAnalytics>();
  const trackedMatches = matches.filter(
    (m) => m.status === 'completed' && Boolean(m.courtStatsSummary)
  );
  if (trackedMatches.length === 0) return map;

  const settled = await Promise.allSettled(
    trackedMatches.map(async (m) => ({
      matchId: m.id,
      doc: await getMatchCourtSightAnalytics(m.id),
    }))
  );

  for (const res of settled) {
    if (res.status === 'fulfilled' && res.value.doc) {
      map.set(res.value.matchId, res.value.doc);
    }
  }
  return map;
}

export async function exportMeetScorePdfWithAnalytics(
  params: Omit<BuildMeetPdfParams, 'analyticsByMatchId'>
): Promise<string> {
  if (params.meet.sport === 'mahjong') {
    const mahjongEvents =
      params.mahjongEvents ?? (await getMahjongEvents(params.meet.id).catch(() => []));
    return downloadMeetScorePdf({
      ...params,
      mahjongEvents,
    });
  }
  const analyticsByMatchId = await loadMeetCourtSightAnalyticsMap(
    params.matches
  );
  return downloadMeetScorePdf({
    ...params,
    analyticsByMatchId,
  });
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
