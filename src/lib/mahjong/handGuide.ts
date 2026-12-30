import {
  getMahjongCatalog,
  getScoreUnitLabel,
  type MahjongPatternDef,
} from './catalog';
import type { MahjongVariant, VirtualTileCode } from '../../types';

export type MahjongGuideSectionId =
  | 'base'
  | 'suit'
  | 'limit'
  | 'bonus'
  | 'special';

export interface MahjongGuideBadgeTile {
  zh: string;
  label: string;
  tone: 'amber' | 'rose' | 'emerald';
}

export interface MahjongHandGuideEntry {
  id: string;
  variant: MahjongVariant;
  section: MahjongGuideSectionId;
  name: string;
  zh: string;
  value: number;
  selfDrawValue?: number;
  valueLabel: string;
  summary: string;
  explanation: string;
  tip?: string;
  tileGroups?: readonly (readonly VirtualTileCode[])[];
  badgeTiles?: readonly MahjongGuideBadgeTile[];
  exampleNote?: string;
}

export interface MahjongGuideSection {
  id: MahjongGuideSectionId;
  label: string;
  shortLabel: string;
  subtitle: string;
  entries: readonly MahjongHandGuideEntry[];
}

export interface MahjongVariantGuideOverview {
  variant: MahjongVariant;
  label: string;
  shortLabel: 'SG' | 'HK' | 'MCR';
  unit: 'Tai' | 'Fan' | 'Pts';
  defaultMinLabel: string;
  defaultCapLabel: string;
  deadWallLabel: string;
  payoutSummary: string;
  flowerSummary: string;
  quickTips: readonly string[];
  basicHandExample: {
    label: string;
    groups: readonly {
      caption: string;
      tiles: readonly VirtualTileCode[];
    }[];
  };
}

interface PatternGuideContent {
  explanation: string;
  tip?: string;
  tileGroups?: readonly (readonly VirtualTileCode[])[];
  badgeTiles?: readonly MahjongGuideBadgeTile[];
  exampleNote?: string;
}

const LEGACY_SKIPPED_IDS = new Set(['allChowsBonus']);

const SHARED_BASIC_HAND_EXAMPLE: MahjongVariantGuideOverview['basicHandExample'] = {
  label: 'Standard Winning Shape (4 Melds + 1 Pair = 14 Tiles)',
  groups: [
    { caption: 'Chow (2-3-4)', tiles: ['m2', 'm3', 'm4'] },
    { caption: 'Pong (7-7-7)', tiles: ['p7', 'p7', 'p7'] },
    { caption: 'Chow (3-4-5)', tiles: ['s3', 's4', 's5'] },
    { caption: 'Pong (Red)', tiles: ['d1', 'd1', 'd1'] },
    { caption: 'Pair (East)', tiles: ['w1', 'w1'] },
  ],
};

export const MAHJONG_VARIANT_GUIDES: Record<
  MahjongVariant,
  MahjongVariantGuideOverview
> = {
  singapore: {
    variant: 'singapore',
    label: 'Singapore (Tai)',
    shortLabel: 'SG',
    unit: 'Tai',
    defaultMinLabel: '2 Tai (or 0 Chicken)',
    defaultCapLabel: '5 Tai (13 Hot Week)',
    deadWallLabel: '15 tiles',
    payoutSummary:
      'Doubles each Tai (2^Tai). Half-shooter: discarder pays 2×, other two pay 1×. On self-draw, all three pay 2×.',
    flowerSummary:
      'Matched seat Flower/Season (#1–#4) gives +1 Tai each. Full 4-set gives +1 Tai. Tabletop also uses 4 Animal tiles.',
    quickTips: [
      'Stack a Base Hand (like All Pong or Ping Hu) with Flush, winds, dragons, flowers, and circumstances to reach the minimum Tai.',
      'Limit hands (5–12 Tai) replace Base + Suit bonuses; double check cap settings (default 5 Tai, or 13 during Hot Week).',
      'Kongs, matched seat Flower+Season pairs, and Animal pairs trigger instant side payouts in live play.',
    ],
    basicHandExample: SHARED_BASIC_HAND_EXAMPLE,
  },
  hongkong: {
    variant: 'hongkong',
    label: 'Hong Kong (Fan)',
    shortLabel: 'HK',
    unit: 'Fan',
    defaultMinLabel: '3 Fan (or 0 Chicken)',
    defaultCapLabel: '8–10 Fan',
    deadWallLabel: '14 tiles',
    payoutSummary:
      'Half-Spicy (半辣上: 1, 2, 4, 8, 16, 24, 32, 48, 64…) or Full-Spicy (2^Fan). Full-shooter: discarder pays 2×; self-draw all pay 1×.',
    flowerSummary:
      'Matched seat Flower/Season (#1–#4) gives +1 Fan each. Zero flowers gives +1 Fan. Complete 4-flower/season set gives +2 Fan.',
    quickTips: [
      'Self-draw (自摸) automatically adds +1 Fan on non-limit hands in Hong Kong style.',
      'Small Three Dragons (5 Fan) and Small Four Winds (6 Fan) already include their dragon/wind pung values.',
      'All Pong (3 Fan), Half Flush (3 Fan), and Full Flush (7 Fan) are the workhorse hands to hit the 3-Fan minimum.',
    ],
    basicHandExample: SHARED_BASIC_HAND_EXAMPLE,
  },
  mcr: {
    variant: 'mcr',
    label: 'Chinese Official (MCR)',
    shortLabel: 'MCR',
    unit: 'Pts',
    defaultMinLabel: '8 Pts (excl. flowers)',
    defaultCapLabel: 'No Cap (Official)',
    deadWallLabel: '0 tiles',
    payoutSummary:
      'Linear payout: base = Fan + 8. On discard, discarder pays Fan + 8 and the other two pay 8. On self-draw, all three pay Fan + 8.',
    flowerSummary:
      'Every exposed flower or season gives +1 Pt regardless of seat wind, added ONLY after the hand already meets 8 Pts.',
    quickTips: [
      'Combine any number of additive fans (81-fan system) to reach at least 8 Pts excluding flowers.',
      'Dealer rotates every single hand (win or draw) — there is no dealer stay/streak rule.',
      'Official non-duplication rules apply: e.g., Full Flush implies No Honors, and Pure Straight replaces Short Straight.',
    ],
    basicHandExample: SHARED_BASIC_HAND_EXAMPLE,
  },
};

const SHARED_CONTENT: Record<string, PatternGuideContent> = {
  // === Base Hands ===
  chicken: {
    explanation:
      'A standard 4-meld + 1-pair hand with no special base pattern on its own. Usually combined with Flush, All Chow, honors, or bonuses to meet the table minimum.',
    tip: 'Winning at 0 Tai/Fan requires Chicken Hand (0 Min) to be enabled in table rules.',
    tileGroups: [
      ['m2', 'm3', 'm4'],
      ['p3', 'p4', 'p5'],
      ['s6', 's7', 's8'],
      ['m6', 'm6', 'm6'],
      ['w2', 'w2'],
    ],
    exampleNote: 'Standard shape — mix of chows, a pong, and a wind pair.',
  },
  allChow: {
    explanation:
      'Four chows (3 consecutive tiles in the same suit) plus a pair. Must use only sequences — no pongs or kongs.',
    tip: 'Additive bonus that stacks with Half Flush, Full Flush, and Orphans where allowed.',
    tileGroups: [
      ['m1', 'm2', 'm3'],
      ['m5', 'm6', 'm7'],
      ['p2', 'p3', 'p4'],
      ['s4', 's5', 's6'],
      ['p8', 'p8'],
    ],
    exampleNote: '4 chows + a plain numbered pair.',
  },
  pingHu: {
    explanation:
      'In Singapore rules, a strict All Chow hand with a non-dragon, non-scoring-wind pair AND zero flowers, seasons, or animals.',
    tip: 'Zero bonus tiles allowed — if you have any flower, season, or animal, score it as All Chow (+1 Tai) instead.',
    tileGroups: [
      ['m2', 'm3', 'm4'],
      ['p1', 'p2', 'p3'],
      ['p6', 'p7', 'p8'],
      ['s3', 's4', 's5'],
      ['p5', 'p5'],
    ],
    exampleNote: '4 chows + numbered pair, zero flowers/animals.',
  },
  allPong: {
    explanation:
      'Four pongs or kongs (three or four identical tiles) plus one pair. No chows allowed.',
    tip: 'Stacks with Half Flush, Full Flush, dragons, winds, and bonus tiles.',
    tileGroups: [
      ['m3', 'm3', 'm3'],
      ['p6', 'p6', 'p6'],
      ['s9', 's9', 's9'],
      ['w1', 'w1', 'w1'],
      ['d2', 'd2'],
    ],
    exampleNote: '4 triplets + 1 pair.',
  },
  sevenPairs: {
    explanation:
      'A special 14-tile concealed hand made of 7 distinct pairs instead of the usual 4 melds + 1 pair. You cannot claim chows, pongs, or kongs.',
    tip: 'Stacks with Half Flush or Full Flush.',
    tileGroups: [
      ['m1', 'm1'],
      ['m5', 'm5'],
      ['p2', 'p2'],
      ['p7', 'p7'],
      ['s3', 's3'],
      ['s8', 's8'],
      ['d1', 'd1'],
    ],
    exampleNote: '7 pairs (must remain fully concealed).',
  },
  mixedOrphans: {
    explanation:
      'Every meld (chow, pong, or kong) and the pair must contain at least one terminal (1 or 9) or honor (wind/dragon).',
    tip: 'Stacks with All Chow (if using 1-2-3/7-8-9 chows), All Pong, and Half Flush.',
    tileGroups: [
      ['m1', 'm2', 'm3'],
      ['p7', 'p8', 'p9'],
      ['s1', 's1', 's1'],
      ['w3', 'w3', 'w3'],
      ['d3', 'd3'],
    ],
    exampleNote: 'Every group touches a 1, 9, wind, or dragon.',
  },
  halfTerminals: {
    explanation:
      'Every single tile in the hand is a terminal (1 or 9) or an honor (wind or dragon). No 2–8 tiles anywhere, so all melds are pongs/kongs.',
    tip: 'Upgrades to All Terminals if you remove all honors, or All Honors if you remove all 1s and 9s.',
    tileGroups: [
      ['m1', 'm1', 'm1'],
      ['p9', 'p9', 'p9'],
      ['s1', 's1', 's1'],
      ['w4', 'w4', 'w4'],
      ['d1', 'd1'],
    ],
    exampleNote: '1s, 9s, and honors only (no 2–8).',
  },
  pureOrphans: {
    explanation:
      'Every meld and the pair contains a terminal tile (1 or 9), with zero winds or dragons anywhere in the hand.',
    tip: 'Stacks with All Chow, All Pong, or Full Flush.',
    tileGroups: [
      ['m1', 'm2', 'm3'],
      ['m7', 'm8', 'm9'],
      ['p1', 'p2', 'p3'],
      ['s9', 's9', 's9'],
      ['p9', 'p9'],
    ],
    exampleNote: 'Every set contains a 1 or 9, no honors.',
  },

  // === Suits ===
  halfColour: {
    explanation:
      'All numbered tiles belong to a single suit (only Characters, only Dots, or only Bamboo), mixed with winds and/or dragons.',
    tip: 'Stacks with base hands (All Chow, All Pong, Seven Pairs, etc.) and honor bonuses. Does not stack with Limit hands.',
    tileGroups: [
      ['p1', 'p2', 'p3'],
      ['p5', 'p6', 'p7'],
      ['p9', 'p9', 'p9'],
      ['d2', 'd2', 'd2'],
      ['w1', 'w1'],
    ],
    exampleNote: 'Dots suit + honors (Green Dragon & East Wind).',
  },
  fullColour: {
    explanation:
      'Every single tile in your hand belongs to one numbered suit only (all Characters, all Dots, or all Bamboo) — no winds or dragons.',
    tip: 'Stacks with base hands (Ping Hu, All Pong, Seven Pairs, Pure Straight, etc.). Does not stack with Limit hands.',
    tileGroups: [
      ['s1', 's2', 's3'],
      ['s3', 's4', 's5'],
      ['s6', 's7', 's8'],
      ['s9', 's9', 's9'],
      ['s2', 's2'],
    ],
    exampleNote: '100% Bamboo tiles, zero honors.',
  },

  // === Limit / High-Value Hands ===
  bigDragons: {
    explanation:
      'Collect pongs or kongs of all three dragons: Red (中), Green (發), and White (白), plus any fourth meld and any pair.',
    tip: 'Limit hand — replaces base hand, suit bonuses, and individual dragon pungs.',
    tileGroups: [
      ['d1', 'd1', 'd1'],
      ['d2', 'd2', 'd2'],
      ['d3', 'd3', 'd3'],
      ['m4', 'm5', 'm6'],
      ['p2', 'p2'],
    ],
    exampleNote: 'All 3 dragon triplets + any meld + any pair.',
  },
  thirteen: {
    explanation:
      'Collect one of every terminal (1 and 9 of all 3 suits) and every honor (4 winds + 3 dragons), plus one duplicate of any of those 13 tiles.',
    tip: 'Must stay completely concealed. Limit hand — does not stack with suit or base bonuses.',
    tileGroups: [
      ['m1', 'm9', 'p1', 'p9', 's1', 's9'],
      ['w1', 'w2', 'w3', 'w4'],
      ['d1', 'd2', 'd3'],
      ['d1'],
    ],
    exampleNote: 'All 13 unique terminals & honors + 1 duplicate.',
  },
  allTerminals: {
    explanation:
      'Every tile in the entire hand is a 1 or 9 across the numbered suits, with zero winds or dragons. All melds are pongs or kongs.',
    tip: 'Limit hand — replaces All Pong and Half Terminals.',
    tileGroups: [
      ['m1', 'm1', 'm1'],
      ['m9', 'm9', 'm9'],
      ['p1', 'p1', 'p1'],
      ['s9', 's9', 's9'],
      ['s1', 's1'],
    ],
    exampleNote: 'Only 1s and 9s — no 2–8 and no honors.',
  },
  sevenFlowers: {
    explanation:
      'Collect 7 of the 8 flower and season tiles and complete a self-draw (or rob the 8th in Hong Kong rules) for an instant limit win.',
    tip: 'Check variant wording: self-draw win in SG, robbing the 8th flower in HK.',
    tileGroups: [['f1', 'f2', 'f3', 'f4', 'q1', 'q2', 'q3']],
    exampleNote: '7 bonus flowers/seasons collected.',
  },
  eightFlowers: {
    explanation:
      'Collect all 4 Flowers (#1–#4) and all 4 Seasons (#1–#4) for an automatic limit victory without needing to finish your tile hand.',
    tip: 'Can be claimed immediately upon drawing the 8th bonus tile.',
    tileGroups: [
      ['f1', 'f2', 'f3', 'f4'],
      ['q1', 'q2', 'q3', 'q4'],
    ],
    exampleNote: 'All 8 flower & season tiles.',
  },
  bigWinds: {
    explanation:
      'Form pongs or kongs of all four winds — East (東), South (南), West (西), and North (北) — plus any pair.',
    tip: 'Limit hand — supersedes individual wind pungs, All Pong, and Half Flush.',
    tileGroups: [
      ['w1', 'w1', 'w1'],
      ['w2', 'w2', 'w2'],
      ['w3', 'w3', 'w3'],
      ['w4', 'w4', 'w4'],
      ['m5', 'm5'],
    ],
    exampleNote: 'All 4 wind triplets + any pair.',
  },
  nineGates: {
    explanation:
      'Hold a fully concealed hand in a single suit with 1-1-1-2-3-4-5-6-7-8-9-9-9, winning on any 1–9 tile of that same suit (a 9-sided wait!).',
    tip: 'Must be completely concealed — no claimed chows, pongs, or exposed kongs.',
    tileGroups: [
      ['m1', 'm1', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9', 'm9', 'm9'],
      ['m4'],
    ],
    exampleNote: '1112345678999 + any extra tile of the same suit.',
  },
  allHonours: {
    explanation:
      'Every single tile in the hand is a wind (東 南 西 北) or a dragon (中 發 白). No numbered suit tiles at all.',
    tip: 'Limit hand — all melds are pongs/kongs (or 7 pairs in house rules).',
    tileGroups: [
      ['w1', 'w1', 'w1'],
      ['w2', 'w2', 'w2'],
      ['d1', 'd1', 'd1'],
      ['d2', 'd2', 'd2'],
      ['d3', 'd3'],
    ],
    exampleNote: 'Winds and dragons only.',
  },
  allKongs: {
    explanation:
      'Complete four separate kongs (exposed or concealed 4-of-a-kind sets) plus one pair — 18 tiles total after replacement draws.',
    tip: 'Limit hand (18 Arhats). Each kong must be declared so you receive its replacement tile.',
    tileGroups: [
      ['m2', 'm2', 'm2', 'm2'],
      ['p5', 'p5', 'p5', 'p5'],
      ['s8', 's8', 's8', 's8'],
      ['d1', 'd1', 'd1', 'd1'],
      ['w3', 'w3'],
    ],
    exampleNote: '4 kongs (16 tiles) + 1 pair = 18 tiles total.',
  },
  fourConcealed: {
    explanation:
      'Four concealed pongs or kongs (never claimed from another player’s discard) plus a pair, completed by self-draw (or on the final pair wait).',
    tip: 'If you claim the 4th pong off a discard, it only counts as a regular All Pong hand.',
    tileGroups: [
      ['m4', 'm4', 'm4'],
      ['p2', 'p2', 'p2'],
      ['s7', 's7', 's7'],
      ['w2', 'w2', 'w2'],
      ['p9', 'p9'],
    ],
    exampleNote: '4 self-drawn triplets/kongs + 1 pair.',
  },
  pureGreen: {
    explanation:
      'Every tile in the hand is strictly green: Bamboo 2, 3, 4, 6, 8, and/or Green Dragon (發). No Bamboo 1, 5, 7, 9 or other suits.',
    tip: 'Often uses Bamboo 2-3-4 chows paired with 6, 8 Bamboo and Green Dragon pongs.',
    tileGroups: [
      ['s2', 's3', 's4'],
      ['s2', 's3', 's4'],
      ['s6', 's6', 's6'],
      ['s8', 's8', 's8'],
      ['d2', 'd2'],
    ],
    exampleNote: 'Uses only 2, 3, 4, 6, 8 Bamboo and Green Dragon.',
  },
  heavenly: {
    explanation:
      'The Dealer (East) already holds a complete winning hand immediately after the initial deal and bonus-tile replacements.',
    tip: 'Limit hand — automatically overrides regular hand value.',
  },
  earthly: {
    explanation:
      'A non-dealer wins on their very first draw or off the dealer’s very first discard of the hand.',
    tip: 'Limit hand — must occur before any other melds are claimed.',
  },
  human: {
    explanation:
      'A non-dealer wins within the very first turn cycle before their own first discard (Singapore house rule).',
    tip: 'Limit hand — applies only on the opening round of turns.',
  },

  // === Bonuses ===
  dragonPung: {
    explanation:
      'A pong or kong of Red Dragon (中), Green Dragon (發), or White Dragon (白). Scores once per dragon set.',
    tip: 'Stacks with base hands and Half Flush.',
    tileGroups: [['d1', 'd1', 'd1'], ['d2', 'd2', 'd2'], ['d3', 'd3', 'd3']],
    exampleNote: 'Each dragon triplet/kong adds bonus value.',
  },
  seatWind: {
    explanation:
      'A pong or kong matching your current Seat Wind (East #1, South #2, West #3, or North #4).',
    tip: 'If your Seat Wind equals the Table Wind, it counts as both Seat + Table Wind (subject to table double-wind rule).',
    tileGroups: [['w1', 'w1', 'w1']],
    exampleNote: 'Example for East seat (東).',
  },
  roundWind: {
    explanation:
      'A pong or kong matching the current Table / Prevailing Wind (e.g., East Wind during the East Round).',
    tip: 'Stacks with Seat Wind when both match (unless table uses 1× Double Wind).',
    tileGroups: [['w2', 'w2', 'w2']],
    exampleNote: 'Example during South round (南).',
  },
  concealed: {
    explanation:
      'Win without claiming any open chow, pong, or exposed kong from other players’ discards. Concealed self-drawn kongs keep the hand concealed.',
    tip: 'Awards bonus when you keep your entire hand closed.',
  },
  pureStraight: {
    explanation:
      'Hold all three consecutive chows 1-2-3, 4-5-6, and 7-8-9 in the same numbered suit, plus any fourth meld and a pair.',
    tip: 'Combines nicely with Full Flush or Half Flush.',
    tileGroups: [
      ['m1', 'm2', 'm3'],
      ['m4', 'm5', 'm6'],
      ['m7', 'm8', 'm9'],
      ['p5', 'p5', 'p5'],
      ['w1', 'w1'],
    ],
    exampleNote: '1-2-3, 4-5-6, and 7-8-9 all in Characters.',
  },
  kong: {
    explanation:
      'Each exposed or concealed 4-of-a-kind Kong declared in your winning hand adds +1 Tai.',
    tip: 'In live play, declaring a kong also triggers an immediate instant payout.',
    tileGroups: [['p8', 'p8', 'p8', 'p8']],
    exampleNote: '4 identical tiles declared as a kong.',
  },
  smallDragons: {
    explanation:
      'Two dragon pongs/kongs plus a pair of the third dragon.',
    tip: 'Stacks with the 2 dragon pongs in Singapore (+1 extra on top).',
    tileGroups: [
      ['d1', 'd1', 'd1'],
      ['d2', 'd2', 'd2'],
      ['d3', 'd3'],
      ['m3', 'm4', 'm5'],
      ['s7', 's7', 's7'],
    ],
    exampleNote: '2 dragon triplets + 3rd dragon pair.',
  },
  smallWinds: {
    explanation:
      'Three wind pongs/kongs plus a pair of the fourth wind.',
    tip: 'Stacks with individual wind pungs in Singapore (+2 extra on top).',
    tileGroups: [
      ['w1', 'w1', 'w1'],
      ['w2', 'w2', 'w2'],
      ['w3', 'w3', 'w3'],
      ['w4', 'w4'],
      ['p4', 'p5', 'p6'],
    ],
    exampleNote: '3 wind triplets + 4th wind pair.',
  },
  flower: {
    explanation:
      'A Flower tile whose number matches your Seat Wind: East = #1 Plum (梅), South = #2 Orchid (兰), West = #3 Chrysanthemum (菊), North = #4 Bamboo (竹).',
    tileGroups: [['f1', 'f2', 'f3', 'f4']],
    exampleNote: 'Seat numbers: East #1 · South #2 · West #3 · North #4.',
  },
  season: {
    explanation:
      'A Season tile whose number matches your Seat Wind: East = #1 Spring (春), South = #2 Summer (夏), West = #3 Autumn (秋), North = #4 Winter (冬).',
    tileGroups: [['q1', 'q2', 'q3', 'q4']],
    exampleNote: 'Seat numbers: East #1 · South #2 · West #3 · North #4.',
  },
  flowerSet: {
    explanation:
      'Collect all 4 Flowers (梅 兰 菊 竹) OR all 4 Seasons (春 夏 秋 冬) in one hand.',
    tip: 'Having both complete sets awards this bonus twice.',
    tileGroups: [
      ['f1', 'f2', 'f3', 'f4'],
      ['q1', 'q2', 'q3', 'q4'],
    ],
    exampleNote: 'One full row of 4 Flowers or 4 Seasons.',
  },
  noFlowers: {
    explanation:
      'Finish your Hong Kong winning hand with zero Flower and zero Season tiles exposed.',
    tip: 'Cannot be combined with any flower or season bonus.',
  },
  selfDraw: {
    explanation:
      'Draw the winning tile yourself directly from the wall (自摸) rather than claiming someone else’s discard.',
    tip: 'Automatically awarded on winning by self-draw.',
  },
  animal: {
    explanation:
      'Singapore tabletop rules include 4 Animal bonus tiles: Cat (猫), Mouse (鼠), Rooster (鸡), and Centipede (蜈蚣). Each scores +1 Tai.',
    tip: 'Tabletop scoring only — virtual tables use the standard 144-tile deck without Animal tiles.',
    badgeTiles: [
      { zh: '猫', label: 'Cat', tone: 'amber' },
      { zh: '鼠', label: 'Mouse', tone: 'emerald' },
      { zh: '鸡', label: 'Rooster', tone: 'rose' },
      { zh: '蜈蚣', label: 'Centipede', tone: 'amber' },
    ],
    exampleNote: 'Matched pairs: Cat + Mouse, Rooster + Centipede.',
  },
  animalPair: {
    explanation:
      'Collect a matching predator-prey animal pair in Singapore tabletop rules: Cat + Mouse (猫鼠) or Rooster + Centipede (鸡蜈蚣).',
    tip: 'Instant payout on deal (doubled if dealt), plus +2 Tai at win.',
    badgeTiles: [
      { zh: '猫', label: 'Cat', tone: 'amber' },
      { zh: '鼠', label: 'Mouse', tone: 'emerald' },
      { zh: '鸡', label: 'Rooster', tone: 'rose' },
      { zh: '蜈蚣', label: 'Centipede', tone: 'amber' },
    ],
    exampleNote: 'Pair #1: Cat + Mouse · Pair #2: Rooster + Centipede.',
  },

  // === Win Circumstances ===
  kongWin: {
    explanation:
      'Win by self-draw on the replacement tile drawn from the back of the wall immediately after declaring a kong (or flower replacement).',
    tip: 'Also known as "Bloom on Kong" (杠上开花).',
  },
  lastTile: {
    explanation:
      'Win on the very last playable tile drawn from the wall ("Moon from the Bottom of the Sea") or the final discard.',
    tip: 'Counts as a special circumstance bonus on top of your hand.',
  },
  robKong: {
    explanation:
      'Win by claiming a tile that another player just added to an exposed pong to promote it into a kong.',
    tip: 'That player’s added kong is cancelled and they become the discarder.',
  },

  // === MCR Specific Base & High-Value Hands ===
  standardMcr: {
    explanation:
      'Combine any additive MCR fans (suits, chows, pungs, concealed, waits, winds, dragons, or circumstances) to reach at least 8 Pts excluding flowers.',
    tip: 'Use this base when no 12–88 Pt primary pattern dominates your hand.',
    tileGroups: [
      ['m1', 'm2', 'm3'],
      ['p1', 'p2', 'p3'],
      ['s7', 's8', 's9'],
      ['d1', 'd1', 'd1'],
      ['w1', 'w1'],
    ],
    exampleNote: 'Example: Mixed Double Chow + Dragon Pung + etc.',
  },
  knittedStraight: {
    explanation:
      'Form 1-4-7 in one suit, 2-5-8 in a second suit, and 3-6-9 in the third suit (9 single tiles), plus 1 normal meld (chow/pong) and 1 pair.',
    tip: 'Uses all 3 suits so it cannot stack with Half/Full Flush. Can stack with All Chows (+2) if the 1 meld is a chow and pair is non-honor.',
    tileGroups: [
      ['m1', 'm4', 'm7'],
      ['p2', 'p5', 'p8'],
      ['s3', 's6', 's9'],
      ['w1', 'w1', 'w1'],
      ['d1', 'd1'],
    ],
    exampleNote: '1-4-7 Wan + 2-5-8 Dot + 3-6-9 Bam + 1 meld + 1 pair.',
  },
  lesserHonorsKnitted: {
    explanation:
      'A fully concealed 14-tile hand of all distinct single tiles (no pair, no melds): 5 or 6 different honors plus 9 or 8 suit tiles drawn from a knitted 1-4-7 / 2-5-8 / 3-6-9 pattern.',
    tip: 'Implies Concealed Hand and All Types — cannot claim any discards.',
    tileGroups: [
      ['m1', 'm4', 'm7'],
      ['p2', 'p5', 'p8'],
      ['s3', 's6'],
      ['w1', 'w2', 'w3', 'w4', 'd1', 'd2'],
    ],
    exampleNote: '8 knitted suit tiles + 6 distinct honors (14 unique tiles).',
  },
  greaterHonorsKnitted: {
    explanation:
      'Like Lesser Honors & Knitted, but contains ALL 7 distinct honor tiles (East, South, West, North, Red, Green, White) plus 7 single tiles from a knitted pattern.',
    tip: 'Fully concealed 14 unique tiles with no pair and no melds.',
    tileGroups: [
      ['m1', 'm4', 'm7'],
      ['p2', 'p5'],
      ['s3', 's6'],
      ['w1', 'w2', 'w3', 'w4', 'd1', 'd2', 'd3'],
    ],
    exampleNote: '7 knitted suit tiles + all 7 distinct honors.',
  },
  allEvenPungs: {
    explanation:
      'Four pongs/kongs plus a pair using exclusively even-numbered tiles (2, 4, 6, 8) across any suits, with zero honors.',
    tip: 'Implies All Pungs, All Simples, and No Honors (do not double-count them).',
    tileGroups: [
      ['m2', 'm2', 'm2'],
      ['p4', 'p4', 'p4'],
      ['p8', 'p8', 'p8'],
      ['s6', 's6', 's6'],
      ['s2', 's2'],
    ],
    exampleNote: 'Triplets & pair of only 2, 4, 6, 8.',
  },
  lowerTiles: {
    explanation:
      'Every tile in the hand is a 1, 2, or 3 across any combination of numbered suits (no honors).',
    tip: 'Implies No Honors (and excludes Lower Four since 1–3 is stricter).',
    tileGroups: [
      ['m1', 'm2', 'm3'],
      ['p1', 'p2', 'p3'],
      ['s1', 's2', 's3'],
      ['m2', 'm2', 'm2'],
      ['s3', 's3'],
    ],
    exampleNote: 'Strictly 1, 2, and 3 tiles only.',
  },
  middleTiles: {
    explanation:
      'Every tile in the hand is a 4, 5, or 6 across any combination of numbered suits (no honors).',
    tip: 'Implies All Simples and No Honors.',
    tileGroups: [
      ['m4', 'm5', 'm6'],
      ['p4', 'p5', 'p6'],
      ['s4', 's5', 's6'],
      ['p5', 'p5', 'p5'],
      ['m4', 'm4'],
    ],
    exampleNote: 'Strictly 4, 5, and 6 tiles only.',
  },
  upperTiles: {
    explanation:
      'Every tile in the hand is a 7, 8, or 9 across any combination of numbered suits (no honors).',
    tip: 'Implies No Honors (and excludes Upper Four since 7–9 is stricter).',
    tileGroups: [
      ['m7', 'm8', 'm9'],
      ['p7', 'p8', 'p9'],
      ['s7', 's8', 's9'],
      ['s8', 's8', 's8'],
      ['p9', 'p9'],
    ],
    exampleNote: 'Strictly 7, 8, and 9 tiles only.',
  },
  littleFourWinds: {
    explanation:
      'Three wind pongs/kongs plus a pair of the fourth wind, with any fourth meld.',
    tip: '64 Pts in MCR — supersedes Big Three Winds and individual wind pungs.',
    tileGroups: [
      ['w1', 'w1', 'w1'],
      ['w2', 'w2', 'w2'],
      ['w3', 'w3', 'w3'],
      ['w4', 'w4'],
      ['p4', 'p5', 'p6'],
    ],
    exampleNote: '3 wind triplets + 4th wind pair + 1 meld.',
  },
  littleThreeDragons: {
    explanation:
      'Two dragon pongs/kongs plus a pair of the third dragon, with any two other melds.',
    tip: '64 Pts in MCR — supersedes Two Dragon Pungs and single Dragon Pung.',
    tileGroups: [
      ['d1', 'd1', 'd1'],
      ['d2', 'd2', 'd2'],
      ['d3', 'd3'],
      ['m3', 'm4', 'm5'],
      ['s7', 's7', 's7'],
    ],
    exampleNote: '2 dragon triplets + 3rd dragon pair.',
  },
  pureTerminalChows: {
    explanation:
      'In a single suit, hold two 1-2-3 chows, two 7-8-9 chows, and a pair of 5s.',
    tip: '64 Pts in MCR — implies Full Flush, All Chows, Pure Double Chow, and Two Terminal Chows.',
    tileGroups: [
      ['m1', 'm2', 'm3'],
      ['m1', 'm2', 'm3'],
      ['m7', 'm8', 'm9'],
      ['m7', 'm8', 'm9'],
      ['m5', 'm5'],
    ],
    exampleNote: 'Double 1-2-3 + double 7-8-9 + pair of 5s (one suit).',
  },
  sevenShiftedPairs: {
    explanation:
      'A fully concealed hand of 7 consecutive pairs in a single suit (either 1–7, 2–8, or 3–9).',
    tip: '88 Pts in MCR — supersedes Seven Pairs, Full Flush, and Concealed Hand.',
    tileGroups: [
      ['p2', 'p2'],
      ['p3', 'p3'],
      ['p4', 'p4'],
      ['p5', 'p5'],
      ['p6', 'p6'],
      ['p7', 'p7'],
      ['p8', 'p8'],
    ],
    exampleNote: '7 consecutive pairs in one suit (e.g. 2–8 Dots).',
  },

  // === MCR Core & Extra Bonuses ===
  fullyConcealed: {
    explanation:
      'Keep your entire hand concealed (no claimed chows, pongs, or exposed kongs) AND win by self-draw.',
    tip: 'Replaces both Self-Draw (+1) and Concealed Hand (+2) for +4 Pts total.',
  },
  twoDragonPungs: {
    explanation:
      'Hold two separate dragon pongs or kongs (any two of Red 中, Green 發, White 白).',
    tip: 'Replaces single Dragon Pung (+2) for +6 Pts total.',
    tileGroups: [['d1', 'd1', 'd1'], ['d2', 'd2', 'd2']],
    exampleNote: 'Two dragon triplets/kongs.',
  },
  flowerTile: {
    explanation:
      'Each exposed Flower or Season tile adds +1 Pt regardless of your seat wind in Chinese Official MCR.',
    tip: 'Excluded from the 8-Pt minimum — your hand must score ≥ 8 Pts before flower points are added.',
    tileGroups: [['f1', 'f2', 'q1', 'q2']],
    exampleNote: 'Any flower or season scores +1 Pt each.',
  },
  threeKongs: {
    explanation:
      'Declare three separate kongs (exposed or concealed) plus one regular meld and a pair.',
    tileGroups: [
      ['m1', 'm1', 'm1', 'm1'],
      ['p6', 'p6', 'p6', 'p6'],
      ['s9', 's9', 's9', 's9'],
      ['m3', 'm4', 'm5'],
      ['d2', 'd2'],
    ],
    exampleNote: '3 kongs (12) + 1 meld (3) + pair (2) = 17 tiles.',
  },
  pureTripleChow: {
    explanation:
      'Three identical chows in the same suit (e.g., three 3-4-5 of Dots).',
    tileGroups: [
      ['p3', 'p4', 'p5'],
      ['p3', 'p4', 'p5'],
      ['p3', 'p4', 'p5'],
    ],
    exampleNote: 'Three exact copies of one chow.',
  },
  pureShiftedPungs: {
    explanation:
      'Three pongs/kongs in the same suit whose ranks increase by 1 each (e.g., 4-4-4, 5-5-5, 6-6-6 of Bamboo).',
    tileGroups: [
      ['s4', 's4', 's4'],
      ['s5', 's5', 's5'],
      ['s6', 's6', 's6'],
    ],
    exampleNote: '3 consecutive triplets in one suit.',
  },
  pureShiftedChows: {
    explanation:
      'Three chows in the same suit shifted up evenly by either 1 (e.g. 123, 234, 345) or 2 (e.g. 123, 345, 567).',
    tileGroups: [
      ['m1', 'm2', 'm3'],
      ['m2', 'm3', 'm4'],
      ['m3', 'm4', 'm5'],
    ],
    exampleNote: 'Even step of +1 (or +2) in one suit.',
  },
  threeSuitedTerminalChows: {
    explanation:
      '1-2-3 and 7-8-9 in one suit, 1-2-3 and 7-8-9 in a second suit, plus a pair of 5s in the third suit.',
    tip: 'Implies All Chows and No Honors.',
    tileGroups: [
      ['m1', 'm2', 'm3'],
      ['m7', 'm8', 'm9'],
      ['p1', 'p2', 'p3'],
      ['p7', 'p8', 'p9'],
      ['s5', 's5'],
    ],
    exampleNote: '123 & 789 in two suits + pair of 5s in the third.',
  },
  threeConcealedPungs: {
    explanation:
      'Three pongs or kongs built completely from your own draws (never claimed from a discard).',
    tileGroups: [
      ['m2', 'm2', 'm2'],
      ['p8', 'p8', 'p8'],
      ['s4', 's4', 's4'],
    ],
    exampleNote: '3 self-drawn triplets/kongs.',
  },
  allFives: {
    explanation:
      'Every single meld and the pair contains at least one 5 tile (4-5-6, 3-4-5, 5-6-7, 5-5-5, and pair 5-5).',
    tip: 'Implies All Simples and No Honors.',
    tileGroups: [
      ['m3', 'm4', 'm5'],
      ['p4', 'p5', 'p6'],
      ['s5', 's6', 's7'],
      ['m5', 'm5', 'm5'],
      ['p5', 'p5'],
    ],
    exampleNote: 'Every group includes a 5.',
  },
  triplePung: {
    explanation:
      'Three pongs/kongs of the same rank number across all three suits (Characters, Dots, and Bamboo).',
    tileGroups: [
      ['m7', 'm7', 'm7'],
      ['p7', 'p7', 'p7'],
      ['s7', 's7', 's7'],
    ],
    exampleNote: 'Same rank triplet in Wan, Dot, and Bam.',
  },
  upperFour: {
    explanation:
      'All tiles in the hand are ranked 6, 7, 8, or 9 (no 1–5 and no honors).',
    tip: 'Implies No Honors.',
    tileGroups: [
      ['m6', 'm7', 'm8'],
      ['p7', 'p8', 'p9'],
      ['s6', 's6', 's6'],
      ['s7', 's8', 's9'],
      ['m9', 'm9'],
    ],
    exampleNote: 'Only 6, 7, 8, and 9 tiles.',
  },
  lowerFour: {
    explanation:
      'All tiles in the hand are ranked 1, 2, 3, or 4 (no 5–9 and no honors).',
    tip: 'Implies No Honors.',
    tileGroups: [
      ['m1', 'm2', 'm3'],
      ['p2', 'p3', 'p4'],
      ['s1', 's1', 's1'],
      ['p1', 'p2', 'p3'],
      ['s4', 's4'],
    ],
    exampleNote: 'Only 1, 2, 3, and 4 tiles.',
  },
  bigThreeWinds: {
    explanation:
      'Hold pongs or kongs of three different winds (e.g., East, South, and West).',
    tileGroups: [
      ['w1', 'w1', 'w1'],
      ['w2', 'w2', 'w2'],
      ['w3', 'w3', 'w3'],
    ],
    exampleNote: 'Any 3 of the 4 wind triplets.',
  },
  mixedStraight: {
    explanation:
      'Hold 1-2-3, 4-5-6, and 7-8-9 spread across all three different suits (one chow per suit).',
    tileGroups: [
      ['m1', 'm2', 'm3'],
      ['p4', 'p5', 'p6'],
      ['s7', 's8', 's9'],
    ],
    exampleNote: '1-2-3 Wan, 4-5-6 Dot, 7-8-9 Bam.',
  },
  reversibleTiles: {
    explanation:
      'Every tile looks identical when flipped upside-down: Dots 1, 2, 3, 4, 5, 8, 9; Bamboo 2, 4, 5, 6, 8, 9; and White Dragon (白).',
    tip: 'No Characters (萬) or Winds are reversible.',
    tileGroups: [
      ['p1', 'p2', 'p3'],
      ['p4', 'p4', 'p4'],
      ['s4', 's5', 's6'],
      ['d3', 'd3', 'd3'],
      ['p8', 'p8'],
    ],
    exampleNote: '1234589 Dot, 245689 Bam, and White Dragon only.',
  },
  mixedTripleChow: {
    explanation:
      'Same-numbered chow appearing once in each of the three suits (e.g., 4-5-6 Wan, 4-5-6 Dot, 4-5-6 Bam).',
    tileGroups: [
      ['m4', 'm5', 'm6'],
      ['p4', 'p5', 'p6'],
      ['s4', 's5', 's6'],
    ],
    exampleNote: 'Identical sequence across all 3 suits.',
  },
  mixedShiftedPungs: {
    explanation:
      'Three pongs/kongs across the 3 different suits whose ranks increase by 1 each (e.g., 3 Wan, 4 Dot, 5 Bam).',
    tileGroups: [
      ['m3', 'm3', 'm3'],
      ['p4', 'p4', 'p4'],
      ['s5', 's5', 's5'],
    ],
    exampleNote: '3 consecutive ranks in 3 different suits.',
  },
  twoConcealedKongs: {
    explanation:
      'Two concealed kongs declared from your own draws (kept hidden until win).',
    tileGroups: [
      ['m3', 'm3', 'm3', 'm3'],
      ['s6', 's6', 's6', 's6'],
      ['p1', 'p2', 'p3'],
      ['p7', 'p8', 'p9'],
      ['w1', 'w1'],
    ],
    exampleNote: '2 concealed kongs (8) + 2 melds (6) + pair (2) = 16 tiles.',
  },
  allTypes: {
    explanation:
      'Your hand contains at least one tile from all five tile families: Characters, Dots, Bamboo, Winds, and Dragons.',
    tileGroups: [
      ['m2', 'm3', 'm4'],
      ['p5', 'p6', 'p7'],
      ['s1', 's1', 's1'],
      ['w1', 'w1', 'w1'],
      ['d2', 'd2'],
    ],
    exampleNote: 'Wan + Dot + Bam + Wind + Dragon all present.',
  },
  meldedHand: {
    explanation:
      'All four melds are exposed (claimed from other players), leaving a single tile in hand, and you win off a discard to form the pair.',
    tip: 'Cannot be combined with Concealed Hand or Self-Draw.',
  },
  mixedShiftedChows: {
    explanation:
      'Three chows across the 3 different suits shifted up by 1 rank each (e.g., 1-2-3 Wan, 2-3-4 Dot, 3-4-5 Bam).',
    tileGroups: [
      ['m1', 'm2', 'm3'],
      ['p2', 'p3', 'p4'],
      ['s3', 's4', 's5'],
    ],
    exampleNote: '1-2-3, 2-3-4, 3-4-5 in 3 different suits.',
  },
  outsideHand: {
    explanation:
      'Every meld and the pair contains a terminal (1 or 9) or an honor tile (wind or dragon). Same shape as Mixed Orphans.',
    tileGroups: [
      ['m1', 'm2', 'm3'],
      ['p7', 'p8', 'p9'],
      ['s1', 's1', 's1'],
      ['w2', 'w2', 'w2'],
      ['d1', 'd1'],
    ],
    exampleNote: 'Every group touches a 1, 9, wind, or dragon.',
  },
  twoMeldedKongs: {
    explanation:
      'Declare two exposed (melded) kongs in the same hand.',
    tileGroups: [
      ['p2', 'p2', 'p2', 'p2'],
      ['s8', 's8', 's8', 's8'],
      ['m4', 'm5', 'm6'],
      ['m7', 'm8', 'm9'],
      ['d3', 'd3'],
    ],
    exampleNote: '2 exposed kongs (8) + 2 melds (6) + pair (2) = 16 tiles.',
  },
  allSimples: {
    explanation:
      'No 1s, no 9s, no winds, and no dragons — every single tile in the hand is ranked 2 through 8.',
    tip: 'Implies No Honors in MCR.',
    tileGroups: [
      ['m2', 'm3', 'm4'],
      ['p3', 'p4', 'p5'],
      ['s6', 's7', 's8'],
      ['m6', 'm6', 'm6'],
      ['p8', 'p8'],
    ],
    exampleNote: 'Only 2–8 numbered tiles.',
  },
  twoConcealedPungs: {
    explanation:
      'Two pongs or kongs built entirely from self-drawn tiles (not claimed off discards).',
    tileGroups: [
      ['m4', 'm4', 'm4'],
      ['p7', 'p7', 'p7'],
    ],
    exampleNote: 'Any 2 self-drawn triplets/kongs.',
  },
  concealedKong: {
    explanation: 'Declare one concealed 4-of-a-kind kong from your own draws.',
    tileGroups: [['m9', 'm9', 'm9', 'm9']],
    exampleNote: '4 self-drawn identical tiles.',
  },
  pureDoubleChow: {
    explanation: 'Two identical chows in the same suit (e.g., two 2-3-4 of Wan).',
    tileGroups: [
      ['m2', 'm3', 'm4'],
      ['m2', 'm3', 'm4'],
    ],
    exampleNote: 'Same sequence twice in one suit.',
  },
  mixedDoubleChow: {
    explanation:
      'Two chows with the same starting rank in two different suits (e.g., 5-6-7 Wan and 5-6-7 Bam).',
    tileGroups: [
      ['m5', 'm6', 'm7'],
      ['s5', 's6', 's7'],
    ],
    exampleNote: 'Same numbers in 2 different suits.',
  },
  shortStraight: {
    explanation:
      'Six consecutive tiles forming two adjacent chows in the same suit (e.g., 1-2-3 and 4-5-6 of Dots).',
    tileGroups: [
      ['p1', 'p2', 'p3'],
      ['p4', 'p5', 'p6'],
    ],
    exampleNote: 'Two connected chows (6 consecutive tiles).',
  },
  twoTerminalChows: {
    explanation:
      'Both a 1-2-3 chow and a 7-8-9 chow in the exact same numbered suit.',
    tileGroups: [
      ['s1', 's2', 's3'],
      ['s7', 's8', 's9'],
    ],
    exampleNote: 'Low terminal + high terminal chow in one suit.',
  },
  pungOfTerminals: {
    explanation:
      'A pong or kong of 1s, 9s, or a non-prevailing/non-seat wind tile.',
    tileGroups: [['m1', 'm1', 'm1'], ['s9', 's9', 's9'], ['w3', 'w3', 'w3']],
    exampleNote: '1s, 9s, or non-scoring wind triplet.',
  },
  meldedKong: {
    explanation: 'Declare one exposed kong (claimed or added to an open pong).',
    tileGroups: [['p5', 'p5', 'p5', 'p5']],
    exampleNote: '4 identical tiles declared openly.',
  },
  oneVoidedSuit: {
    explanation:
      'Your hand uses only two of the three numbered suits (missing all Characters, all Dots, or all Bamboo).',
    tip: 'Does not stack with Half Flush or Full Flush.',
  },
  noHonors: {
    explanation:
      'Your hand contains zero wind and zero dragon tiles (numbered suits only).',
    tip: 'Implied by Full Flush, All Chows, All Simples, and Lower/Middle/Upper hands.',
  },
  edgeWait: {
    explanation:
      'Win by waiting strictly on a 3 to complete 1-2-3, or a 7 to complete 7-8-9.',
    tileGroups: [['m1', 'm2', 'm3']],
    exampleNote: 'Waiting solely on 3 for 1-2 (or 7 for 8-9).',
  },
  closedWait: {
    explanation:
      'Win by waiting strictly on the middle tile between two tiles of a chow (e.g., waiting on 5 for 4-6).',
    tileGroups: [['p4', 'p5', 'p6']],
    exampleNote: 'Waiting solely on the middle 5 tile.',
  },
  singleWait: {
    explanation:
      'Win by waiting strictly on one tile to complete your pair (head) after all four melds are already finished.',
    tileGroups: [['s8', 's8']],
    exampleNote: 'Waiting on a single tile to finish the pair.',
  },
};

const VARIANT_OVERRIDES: Partial<
  Record<MahjongVariant, Record<string, Partial<PatternGuideContent>>>
> = {
  singapore: {
    sevenPairs: {
      explanation:
        'A 14-tile concealed hand consisting of 7 distinct pairs. Worth 2 Tai when won off a discard, or upgraded to 4 Tai on a Self-Draw!',
      tip: 'Must stay concealed. Stacks with Half Flush (+2) or Full Flush (+4).',
    },
    allChow: {
      explanation:
        'Four chows plus a non-dragon, non-scoring-wind pair. Unlike Ping Hu (4 Tai), flowers, seasons, and animals ARE allowed.',
      tip: 'Stacks with Half Flush, Full Flush, and Mixed/Pure Orphans.',
    },
    allKongs: {
      tip: '5 Tai limit hand in Singapore (default cap is 5 Tai; goes higher when No Cap / Hot Week is active).',
    },
    fourConcealed: {
      tip: '5 Tai limit hand in Singapore — winning on the final 4th pong off a discard downgrades to All Pong (2 Tai).',
    },
  },
  hongkong: {
    halfTerminals: {
      explanation:
        'Only 1s, 9s, and honor tiles (winds and dragons) in a 4-pong + 1-pair hand. Worth 4 Fan in Hong Kong style.',
      tip: 'Upgrades to All Terminals (10 Fan Limit) if you drop all honors.',
    },
    smallDragons: {
      explanation:
        'Two dragon pongs/kongs plus a pair of the third dragon. Worth 5 Fan total in Hong Kong rules (already includes the 2 dragon pongs).',
      tip: 'Do NOT add extra +1 Fan per dragon pong on top of Small Three Dragons.',
    },
    smallWinds: {
      explanation:
        'Three wind pongs/kongs plus a pair of the fourth wind. Worth 6 Fan total in Hong Kong rules.',
      tip: 'Usually paired with Half Flush or All Pong to reach the table cap.',
    },
    sevenFlowers: {
      explanation:
        'Hold 7 of the 8 flower/season tiles and rob the 8th tile from another player (七搶一) for an 8-Fan limit win.',
    },
    flowerSet: {
      explanation:
        'Collect all 4 Flowers (梅 兰 菊 竹) OR all 4 Seasons (春 夏 秋 冬). Worth +2 Fan per complete set in Hong Kong style.',
    },
    selfDraw: {
      explanation:
        'Automatically adds +1 Fan whenever you draw the winning tile yourself (non-limit hands).',
      tip: 'Does not stack on top of 8–10 Fan Limit hands.',
    },
    sevenPairs: {
      tip: 'Optional house-rule pattern (4 Fan). Must remain completely concealed.',
    },
  },
  mcr: {
    chicken: {
      explanation:
        'Official MCR 8-Pt "Chicken Hand" (无番和): a legal winning hand that scores literally 0 points from ALL other 80 fans (flowers are allowed).',
      tip: 'Discard win ONLY (Self-Draw scores +1 Pt and disqualifies Chicken Hand!). Must also have at least 1 exposed meld so it is not Concealed (+2).',
      tileGroups: [
        ['m2', 'm3', 'm4'],
        ['p3', 'p4', 'p5'],
        ['s6', 's7', 's8'],
        ['m6', 'm6', 'm6'],
        ['w2', 'w2'],
      ],
      exampleNote:
        'With ≥1 open meld, non-scoring wind pair (South), won on discard (e.g. p5/m2).',
    },
    allChow: {
      explanation:
        'Four chows plus a numbered (non-honor) pair. Worth +2 Pts in MCR and replaces the No Honors (+1) fan.',
      tip: 'Stacks with Full Flush, Knitted Straight, and Lower/Middle/Upper hands.',
    },
    allPong: {
      explanation:
        'Four pongs or kongs plus a pair. Worth 6 Pts in MCR — combine with just 2 Pts (like Concealed, Seat Wind, or All Simples) to reach the 8-Pt minimum.',
    },
    sevenPairs: {
      explanation:
        'Seven distinct pairs (24 Pts in MCR). Implies Concealed Hand and Single Wait (do not add them separately).',
      tip: 'If the 7 pairs are consecutive in one suit, score Seven Shifted Pairs (88 Pts) instead.',
    },
    halfTerminals: {
      explanation:
        'Every tile is a 1, 9, or honor (all pongs/kongs + pair). Worth 32 Pts in MCR — implies All Pungs and Outside Hand.',
    },
    concealed: {
      explanation:
        'No claimed chows, pongs, or exposed kongs, AND won off another player’s discard (+2 Pts).',
      tip: 'If you win by Self-Draw instead, it upgrades to Fully Concealed Hand (+4 Pts).',
    },
    selfDraw: {
      explanation:
        'Draw the winning tile yourself (+1 Pt). Automatically replaced by Fully Concealed (+4 Pts) if your hand is also closed.',
    },
    dragonPung: {
      explanation:
        'One pong or kong of Red (中), Green (發), or White (白) scores +2 Pts.',
      tip: 'If you have 2 dragon pongs, use Two Dragon Pungs (+6 Pts) instead.',
    },
    seatWind: {
      explanation:
        'A pong or kong of your Seat Wind adds +2 Pts in MCR. Always stacks with Prevalent Wind (+2 Pts).',
    },
    roundWind: {
      explanation:
        'A pong or kong of the Prevalent / Table Wind adds +2 Pts in MCR. Always stacks with Seat Wind (+2 Pts).',
    },
    pureStraight: {
      explanation:
        'Chows 1-2-3, 4-5-6, and 7-8-9 in one suit (+16 Pts). Replaces Short Straight and Two Terminal Chows.',
    },
    kongWin: {
      explanation:
        'Self-draw win on the replacement tile after a kong (+8 Pts in MCR — meets the 8-Pt minimum on its own!).',
      tip: 'Implies Self-Draw.',
    },
    lastTile: {
      explanation:
        'Win on the final tile drawn from the wall or the final discard of the round (+8 Pts in MCR — meets the 8-Pt minimum on its own!).',
    },
    robKong: {
      explanation:
        'Win by claiming a tile added to someone else’s exposed pong (+8 Pts in MCR — meets the 8-Pt minimum on its own!).',
    },
  },
};

function formatValueLabel(
  pattern: MahjongPatternDef,
  variant: MahjongVariant
): string {
  const unit = getScoreUnitLabel(variant);
  if (pattern.selfDrawValue !== undefined) {
    return `${pattern.value} / ${pattern.selfDrawValue} ${unit}`;
  }
  if (pattern.value === 0) {
    return `0 ${unit}`;
  }
  if (pattern.category === 'bonus' || pattern.category === 'special') {
    if (pattern.maxCount && pattern.maxCount > 1) {
      return `+${pattern.value} ${unit} ea.`;
    }
    return `+${pattern.value} ${unit}`;
  }
  return `${pattern.value} ${unit}`;
}

function buildEntry(
  variant: MahjongVariant,
  pattern: MahjongPatternDef
): MahjongHandGuideEntry {
  const shared = SHARED_CONTENT[pattern.id] ?? {
    explanation: pattern.description,
  };
  const override = VARIANT_OVERRIDES[variant]?.[pattern.id];

  return {
    id: pattern.id,
    variant,
    section: pattern.category,
    name: pattern.name,
    zh: pattern.zh,
    value: pattern.value,
    ...(pattern.selfDrawValue !== undefined
      ? { selfDrawValue: pattern.selfDrawValue }
      : {}),
    valueLabel: formatValueLabel(pattern, variant),
    summary: pattern.description,
    explanation: override?.explanation ?? shared.explanation,
    ...(override?.tip ?? shared.tip ? { tip: override?.tip ?? shared.tip } : {}),
    ...(override?.tileGroups ?? shared.tileGroups
      ? { tileGroups: override?.tileGroups ?? shared.tileGroups }
      : {}),
    ...(override?.badgeTiles ?? shared.badgeTiles
      ? { badgeTiles: override?.badgeTiles ?? shared.badgeTiles }
      : {}),
    ...(override?.exampleNote ?? shared.exampleNote
      ? { exampleNote: override?.exampleNote ?? shared.exampleNote }
      : {}),
  };
}

const ENTRIES_CACHE = new Map<
  MahjongVariant,
  readonly MahjongHandGuideEntry[]
>();

export function getMahjongHandGuideEntries(
  variant: MahjongVariant
): readonly MahjongHandGuideEntry[] {
  const cached = ENTRIES_CACHE.get(variant);
  if (cached) return cached;

  const entries = getMahjongCatalog(variant)
    .filter((p) => !LEGACY_SKIPPED_IDS.has(p.id))
    .map((p) => buildEntry(variant, p));

  ENTRIES_CACHE.set(variant, entries);
  return entries;
}

const SECTION_META: Record<
  MahjongVariant,
  Record<
    MahjongGuideSectionId,
    { label: string; shortLabel: string; subtitle: string }
  >
> = {
  singapore: {
    base: {
      label: 'Base Hands',
      shortLabel: 'Base',
      subtitle: 'Pick one foundation hand — stacks with Flush & Bonuses',
    },
    suit: {
      label: 'Suit Bonuses',
      shortLabel: 'Suits',
      subtitle: 'Stacks with Base Hands · Cleared on Limit Hands',
    },
    limit: {
      label: 'Limit & Special Hands',
      shortLabel: 'Limit',
      subtitle: 'High-value hands (5–12 Tai) · Replace Base & Suit bonuses',
    },
    bonus: {
      label: 'Additive Bonuses & Flowers',
      shortLabel: 'Bonuses',
      subtitle: 'Add to Base Hands to reach Min Tai (or climb to the cap)',
    },
    special: {
      label: 'Win Circumstances',
      shortLabel: 'Special',
      subtitle: 'Bonus +1 Tai based on how the winning tile was obtained',
    },
  },
  hongkong: {
    base: {
      label: 'Base Hands',
      shortLabel: 'Base',
      subtitle: 'Foundation patterns — combine with Flush & Bonuses for 3+ Fan',
    },
    suit: {
      label: 'Suit Bonuses',
      shortLabel: 'Suits',
      subtitle: 'Stacks with Base Hands · Cleared on Limit Hands',
    },
    limit: {
      label: 'Limit & Special Hands (8–10 Fan)',
      shortLabel: 'Limit',
      subtitle: 'Replaces Base, Suit, and Self-Draw bonuses',
    },
    bonus: {
      label: 'Additive Bonuses & Flowers',
      shortLabel: 'Bonuses',
      subtitle: 'Honors, Self-Draw, Concealed, No Flowers & Seat Flowers',
    },
    special: {
      label: 'Win Circumstances',
      shortLabel: 'Special',
      subtitle: 'Bonus +1 Fan from special wall/kong winning draws',
    },
  },
  mcr: {
    base: {
      label: 'Base & Composite Hands',
      shortLabel: 'Base',
      subtitle: 'Combine additive fans to hit ≥ 8 Pts (excluding flowers)',
    },
    suit: {
      label: 'Suit Patterns',
      shortLabel: 'Suits',
      subtitle: 'Stacks with non-knitted Base Hands',
    },
    limit: {
      label: 'High-Value Hands (64–88 Pts)',
      shortLabel: '64–88 Pts',
      subtitle: 'Premier official patterns replacing lower overlapping fans',
    },
    bonus: {
      label: 'Additive MCR Fans & Flowers',
      shortLabel: 'Bonuses',
      subtitle: 'Sorted highest to lowest (32 → 1 Pts) · Flowers excl. from 8-Pt min',
    },
    special: {
      label: 'Win Circumstances (8 Pts)',
      shortLabel: 'Special',
      subtitle: 'Each circumstance awards 8 Pts and qualifies on its own',
    },
  },
};

const SECTION_ORDER: readonly MahjongGuideSectionId[] = [
  'base',
  'suit',
  'limit',
  'bonus',
  'special',
];

export function getMahjongHandGuideSections(
  variant: MahjongVariant
): readonly MahjongGuideSection[] {
  const entries = getMahjongHandGuideEntries(variant);
  const metaMap = SECTION_META[variant];

  return SECTION_ORDER.map((sectionId) => {
    const raw = entries.filter((e) => e.section === sectionId);
    const ordered =
      variant === 'mcr' && sectionId === 'bonus'
        ? [...raw].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
        : raw;

    return {
      id: sectionId,
      ...metaMap[sectionId],
      entries: ordered,
    };
  }).filter((s) => s.entries.length > 0);
}
