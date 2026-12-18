import type {
  MahjongAnimalTile,
  MahjongBaoReason,
  MahjongConfig,
  MahjongInstantKind,
  MahjongSeatIndex,
  MahjongVariant,
  MahjongWinSelection,
  MahjongWind,
  ScoringPresetId,
} from '../../types';

export interface MahjongWindMeta {
  id: MahjongWind;
  index: MahjongSeatIndex;
  label: string;
  shortLabel: string;
  zh: string;
  flowerNum: number;
  flowerZh: string;
  flowerName: string;
  seasonZh: string;
  seasonName: string;
}

export const MAHJONG_WINDS: readonly MahjongWindMeta[] = [
  {
    id: 'east',
    index: 0,
    label: 'East',
    shortLabel: 'E',
    zh: '東',
    flowerNum: 1,
    flowerZh: '梅',
    flowerName: 'Plum (#1)',
    seasonZh: '春',
    seasonName: 'Spring (#1)',
  },
  {
    id: 'south',
    index: 1,
    label: 'South',
    shortLabel: 'S',
    zh: '南',
    flowerNum: 2,
    flowerZh: '兰',
    flowerName: 'Orchid (#2)',
    seasonZh: '夏',
    seasonName: 'Summer (#2)',
  },
  {
    id: 'west',
    index: 2,
    label: 'West',
    shortLabel: 'W',
    zh: '西',
    flowerNum: 3,
    flowerZh: '菊',
    flowerName: 'Chrysanthemum (#3)',
    seasonZh: '秋',
    seasonName: 'Autumn (#3)',
  },
  {
    id: 'north',
    index: 3,
    label: 'North',
    shortLabel: 'N',
    zh: '北',
    flowerNum: 4,
    flowerZh: '竹',
    flowerName: 'Bamboo (#4)',
    seasonZh: '冬',
    seasonName: 'Winter (#4)',
  },
] as const;

export const WIND_BY_ID: Record<MahjongWind, MahjongWindMeta> = {
  east: MAHJONG_WINDS[0],
  south: MAHJONG_WINDS[1],
  west: MAHJONG_WINDS[2],
  north: MAHJONG_WINDS[3],
};

export interface MahjongPatternDef {
  id: string;
  category: 'base' | 'limit' | 'suit' | 'bonus' | 'special';
  name: string;
  zh: string;
  value: number;
  selfDrawValue?: number; // e.g. SG Seven Pairs: 2 discard -> 4 self-draw
  maxCount?: number;
  description: string;
}

export const SG_PATTERNS: readonly MahjongPatternDef[] = [
  // Base hands (selectable in Winning Hand dropdown)
  {
    id: 'chicken',
    category: 'base',
    name: 'Chicken Hand',
    zh: '鸡糊',
    value: 0,
    description: 'No base pattern (requires Chicken Hand / 0 Tai min or bonuses)',
  },
  {
    id: 'allChow',
    category: 'base',
    name: 'All Chow',
    zh: '吃吃胡',
    value: 1,
    description: '4 chows + non-dragon, non-scoring-wind pair (flowers allowed)',
  },
  {
    id: 'pingHu',
    category: 'base',
    name: 'Ping Hu (Zero Flowers)',
    zh: '平胡 (无花)',
    value: 4,
    description: 'All Chow with zero flowers, seasons, or animals',
  },
  {
    id: 'allPong',
    category: 'base',
    name: 'All Pong',
    zh: '对对胡',
    value: 2,
    description: '4 pongs/kongs + 1 pair',
  },
  {
    id: 'sevenPairs',
    category: 'base',
    name: 'Seven Pairs',
    zh: '七对子',
    value: 2,
    selfDrawValue: 4,
    description: '7 pairs (2 Tai discard / 4 Tai self-draw; stacks with flush)',
  },
  {
    id: 'mixedOrphans',
    category: 'base',
    name: 'Mixed Orphans',
    zh: '混全带幺',
    value: 2,
    description: 'Every set and the pair contains a 1, 9, or honour',
  },
  {
    id: 'halfTerminals',
    category: 'base',
    name: 'Half Terminals',
    zh: '混么九',
    value: 4,
    description: 'Only 1s, 9s, and honours (no 2–8)',
  },
  {
    id: 'pureOrphans',
    category: 'base',
    name: 'Pure Orphans',
    zh: '纯全带幺',
    value: 4,
    description: 'Every set and the pair contains a 1 or 9, no honours',
  },

  // Limit / Special hands (selectable in Winning Hand dropdown; exclusive of base & suit)
  {
    id: 'bigDragons',
    category: 'limit',
    name: 'Big Three Dragons',
    zh: '大三元',
    value: 7,
    description: '3 dragon pongs/kongs (Red, Green, White)',
  },
  {
    id: 'thirteen',
    category: 'limit',
    name: 'Thirteen Wonders',
    zh: '十三幺',
    value: 8,
    description: 'All 13 terminal & honour tiles + 1 duplicate',
  },
  {
    id: 'allTerminals',
    category: 'limit',
    name: 'All Terminals',
    zh: '清么九',
    value: 9,
    description: 'All tiles are 1s and 9s only (no honours)',
  },
  {
    id: 'sevenFlowers',
    category: 'limit',
    name: 'Seven Flowers',
    zh: '七星伴月',
    value: 10,
    description: '7 flowers/seasons collected + self-draw',
  },
  {
    id: 'eightFlowers',
    category: 'limit',
    name: 'Eight Flowers',
    zh: '八仙过海',
    value: 12,
    description: 'All 8 flowers and seasons collected',
  },
  {
    id: 'bigWinds',
    category: 'limit',
    name: 'Big Four Winds',
    zh: '大四喜',
    value: 12,
    description: '4 wind pongs/kongs (East, South, West, North)',
  },
  {
    id: 'nineGates',
    category: 'limit',
    name: 'Nine Gates',
    zh: '九莲宝灯',
    value: 10,
    description: 'Concealed single suit 1112345678999 + any same-suit tile',
  },
  {
    id: 'allHonours',
    category: 'limit',
    name: 'All Honours',
    zh: '字一色',
    value: 5,
    description: 'Winds and dragons only',
  },
  {
    id: 'allKongs',
    category: 'limit',
    name: 'All Kongs (18 Arhats)',
    zh: '十八罗汉',
    value: 5,
    description: '4 kongs + 1 pair',
  },
  {
    id: 'fourConcealed',
    category: 'limit',
    name: 'Four Concealed Pongs',
    zh: '四暗刻',
    value: 5,
    description: '4 concealed pongs/kongs + pair on self-draw',
  },
  {
    id: 'pureGreen',
    category: 'limit',
    name: 'Pure Green',
    zh: '绿一色',
    value: 5,
    description: 'Only bamboo 2, 3, 4, 6, 8 and Green Dragon',
  },
  {
    id: 'heavenly',
    category: 'limit',
    name: 'Heavenly Hand',
    zh: '天胡',
    value: 5,
    description: 'Dealer wins on the initial dealt hand',
  },
  {
    id: 'earthly',
    category: 'limit',
    name: 'Earthly Hand',
    zh: '地胡',
    value: 5,
    description: 'Non-dealer wins on the first draw or first discard',
  },
  {
    id: 'human',
    category: 'limit',
    name: 'Human Hand',
    zh: '人胡',
    value: 5,
    description: 'Non-dealer wins within the first turn cycle',
  },

  // Suits (stack with base hands, cleared on limit hands)
  {
    id: 'halfColour',
    category: 'suit',
    name: 'Half Flush (Hun Yi Se)',
    zh: '混一色',
    value: 2,
    description: '1 numbered suit + winds and/or dragons',
  },
  {
    id: 'fullColour',
    category: 'suit',
    name: 'Full Flush (Qing Yi Se)',
    zh: '清一色',
    value: 4,
    description: '1 numbered suit only, no honours',
  },

  // Additive Bonuses
  {
    id: 'dragonPung',
    category: 'bonus',
    name: 'Dragon Pong / Kong',
    zh: '箭刻',
    value: 1,
    maxCount: 3,
    description: 'Each pong/kong of Red 中, Green 發, or White 白',
  },
  {
    id: 'seatWind',
    category: 'bonus',
    name: 'Seat Wind Pong / Kong',
    zh: '门风刻',
    value: 1,
    description: 'Pong/kong of winner’s seat wind',
  },
  {
    id: 'roundWind',
    category: 'bonus',
    name: 'Table Wind Pong / Kong',
    zh: '圈风刻',
    value: 1,
    description: 'Pong/kong of current table/prevailing wind',
  },
  {
    id: 'concealed',
    category: 'bonus',
    name: 'Concealed Hand',
    zh: '门清',
    value: 1,
    description: 'No claimed chow, pong, or exposed kong',
  },
  {
    id: 'pureStraight',
    category: 'bonus',
    name: 'Pure Straight',
    zh: '一条龙',
    value: 2,
    description: 'Chows 1-2-3, 4-5-6, and 7-8-9 in the same suit',
  },
  {
    id: 'kong',
    category: 'bonus',
    name: 'Kong in Hand',
    zh: '杠牌',
    value: 1,
    maxCount: 4,
    description: 'Each exposed or concealed kong in the hand',
  },
  {
    id: 'smallDragons',
    category: 'bonus',
    name: 'Small Three Dragons',
    zh: '小三元',
    value: 1,
    description: '2 dragon pongs + 3rd dragon pair (adds on top of dragon pongs)',
  },
  {
    id: 'smallWinds',
    category: 'bonus',
    name: 'Small Four Winds',
    zh: '小四喜',
    value: 2,
    description: '3 wind pongs + 4th wind pair (adds on top of wind pongs)',
  },
  {
    id: 'flower',
    category: 'bonus',
    name: 'Matched Seat Flower',
    zh: '正花',
    value: 1,
    description: 'Matches winner’s seat wind (#1–#4)',
  },
  {
    id: 'season',
    category: 'bonus',
    name: 'Matched Seat Season',
    zh: '正季',
    value: 1,
    description: 'Matches winner’s seat wind (#1–#4)',
  },
  {
    id: 'flowerSet',
    category: 'bonus',
    name: 'Complete 4-Flower / Season Set',
    zh: '一堂花',
    value: 1,
    maxCount: 2,
    description: 'All 4 flowers or all 4 seasons',
  },
  {
    id: 'animal',
    category: 'bonus',
    name: 'Animal Bonus Tile',
    zh: '动物花牌',
    value: 1,
    maxCount: 4,
    description: 'Cat, mouse, rooster, or centipede',
  },
  {
    id: 'animalPair',
    category: 'bonus',
    name: 'Matched Animal Pair',
    zh: '一对动物',
    value: 2,
    maxCount: 2,
    description: 'Cat + Mouse or Rooster + Centipede',
  },

  // Win Circumstances
  {
    id: 'kongWin',
    category: 'special',
    name: 'Win on Kong Replacement',
    zh: '杠上开花',
    value: 1,
    description: 'Self-draw on a replacement tile after kong/flower',
  },
  {
    id: 'lastTile',
    category: 'special',
    name: 'Win on Last Tile',
    zh: '海底捞月',
    value: 1,
    description: 'Won on the final tile of the wall',
  },
  {
    id: 'robKong',
    category: 'special',
    name: 'Robbing the Kong',
    zh: '抢杠',
    value: 1,
    description: 'Claimed another player’s added kong tile to win',
  },
] as const;

export const HK_PATTERNS: readonly MahjongPatternDef[] = [
  // Base hands (selectable in Winning Hand dropdown)
  {
    id: 'chicken',
    category: 'base',
    name: 'Chicken Hand',
    zh: '雞糊',
    value: 0,
    description: 'No base pattern (valid with Chicken Hand rule or bonuses)',
  },
  {
    id: 'allChow',
    category: 'base',
    name: 'Common Hand (All Chow)',
    zh: '平糊',
    value: 1,
    description: '4 chows + any pair',
  },
  {
    id: 'allPong',
    category: 'base',
    name: 'All Pong',
    zh: '對對糊',
    value: 3,
    description: '4 pongs/kongs + 1 pair',
  },
  {
    id: 'sevenPairs',
    category: 'base',
    name: 'Seven Pairs',
    zh: '七對子',
    value: 4,
    description: '7 pairs (house rule pattern)',
  },
  {
    id: 'halfTerminals',
    category: 'base',
    name: 'Mixed Terminals',
    zh: '花么九',
    value: 4,
    description: 'Only 1s, 9s, and honours (all pongs)',
  },
  {
    id: 'smallDragons',
    category: 'base',
    name: 'Small Three Dragons',
    zh: '小三元',
    value: 5,
    description: '2 dragon pongs/kongs + 3rd dragon pair (5 Fan total)',
  },
  {
    id: 'smallWinds',
    category: 'base',
    name: 'Small Four Winds',
    zh: '小四喜',
    value: 6,
    description: '3 wind pongs/kongs + 4th wind pair (6 Fan total)',
  },

  // Limit / Special hands (8–10 Fan)
  {
    id: 'bigDragons',
    category: 'limit',
    name: 'Big Three Dragons',
    zh: '大三元',
    value: 8,
    description: '3 dragon pongs/kongs',
  },
  {
    id: 'fourConcealed',
    category: 'limit',
    name: 'Four Concealed Pongs',
    zh: '坎坎糊',
    value: 8,
    description: '4 concealed pongs/kongs + pair on self-draw',
  },
  {
    id: 'sevenFlowers',
    category: 'limit',
    name: 'Seven Flowers (Robbing 8th)',
    zh: '七搶一',
    value: 8,
    description: '7 flowers/seasons + robbing the 8th',
  },
  {
    id: 'eightFlowers',
    category: 'limit',
    name: 'Eight Flowers',
    zh: '八仙過海',
    value: 8,
    description: 'All 8 flowers and seasons',
  },
  {
    id: 'bigWinds',
    category: 'limit',
    name: 'Big Four Winds',
    zh: '大四喜',
    value: 10,
    description: '4 wind pongs/kongs (Limit)',
  },
  {
    id: 'allHonours',
    category: 'limit',
    name: 'All Honours',
    zh: '字一色',
    value: 10,
    description: 'Winds and dragons only (Limit)',
  },
  {
    id: 'allTerminals',
    category: 'limit',
    name: 'All Terminals',
    zh: '清么九',
    value: 10,
    description: 'Only 1s and 9s, no honours (Limit)',
  },
  {
    id: 'thirteen',
    category: 'limit',
    name: 'Thirteen Orphans',
    zh: '十三么',
    value: 10,
    description: 'All 13 terminal & honour tiles + 1 duplicate (Limit)',
  },
  {
    id: 'nineGates',
    category: 'limit',
    name: 'Nine Gates',
    zh: '九蓮寶燈',
    value: 10,
    description: 'Concealed single suit 1112345678999 + same-suit tile (Limit)',
  },
  {
    id: 'allKongs',
    category: 'limit',
    name: 'All Kongs (18 Arhats)',
    zh: '十八羅漢',
    value: 10,
    description: '4 kongs + 1 pair (Limit)',
  },
  {
    id: 'heavenly',
    category: 'limit',
    name: 'Heavenly Hand',
    zh: '天糊',
    value: 10,
    description: 'Dealer wins on the initial deal (Limit)',
  },
  {
    id: 'earthly',
    category: 'limit',
    name: 'Earthly Hand',
    zh: '地糊',
    value: 10,
    description: 'Non-dealer wins on first draw or discard (Limit)',
  },

  // Suits (stack with base hands, cleared on limit hands)
  {
    id: 'halfColour',
    category: 'suit',
    name: 'Half Flush (Mix One Suit)',
    zh: '混一色',
    value: 3,
    description: '1 numbered suit + winds and/or dragons',
  },
  {
    id: 'fullColour',
    category: 'suit',
    name: 'Full Flush (All One Suit)',
    zh: '清一色',
    value: 7,
    description: '1 numbered suit only, no honours',
  },

  // Additive Bonuses
  {
    id: 'selfDraw',
    category: 'bonus',
    name: 'Self-Draw',
    zh: '自摸',
    value: 1,
    description: 'Automatically awarded on self-draw win',
  },
  {
    id: 'concealed',
    category: 'bonus',
    name: 'Concealed Hand',
    zh: '門清',
    value: 1,
    description: 'No claimed chow, pong, or exposed kong',
  },
  {
    id: 'noFlowers',
    category: 'bonus',
    name: 'No Flowers',
    zh: '無花',
    value: 1,
    description: 'Zero flower and season tiles in hand',
  },
  {
    id: 'dragonPung',
    category: 'bonus',
    name: 'Dragon Pong / Kong',
    zh: '三元牌',
    value: 1,
    maxCount: 3,
    description: 'Each pong/kong of Red 中, Green 發, or White 白',
  },
  {
    id: 'seatWind',
    category: 'bonus',
    name: 'Seat Wind Pong / Kong',
    zh: '門風刻',
    value: 1,
    description: 'Pong/kong of winner’s seat wind',
  },
  {
    id: 'roundWind',
    category: 'bonus',
    name: 'Table Wind Pong / Kong',
    zh: '圈風刻',
    value: 1,
    description: 'Pong/kong of current table/prevailing wind',
  },
  {
    id: 'flower',
    category: 'bonus',
    name: 'Matched Seat Flower',
    zh: '正花',
    value: 1,
    description: 'Matches winner’s seat wind (#1–#4)',
  },
  {
    id: 'season',
    category: 'bonus',
    name: 'Matched Seat Season',
    zh: '正季',
    value: 1,
    description: 'Matches winner’s seat wind (#1–#4)',
  },
  {
    id: 'flowerSet',
    category: 'bonus',
    name: 'Complete 4-Flower / Season Set',
    zh: '一台花',
    value: 2,
    maxCount: 2,
    description: 'All 4 flowers or all 4 seasons (+2 Fan each)',
  },

  // Win Circumstances
  {
    id: 'kongWin',
    category: 'special',
    name: 'Win on Kong Replacement',
    zh: '槓上開花',
    value: 1,
    description: 'Self-draw on replacement tile after kong/flower',
  },
  {
    id: 'lastTile',
    category: 'special',
    name: 'Win on Last Tile',
    zh: '海底撈月',
    value: 1,
    description: 'Won on the final tile of the wall',
  },
  {
    id: 'robKong',
    category: 'special',
    name: 'Robbing the Kong',
    zh: '搶槓',
    value: 1,
    description: 'Claimed another player’s added kong tile to win',
  },
] as const;

export const BAO_REASONS: readonly {
  id: MahjongBaoReason;
  label: string;
  zh: string;
}[] = [
  { id: 'eighthFlower', label: 'Fed 8th Bonus Tile', zh: '打出第八张花' },
  { id: 'thirdDragon', label: 'Discarded 3rd Dragon', zh: '包大三元' },
  { id: 'fourthWind', label: 'Discarded 4th Wind', zh: '包大四喜' },
  { id: 'toCap', label: 'Fed Tile Reaching Cap', zh: '包台 / 包滿' },
  { id: 'fullColour', label: 'Completed Exposed Full Flush', zh: '包清一色' },
  { id: 'finalWall', label: 'Fresh Tile in Final Wall', zh: '过水 / 底牌点炮' },
  { id: 'other', label: 'Other House Rule', zh: '其他包赔' },
] as const;

export const INSTANT_KIND_META: Record<
  MahjongInstantKind,
  {
    id: MahjongInstantKind;
    label: string;
    zh: string;
    supportsFromDeal: boolean;
    supportsSinglePayer: boolean;
    sgOnly: boolean;
  }
> = {
  exposedKong: {
    id: 'exposedKong',
    label: 'Exposed Kong',
    zh: '明杠 / 碰杠',
    supportsFromDeal: false,
    supportsSinglePayer: true,
    sgOnly: false,
  },
  concealedKong: {
    id: 'concealedKong',
    label: 'Concealed Kong',
    zh: '暗杠',
    supportsFromDeal: false,
    supportsSinglePayer: false,
    sgOnly: false,
  },
  flowerPair: {
    id: 'flowerPair',
    label: 'Seat Flower + Season',
    zh: '正花正季',
    supportsFromDeal: true,
    supportsSinglePayer: false,
    sgOnly: false,
  },
  flowerSet: {
    id: 'flowerSet',
    label: 'Complete 4 Flowers / Seasons',
    zh: '一堂花',
    supportsFromDeal: false,
    supportsSinglePayer: false,
    sgOnly: false,
  },
  animalPair: {
    id: 'animalPair',
    label: 'Matched Animal Pair',
    zh: '猫鼠 / 鸡蜈蚣',
    supportsFromDeal: true,
    supportsSinglePayer: false,
    sgOnly: true,
  },
  animalSet: {
    id: 'animalSet',
    label: 'All 4 Animals',
    zh: '四动物',
    supportsFromDeal: false,
    supportsSinglePayer: false,
    sgOnly: true,
  },
};

export const ANIMAL_TILES: readonly {
  id: MahjongAnimalTile;
  label: string;
  zh: string;
  pairWith: MahjongAnimalTile;
}[] = [
  { id: 'cat', label: 'Cat', zh: '猫', pairWith: 'mouse' },
  { id: 'mouse', label: 'Mouse', zh: '鼠', pairWith: 'cat' },
  { id: 'rooster', label: 'Rooster', zh: '鸡', pairWith: 'centipede' },
  { id: 'centipede', label: 'Centipede', zh: '蜈蚣', pairWith: 'rooster' },
] as const;

export function getMahjongCatalog(
  variant: MahjongVariant
): readonly MahjongPatternDef[] {
  return variant === 'hongkong' ? HK_PATTERNS : SG_PATTERNS;
}

export function getPatternById(
  variant: MahjongVariant,
  id: string
): MahjongPatternDef | undefined {
  return getMahjongCatalog(variant).find((p) => p.id === id);
}

export function getScoreUnitLabel(variant: MahjongVariant): 'Tai' | 'Fan' {
  return variant === 'hongkong' ? 'Fan' : 'Tai';
}

export function getVariantFromPresetId(
  presetId: ScoringPresetId | string
): MahjongVariant {
  return presetId === 'mj_hongkong' ? 'hongkong' : 'singapore';
}

export function getDefaultMahjongConfig(
  variant: MahjongVariant = 'singapore'
): MahjongConfig {
  if (variant === 'hongkong') {
    return {
      variant: 'hongkong',
      startingScore: 0,
      minScore: 3, // Standard HK 3-Fan minimum (host can switch to 0 for Chicken Hand)
      maxCap: 8, // Standard HK 8-Fan cap (configurable up to 10/13)
      pointMultiplier: 1,
      hkPayoutMode: 'full_shooter',
      hkScaleMode: 'half_spicy',
      drawRule: 'stay',
      doubleWindMode: '2x',
      baoMultiplier: 3,
      instantPayouts: {
        exposedKong: 2,
        concealedKong: 4,
        flowerPair: 2,
        flowerSet: 4,
        animalPair: 2,
        animalSet: 4,
      },
    };
  }

  return {
    variant: 'singapore',
    startingScore: 0,
    minScore: 1, // Standard SG 1-Tai minimum (host can switch to 0 for Chicken Hand)
    maxCap: 5, // Standard SG 5-Tai cap (满)
    pointMultiplier: 1,
    drawRule: 'stay',
    doubleWindMode: '2x',
    baoMultiplier: 6,
    instantPayouts: {
      exposedKong: 2,
      concealedKong: 4,
      flowerPair: 2,
      flowerSet: 4,
      animalPair: 2,
      animalSet: 4,
    },
  };
}

export function resolveMeetMahjongConfig(
  scoringPresetId: ScoringPresetId | string,
  config?: MahjongConfig | null
): MahjongConfig {
  const variant = config?.variant ?? getVariantFromPresetId(scoringPresetId);
  const defaults = getDefaultMahjongConfig(variant);
  if (!config) return defaults;
  return {
    ...defaults,
    ...config,
    variant,
    pointMultiplier: Math.max(1, Math.trunc(config.pointMultiplier || 1)),
    instantPayouts: {
      ...defaults.instantPayouts,
      ...(config.instantPayouts ?? {}),
    },
  };
}

export function createEmptyWinSelection(
  variant: MahjongVariant
): MahjongWinSelection {
  return {
    primaryHandId: variant === 'hongkong' ? 'allPong' : 'allChow',
    suitId: 'none',
    dragonPongs: 0,
    seatWindPong: false,
    roundWindPong: false,
    concealedHand: false,
    pureStraight: false,
    kongsInHand: 0,
    smallDragons: false,
    smallWinds: false,
    seatFlower: false,
    seatSeason: false,
    flowerSets: 0,
    noFlowers: false,
    animals: 0,
    animalPairs: 0,
    kongWin: false,
    lastTile: false,
    robKong: false,
  };
}
