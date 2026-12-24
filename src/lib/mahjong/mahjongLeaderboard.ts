import {
  normalizePlayerName,
  resolveLeaderboardIdentity,
} from '../guestIdentity';
import type {
  GuestLinkTarget,
  MahjongBreakdownItem,
  MahjongLeaderboardRow,
  MahjongLeaderboardSortKey,
  MahjongPlayerSessionRecord,
  MahjongVariant,
  Meet,
} from '../../types';

export interface MahjongLeaderboardResult {
  rows: MahjongLeaderboardRow[];
  totalSessions: number;
  totalHands: number;
  isZeroSumValid: boolean;
}

export function getMahjongMeetSeasonYear(meet: Pick<Meet, 'date' | 'createdAt'>): number {
  if (meet.date && /^\d{4}-\d{2}-\d{2}$/.test(meet.date)) {
    return Number(meet.date.slice(0, 4));
  }
  return new Date(meet.createdAt).getFullYear();
}

export function getAvailableMahjongSeasonYears(
  meets: readonly Meet[],
  includeLive = false
): number[] {
  const years = new Set<number>();
  for (const m of meets) {
    if (m.sport !== 'mahjong' || !m.mahjongSummary) continue;
    if (m.mahjongSummary.totalHands === 0 && m.mahjongSummary.totalInstants === 0) {
      continue;
    }
    if (!includeLive && m.status !== 'completed') continue;
    const yr = getMahjongMeetSeasonYear(m);
    if (Number.isInteger(yr) && yr >= 2000 && yr <= 2100) {
      years.add(yr);
    }
  }
  return Array.from(years).sort((a, b) => b - a);
}

export function sortMahjongLeaderboardRows(
  rows: readonly MahjongLeaderboardRow[],
  sortBy: MahjongLeaderboardSortKey = 'netPoints'
): MahjongLeaderboardRow[] {
  const sorted = [...rows];
  sorted.sort((a, b) => {
    if (sortBy === 'handsWon') {
      if (b.handsWon !== a.handsWon) return b.handsWon - a.handsWon;
      if (b.netPoints !== a.netPoints) return b.netPoints - a.netPoints;
    } else if (sortBy === 'selfDraws') {
      if (b.selfDraws !== a.selfDraws) return b.selfDraws - a.selfDraws;
      if (b.handsWon !== a.handsWon) return b.handsWon - a.handsWon;
      if (b.netPoints !== a.netPoints) return b.netPoints - a.netPoints;
    } else if (sortBy === 'bestHand') {
      if (b.bestHandScore !== a.bestHandScore) {
        return b.bestHandScore - a.bestHandScore;
      }
      if (b.netPoints !== a.netPoints) return b.netPoints - a.netPoints;
    } else if (sortBy === 'gamesPlayed') {
      if (b.gamesPlayed !== a.gamesPlayed) return b.gamesPlayed - a.gamesPlayed;
      if (b.netPoints !== a.netPoints) return b.netPoints - a.netPoints;
    } else {
      // Default: netPoints
      if (b.netPoints !== a.netPoints) return b.netPoints - a.netPoints;
      if (b.handsWon !== a.handsWon) return b.handsWon - a.handsWon;
      if (b.firstPlaces !== a.firstPlaces) return b.firstPlaces - a.firstPlaces;
    }
    return a.displayName.localeCompare(b.displayName);
  });
  return sorted;
}

interface MutableMahjongAgg {
  playerId: string;
  displayName: string;
  isWalkInGuest: boolean;
  gamesPlayed: number;
  totalHandsPlayed: number;
  netPoints: number;
  handsWon: number;
  selfDraws: number;
  discardWins: number;
  baoWins: number;
  dealIns: number;
  kongs: number;
  instantPoints: number;
  firstPlaces: number;
  bestHandScore: number;
  bestHandName: string | null;
  bestHandBreakdown: MahjongBreakdownItem[] | null;
  sgGames: number;
  hkGames: number;
  mcrGames: number;
  sessions: MahjongPlayerSessionRecord[];
}

export function computeMahjongLeaderboard(
  meets: readonly Meet[],
  options?: {
    variantFilter?: MahjongVariant | 'all';
    seasonYear?: number;
    includeLive?: boolean;
    sortBy?: MahjongLeaderboardSortKey;
    guestLinks?: ReadonlyMap<string, GuestLinkTarget>;
    guestNames?: ReadonlyMap<string, string>;
    userNames?: ReadonlyMap<string, string>;
  }
): MahjongLeaderboardResult {
  const variantFilter = options?.variantFilter ?? 'all';
  const seasonYear = options?.seasonYear;
  const includeLive = options?.includeLive ?? false;
  const sortBy = options?.sortBy ?? 'netPoints';
  const guestLinks = options?.guestLinks;
  const guestNames = options?.guestNames;
  const userNames = options?.userNames;

  const eligibleMeets = meets
    .filter((m) => {
      if (m.sport !== 'mahjong' || !m.mahjongSummary) return false;
      const summary = m.mahjongSummary;
      if (summary.totalHands === 0 && summary.totalInstants === 0) return false;
      if (!includeLive && m.status !== 'completed') return false;
      if (variantFilter !== 'all' && summary.variant !== variantFilter) {
        return false;
      }
      if (
        seasonYear !== undefined &&
        getMahjongMeetSeasonYear(m) !== seasonYear
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.startsAtMs - a.startsAtMs);

  const map = new Map<string, MutableMahjongAgg>();
  let totalHands = 0;

  function getOrCreate(
    canonicalId: string,
    displayName: string,
    isWalkInGuest: boolean,
    preferIncomingName: boolean
  ): MutableMahjongAgg {
    const existing = map.get(canonicalId);
    if (existing) {
      if (displayName) {
        if (preferIncomingName) {
          existing.displayName = displayName;
        } else if (
          normalizePlayerName(displayName) !==
          normalizePlayerName(existing.displayName)
        ) {
          existing.displayName = displayName;
        }
      }
      if (!isWalkInGuest) existing.isWalkInGuest = false;
      return existing;
    }

    const created: MutableMahjongAgg = {
      playerId: canonicalId,
      displayName,
      isWalkInGuest,
      gamesPlayed: 0,
      totalHandsPlayed: 0,
      netPoints: 0,
      handsWon: 0,
      selfDraws: 0,
      discardWins: 0,
      baoWins: 0,
      dealIns: 0,
      kongs: 0,
      instantPoints: 0,
      firstPlaces: 0,
      bestHandScore: 0,
      bestHandName: null,
      bestHandBreakdown: null,
      sgGames: 0,
      hkGames: 0,
      mcrGames: 0,
      sessions: [],
    };
    map.set(canonicalId, created);
    return created;
  }

  for (const meet of eligibleMeets) {
    const summary = meet.mahjongSummary!;
    totalHands += summary.totalHands;

    // Filter out any seated player who joined after the last hand with zero activity
    const activePlayers = summary.players.filter(
      (p) =>
        p.handsPlayed === undefined ||
        p.handsPlayed > 0 ||
        p.netPoints !== 0 ||
        p.handsWon > 0 ||
        p.instantPoints !== 0 ||
        p.kongs > 0
    );

    // Determine meet ranks by netPoints descending (ties share top rank)
    const sortedPlayers = [...activePlayers].sort(
      (a, b) => b.netPoints - a.netPoints || b.handsWon - a.handsWon
    );
    const topNet = sortedPlayers[0]?.netPoints ?? 0;

    for (let rankIdx = 0; rankIdx < sortedPlayers.length; rankIdx++) {
      const p = sortedPlayers[rankIdx];
      const rank =
        rankIdx > 0 && p.netPoints === sortedPlayers[rankIdx - 1].netPoints
          ? rankIdx
          : rankIdx + 1;

      const resolved = resolveLeaderboardIdentity(
        p.playerId,
        p.displayName,
        guestLinks,
        guestNames,
        userNames
      );

      const entry = getOrCreate(
        resolved.canonicalId,
        resolved.displayName,
        resolved.isWalkInGuest,
        resolved.wasLinkedFromGuest ||
          Boolean(guestNames?.has(p.playerId)) ||
          Boolean(userNames?.has(resolved.canonicalId))
      );

      entry.gamesPlayed += 1;
      entry.totalHandsPlayed += p.handsPlayed ?? summary.totalHands;
      entry.netPoints += p.netPoints;
      entry.handsWon += p.handsWon;
      entry.selfDraws += p.selfDraws;
      entry.discardWins += p.discardWins;
      entry.baoWins += p.baoWins;
      entry.dealIns += p.dealIns;
      entry.kongs += p.kongs;
      entry.instantPoints += p.instantPoints;
      if (p.netPoints === topNet && topNet > 0) {
        entry.firstPlaces += 1;
      }
      if (p.highestHandScore > entry.bestHandScore) {
        entry.bestHandScore = p.highestHandScore;
        entry.bestHandName = p.highestHandName ?? null;
        entry.bestHandBreakdown = p.highestHandBreakdown ?? null;
      } else if (
        p.highestHandScore === entry.bestHandScore &&
        ((!entry.bestHandName && p.highestHandName) ||
          (!entry.bestHandBreakdown?.length &&
            (p.highestHandBreakdown?.length ?? 0) > 0))
      ) {
        if (p.highestHandName) entry.bestHandName = p.highestHandName;
        if (p.highestHandBreakdown?.length) {
          entry.bestHandBreakdown = p.highestHandBreakdown;
        }
      }

      if (summary.variant === 'hongkong') entry.hkGames += 1;
      else if (summary.variant === 'mcr') entry.mcrGames += 1;
      else entry.sgGames += 1;

      entry.sessions.push({
        meetId: meet.id,
        meetTitle: meet.title,
        date: meet.date,
        variant: summary.variant,
        netPoints: p.netPoints,
        handsWon: p.handsWon,
        selfDraws: p.selfDraws,
        dealIns: p.dealIns,
        kongs: p.kongs,
        highestHandScore: p.highestHandScore,
        highestHandName: p.highestHandName ?? null,
        highestHandBreakdown: p.highestHandBreakdown ?? null,
        rank,
      });
    }
  }

  const rows: MahjongLeaderboardRow[] = Array.from(map.values()).map((s) => ({
    playerId: s.playerId,
    displayName: s.displayName,
    isWalkInGuest: s.isWalkInGuest,
    gamesPlayed: s.gamesPlayed,
    totalHandsPlayed: s.totalHandsPlayed,
    netPoints: s.netPoints,
    avgNetPerGame:
      s.gamesPlayed > 0
        ? Number((s.netPoints / s.gamesPlayed).toFixed(1))
        : 0,
    handsWon: s.handsWon,
    selfDraws: s.selfDraws,
    discardWins: s.discardWins,
    baoWins: s.baoWins,
    dealIns: s.dealIns,
    kongs: s.kongs,
    instantPoints: s.instantPoints,
    firstPlaces: s.firstPlaces,
    bestHandScore: s.bestHandScore,
    bestHandName: s.bestHandName,
    bestHandBreakdown: s.bestHandBreakdown,
    sgGames: s.sgGames,
    hkGames: s.hkGames,
    mcrGames: s.mcrGames,
    recentSessions: s.sessions,
  }));

  const netSum = rows.reduce((acc, r) => acc + r.netPoints, 0);

  return {
    rows: sortMahjongLeaderboardRows(rows, sortBy),
    totalSessions: eligibleMeets.length,
    totalHands,
    isZeroSumValid: netSum === 0,
  };
}
