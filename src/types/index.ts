export type Sport = 'table_tennis' | 'tennis' | 'padel' | 'mahjong';

export type ScoringPresetId =
  | 'tt_single_11'
  | 'tt_bo3_11'
  | 'tt_bo5_11'
  | 'ten_club_4'
  | 'ten_total_5'
  | 'ten_set_6'
  | 'pad_americano'
  | 'pad_set_6'
  | 'pad_bo3_6'
  | 'mj_singapore'
  | 'mj_hongkong'
  | 'mj_mcr';

export type MahjongVariant = 'singapore' | 'hongkong' | 'mcr';
export type MahjongWind = 'east' | 'south' | 'west' | 'north';
export type MahjongSeatIndex = 0 | 1 | 2 | 3;
export type MahjongHkPayoutMode = 'full_shooter' | 'half_shooter';
export type MahjongHkScaleMode = 'half_spicy' | 'full_spicy';
export type MahjongDrawRule = 'stay' | 'rotate';
export type MahjongWinMethod = 'self_draw' | 'discard' | 'bao';

export type MahjongInstantKind =
  | 'exposedKong'
  | 'concealedKong'
  | 'flowerPair'
  | 'flowerSet'
  | 'animalPair'
  | 'animalSet';

export type MahjongBaoReason =
  | 'eighthFlower'
  | 'thirdDragon'
  | 'fourthWind'
  | 'toCap'
  | 'fullColour'
  | 'finalWall'
  | 'other';

export type MahjongAnimalTile = 'cat' | 'mouse' | 'rooster' | 'centipede';

export type MahjongTileCode =
  | 'm1' | 'm2' | 'm3' | 'm4' | 'm5' | 'm6' | 'm7' | 'm8' | 'm9'
  | 'p1' | 'p2' | 'p3' | 'p4' | 'p5' | 'p6' | 'p7' | 'p8' | 'p9'
  | 's1' | 's2' | 's3' | 's4' | 's5' | 's6' | 's7' | 's8' | 's9'
  | 'w1' | 'w2' | 'w3' | 'w4'
  | 'd1' | 'd2' | 'd3';

export interface MahjongInstantPayoutConfig {
  exposedKong: number;
  concealedKong: number;
  flowerPair: number;
  flowerSet: number;
  animalPair: number;
  animalSet: number;
}

export interface MahjongConfig {
  variant: MahjongVariant;
  startingScore: number;
  minScore: number; // 0 = Chicken Hand allowed; 1+ = min Tai/Fan required
  maxCap: number;
  pointMultiplier: number; // default 1 (1x, 2x, 5x, 10x stakes multiplier)
  hkPayoutMode?: MahjongHkPayoutMode; // HK only: 'full_shooter' | 'half_shooter'
  hkScaleMode?: MahjongHkScaleMode; // HK only: 'half_spicy' | 'full_spicy'
  drawRule: MahjongDrawRule;
  doubleWindMode: '2x' | '1x';
  baoMultiplier: number;
  instantPayouts: MahjongInstantPayoutConfig;
}

export interface MahjongPlayerRef {
  playerId: string;
  displayName: string;
  isGuestWalkIn: boolean;
}

export type MahjongAdjustmentKind = 'seat_replace';

export interface MahjongSeat extends MahjongPlayerRef {
  seatIndex: MahjongSeatIndex;
}

export interface MahjongMeld {
  kind: 'chow' | 'pong' | 'kong';
  tiles: MahjongTileCode[];
  concealed?: boolean;
}

export interface MahjongHandComposition {
  melds: MahjongMeld[];
  pair?: MahjongTileCode | null;
  freeTiles?: MahjongTileCode[];
  flowers: number[]; // 1..4 (梅兰菊竹)
  seasons: number[]; // 1..4 (春夏秋冬)
  animals?: MahjongAnimalTile[];
}

export interface MahjongWinSelection {
  primaryHandId: string;
  suitId: 'none' | 'halfColour' | 'fullColour';
  /** Additive All Chow / Common Hand bonus (+1 Tai SG, +1 Fan HK, +2 Pts MCR) */
  allChow?: boolean;
  dragonPongs: number;
  seatWindPong: boolean;
  roundWindPong: boolean;
  concealedHand: boolean;
  pureStraight: boolean;
  kongsInHand: number;
  smallDragons: boolean;
  smallWinds: boolean;
  seatFlower: boolean;
  seatSeason: boolean;
  flowerSets: number;
  noFlowers: boolean;
  animals: number;
  animalPairs: number;
  kongWin: boolean;
  lastTile: boolean;
  robKong: boolean;
  /** MCR: total flower/season tiles (0..8, +1 Pt each, excluded from 8-pt min) */
  flowersCount?: number;
  /** MCR: additional additive official MCR fan IDs */
  mcrExtraFans?: string[];
}

export interface MahjongBreakdownItem {
  id: string;
  label: string;
  zh: string;
  value: number;
}

export interface MahjongEvent {
  id: string;
  meetId: string;
  tableId?: string;
  seq: number;
  type: 'win' | 'instant' | 'draw' | 'adjustment';
  deltas: [number, number, number, number];
  voided: boolean;
  voidedAt?: number | null;
  voidedBy?: string | null;
  voidReason?: string | null;
  roundNumber: number;
  tableWind: MahjongWind;
  dealerSeat: MahjongSeatIndex;
  createdAt: number;
  createdBy: string;
  createdByName: string;
  editedAt?: number | null;
  editedBy?: string | null;
  editedByName?: string | null;
  // Win fields
  winnerSeat?: MahjongSeatIndex;
  winMethod?: MahjongWinMethod;
  shooterSeat?: MahjongSeatIndex | null;
  baoSeat?: MahjongSeatIndex | null;
  baoReason?: MahjongBaoReason | null;
  selection?: MahjongWinSelection | null;
  composition?: MahjongHandComposition | null;
  breakdown?: MahjongBreakdownItem[] | null;
  primaryHandName?: string | null;
  calculatedScore?: number | null;
  effectiveScore?: number | null;
  overrideScore?: number | null;
  overrideNote?: string | null;
  basePoints?: number | null;
  // Instant payout fields
  instantKind?: MahjongInstantKind;
  receiverSeat?: MahjongSeatIndex;
  payerSeat?: MahjongSeatIndex | null;
  fromDeal?: boolean;
  unitAmount?: number;
  // Draw / Adjustment / Seat replacement fields
  note?: string | null;
  adjustmentKind?: MahjongAdjustmentKind;
  replacedSeat?: MahjongSeatIndex;
  outgoingPlayer?: MahjongPlayerRef;
  incomingPlayer?: MahjongPlayerRef;
}

export interface MahjongPlayerSummary {
  seatIndex: MahjongSeatIndex;
  playerId: string;
  displayName: string;
  isGuestWalkIn: boolean;
  isSeated?: boolean;
  tableIds?: string[];
  activeTableId?: string | null;
  activeTableLabel?: string | null;
  handsPlayed?: number;
  netPoints: number;
  handsWon: number;
  selfDraws: number;
  discardWins: number;
  baoWins: number;
  dealIns: number;
  kongs: number;
  instantPoints: number;
  highestHandScore: number;
  highestHandName?: string | null;
  highestHandBreakdown?: MahjongBreakdownItem[] | null;
}

export interface MahjongMeetSummary {
  variant: MahjongVariant;
  tableCount?: number;
  totalHands: number;
  totalWins: number;
  totalDraws: number;
  totalInstants: number;
  currentRound: number;
  currentTableWind: MahjongWind;
  currentDealerSeat: MahjongSeatIndex;
  dealerStreak: number;
  players: MahjongPlayerSummary[];
  updatedAt: number;
}

export interface MahjongTableRecord {
  tableId: string;
  label: string;
  seats: MahjongSeat[];
  summary?: MahjongMeetSummary | null;
  updatedAt: number;
}

export type MahjongLeaderboardSortKey =
  | 'netPoints'
  | 'handsWon'
  | 'selfDraws'
  | 'bestHand'
  | 'gamesPlayed';

export interface MahjongPlayerSessionRecord {
  meetId: string;
  meetTitle: string;
  date: string;
  variant: MahjongVariant;
  netPoints: number;
  handsWon: number;
  selfDraws: number;
  dealIns: number;
  kongs: number;
  highestHandScore: number;
  highestHandName?: string | null;
  highestHandBreakdown?: MahjongBreakdownItem[] | null;
  rank: number;
}

export interface MahjongLeaderboardRow {
  playerId: string;
  displayName: string;
  isWalkInGuest: boolean;
  gamesPlayed: number;
  totalHandsPlayed: number;
  netPoints: number;
  avgNetPerGame: number;
  handsWon: number;
  selfDraws: number;
  discardWins: number;
  baoWins: number;
  dealIns: number;
  kongs: number;
  instantPoints: number;
  firstPlaces: number;
  bestHandScore: number;
  bestHandName?: string | null;
  bestHandBreakdown?: MahjongBreakdownItem[] | null;
  sgGames: number;
  hkGames: number;
  mcrGames?: number;
  recentSessions: MahjongPlayerSessionRecord[];
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string | null;
  isAnonymous: boolean;
  preferredSports: Sport[];
  createdAt: number;
  updatedAt: number;
}

export interface GuestPlayer {
  id: string;
  displayName: string;
  normalizedName: string;
  preferredSports?: Sport[];
  createdBy: string;
  linkedUserId?: string | null;
  linkedUserName?: string | null;
  linkedAt?: number | null;
  linkedBy?: string | null;
  historyMigratedAt?: number | null;
  historyMigratedBy?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface GuestLinkTarget {
  userId: string;
  displayName: string;
}

export type PlayerKind = 'registered' | 'guest';

export interface PlayerDirectoryEntry {
  id: string;
  displayName: string;
  kind: PlayerKind;
  isGuestWalkIn: boolean;
  email?: string | null;
  preferredSports?: Sport[];
  isAnonymousAuth?: boolean;
  createdBy?: string;
  linkedUserId?: string | null;
  linkedUserName?: string | null;
  historyMigratedAt?: number | null;
  linkedGuestNames?: string[];
  createdAt: number;
}

export interface Participant {
  id: string;
  displayName: string;
  isGuestWalkIn: boolean;
  joinedAt: number;
  flags?: string[];
}

export type MeetStatus = 'upcoming' | 'live' | 'completed';

export interface CourtBooking {
  id: string;
  courtLabel: string;
  startHour: number; // 0..23 integer
  durationHours: number; // 1..12 integer
}

export interface MeetScheduleConfig {
  courtsCount: number;
  format: MatchFormat;
  generationMode: GenerationMode;
  autoAdjustOop: boolean;
  fixedTeamPlayerIds?: [string, string][];
}

export interface Meet {
  id: string;
  title: string;
  clubName: string;
  sport: Sport;
  scoringPresetId: ScoringPresetId;
  padelGoldenPoint?: boolean;
  padelTiebreak?: boolean;
  padelTargetPoints?: number;
  mahjongConfig?: MahjongConfig;
  mahjongSeats?: MahjongSeat[];
  mahjongTables?: Record<string, MahjongTableRecord>;
  mahjongSummary?: MahjongMeetSummary | null;
  isVirtualMahjong?: boolean;
  virtualRoomId?: string | null;
  virtualRoomCode?: string | null;
  date: string; // YYYY-MM-DD
  startHour: number; // 0..23 integer only
  durationHours: 1 | 2 | 3 | 4;
  startsAtMs: number;
  maxPlayers: number; // 2..32
  courtBookings?: CourtBooking[];
  hostId: string;
  hostName: string;
  coHostIds?: string[];
  status: MeetStatus;
  participants: Participant[];
  participantUids: string[];
  scheduleConfig?: MeetScheduleConfig;
  lastMessageAt?: number | null;
  lastMessageSenderId?: string | null;
  lastMessageSenderName?: string | null;
  lastMessagePreview?: string | null;
  createdAt: number;
  updatedAt: number;
}

export type ChatPhotoQuality = 'standard' | 'hd';

export interface ChatMessage {
  id: string;
  meetId: string;
  senderId: string;
  senderName: string;
  text: string;
  imageDataUrl?: string | null;
  imageQuality?: ChatPhotoQuality | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
  imageBytes?: number | null;
  createdAt: number;
}

export type MatchFormat = 'singles' | 'doubles';
export type GenerationMode = 'manual' | 'round_robin' | 'fixed_partner';

export interface TeamSlot {
  playerIds: string[];
  playerNames: string[];
}

export interface SetScore {
  a: number;
  b: number;
}

export interface MatchScore {
  sets: SetScore[];
  teamATotal: number;
  teamBTotal: number;
  teamASetsWon: number;
  teamBSetsWon: number;
  winner: 'A' | 'B' | 'draw' | null;
}

export type MatchStatus = 'scheduled' | 'in_progress' | 'completed';

export type CourtSide = 'near' | 'far';
export type CourtCallVerdict = 'IN' | 'OUT' | 'FAULT';

export interface PlayerMatchProStats {
  // Movement
  framesTracked: number;
  distanceRunM: number;
  maxSprintKmh: number;
  netApproachPct: number;
  avgDepthFromBaselineM: number;
  // Shots & Accuracy
  totalShots: number;
  avgShotSpeedKmh: number;
  maxShotSpeedKmh: number;
  avgForehandSpeedKmh?: number;
  avgBackhandSpeedKmh?: number;
  shotsIn: number;
  shotsOut: number;
  shotInPct: number;
  winners: number;
  errorsOut: number;
  ralliesWon: number;
  // Serve
  servesTotal: number;
  servesIn: number;
  servesFault: number;
  serveInPct: number;
  avgServeSpeedKmh: number;
  maxServeSpeedKmh: number;
  aces: number;
  doubleFaults: number;
  deuceServesTotal: number;
  deuceServesIn: number;
  adServesTotal: number;
  adServesIn: number;
  serveWide: number;
  serveBody: number;
  serveT: number;
  // Strokes & Tactics
  strokeBreakdown: Record<string, number>;
  crosscourtShots: number;
  downTheLineShots: number;
  targetShort: number;
  targetMid: number;
  targetDeep: number;
}

export interface MatchAnalyticsSummary {
  source: 'courtsight';
  schemaVersion: number;
  importedAt: number;
  importedBy: string;
  nearSideTeam: 'A' | 'B';
  hasPlayerCoverageGrid: boolean;
  hasHeatmapImage: boolean;
  bounceCount: number;
  hitCount: number;
  inPercentage: number;
  maxShotSpeedKmh: number;
  totalRallies: number;
  format?: MatchFormat;
  changeoverCount?: number;
  teamA?: PlayerMatchProStats;
  teamB?: PlayerMatchProStats;
}

export interface CourtPointEvent {
  t: number;
  type: 'HIT' | 'BOUNCE';
  side: CourtSide;
  x: number;
  y: number;
  call?: CourtCallVerdict;
  stroke?: string;
  speedKmh?: number;
  marginCm?: number;
  isServe?: boolean;
}

export interface CourtCoverageBounds {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface CourtCoverageHeatmaps {
  gridCols: number;
  gridRows: number;
  bounds: CourtCoverageBounds;
  playerCoverage: {
    all: number[];
    near: number[];
    far: number[];
  };
}

export interface CourtSightSideStats {
  framesTracked: number;
  partnersTracked?: number;
  distanceRunM: number;
  maxSprintKmh: number;
  netApproachPct: number;
  avgDepthFromBaselineM: number;
  totalShots: number;
  avgShotSpeedKmh: number;
  maxShotSpeedKmh: number;
  strokeBreakdown: Record<string, number>;
  // v2 per-side pro telemetry (optional for v1 backward compatibility)
  servesTotal?: number;
  servesIn?: number;
  servesFault?: number;
  serveInPct?: number;
  avgServeSpeedKmh?: number;
  maxServeSpeedKmh?: number;
  aces?: number;
  doubleFaults?: number;
  avgGroundstrokeSpeedKmh?: number;
  avgForehandSpeedKmh?: number;
  avgBackhandSpeedKmh?: number;
  shotsIn?: number;
  shotsOut?: number;
  shotInPct?: number;
  winners?: number;
  errorsOut?: number;
  ralliesWon?: number;
}

export interface CourtSightMovementBucketSide {
  frames: number;
  distM: number;
  netFrames: number;
  depthSumM: number;
  maxSprintKmh: number;
}

export interface CourtSightMovementBucket {
  t0: number;
  t1: number;
  near: CourtSightMovementBucketSide;
  far: CourtSightMovementBucketSide;
}

export interface CourtSightBounceZones {
  short: number;
  mid: number;
  deep: number;
  left: number;
  center: number;
  right: number;
}

export interface CourtSightServePlacement {
  deuceTotal: number;
  deuceIn: number;
  adTotal: number;
  adIn: number;
  wide: number;
  body: number;
  t: number;
}

export interface CourtSightShotDirections {
  crosscourt: number;
  downTheLine: number;
}

export interface CourtSightRallyDistribution {
  len1_2: number;
  len3_5: number;
  len6_9: number;
  len10Plus: number;
  longestRallyShots: number;
  longestRallySec: number;
  totalActiveSec: number;
  activePlayPct: number;
}

export interface CourtSightTacticalStats {
  bounceZones: {
    near: CourtSightBounceZones;
    far: CourtSightBounceZones;
  };
  servePlacement: {
    near: CourtSightServePlacement;
    far: CourtSightServePlacement;
  };
  shotDirections: {
    near: CourtSightShotDirections;
    far: CourtSightShotDirections;
  };
  rallyDistribution: CourtSightRallyDistribution;
}

export interface CourtSightQualitySummary {
  trustScore: number;
  trustGrade: string;
  reprojErrorPx: number;
  maxDriftPx: number;
  farBaselineErrCm: number;
  nearBaselineErrCm: number;
  closeCallCount: number;
  speedSummary?: string;
  warnings: string[];
}

export interface CourtSightRallySummary {
  rallyId: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  shotCount: number;
  bounceCount: number;
  lastCall: string;
  outcome: string;
  maxSpeedKmh: number;
  serverSide?: CourtSide | null;
  lastHitSide?: CourtSide | null;
  winnerSide?: CourtSide | null;
}

export interface CourtSightMatchAnalytics {
  matchId: string;
  meetId: string;
  source: 'courtsight';
  schemaVersion: number;
  exportedAt?: string;
  importedAt: number;
  importedBy: string;
  nearSideTeam: 'A' | 'B';
  changeoverTimesSec?: number[];
  mode: 'singles' | 'doubles';
  nearHand?: string;
  farHand?: string;
  nearPlayerName?: string;
  farPlayerName?: string;
  fps?: number;
  totalFrames?: number;
  durationSec?: number;
  ballRawCoveragePct?: number;
  ballKalmanCoveragePct?: number;
  totalRallies: number;
  avgRallyShots: number;
  avgRallyDurationSec: number;
  totalBounces: number;
  bouncesIn: number;
  bouncesOut: number;
  bouncesFault: number;
  inPercentage: number;
  servesCalled: number;
  servesIn: number;
  servesFault: number;
  serveInPercentage: number;
  totalHits: number;
  avgShotSpeedKmh: number;
  maxShotSpeedKmh: number;
  avgServeSpeedKmh: number;
  maxServeSpeedKmh: number;
  strokeBreakdown: Record<string, number>;
  outcomeBreakdown: Record<string, number>;
  sides: {
    near: CourtSightSideStats;
    far: CourtSightSideStats;
  };
  teamStats?: {
    A: PlayerMatchProStats;
    B: PlayerMatchProStats;
  };
  movementBuckets?: CourtSightMovementBucket[];
  tactical?: CourtSightTacticalStats | null;
  quality?: CourtSightQualitySummary | null;
  heatmaps?: CourtCoverageHeatmaps | null;
  courtPoints: CourtPointEvent[];
  rallies: CourtSightRallySummary[];
  heatmapImageDataUrl?: string | null;
  sourceFileNames?: string[];
}

export interface Match {
  id: string;
  meetId: string;
  sport: Sport;
  scoringPresetId: ScoringPresetId;
  round: number;
  court: number;
  order?: number;
  format: MatchFormat;
  generationMode: GenerationMode;
  teamA: TeamSlot;
  teamB: TeamSlot;
  score: MatchScore | null;
  status: MatchStatus;
  courtStatsSummary?: MatchAnalyticsSummary | null;
  startedAt?: number | null;
  completedAt?: number | null;
  completedBy?: string | null;
  createdAt: number;
  updatedAt: number;
}

export type LeaderboardOutcome = 'W' | 'L' | 'D';

export interface LeaderboardStreak {
  type: LeaderboardOutcome;
  count: number;
}

export type LeaderboardSortKey = 'winRate' | 'wins' | 'diff' | 'mp';

export interface LeaderboardRow {
  playerId: string;
  displayName: string;
  primarySport: Sport;
  sportsPlayed: Sport[];
  isWalkInGuest: boolean;
  mp: number;
  wins: number;
  losses: number;
  draws: number;
  scoreFor: number;
  scoreAgainst: number;
  diff: number;
  winRate: number;
  recentForm?: LeaderboardOutcome[];
  currentStreak?: LeaderboardStreak | null;
  bestWinStreak?: number;
  meetsPlayed?: number;
  avgDiff?: number;
  hasCourtStats?: boolean;
}

export interface CloneMeetTemplate {
  title: string;
  clubName: string;
  sport: Sport;
  scoringPresetId: ScoringPresetId;
  padelGoldenPoint?: boolean;
  padelTiebreak?: boolean;
  padelTargetPoints?: number;
  mahjongConfig?: MahjongConfig;
  date: string;
  startHour: number;
  durationHours: 1 | 2 | 3 | 4;
  maxPlayers: number;
  courtBookings?: CourtBooking[];
  participants: Array<{
    id: string;
    displayName: string;
    isGuestWalkIn: boolean;
  }>;
}

export interface NotificationPreferences {
  meetReminders: boolean;
  chatMessages: boolean;
  rosterAndMeetChanges: boolean;
  matchUpdates: boolean;
  newMeets: boolean;
}

export interface PushMeetScheduleSnapshot {
  meetId: string;
  title: string;
  clubName: string;
  sport: Sport;
  date: string;
  startHour: number;
  durationHours: 1 | 2 | 3 | 4;
  startsAtMs: number;
  status: MeetStatus;
  hostId: string;
  participantUids: string[];
}

export type PushEventPayload =
  | {
      type: 'meet_created';
      meet: PushMeetScheduleSnapshot;
      hostName: string;
    }
  | {
      type: 'meet_updated';
      meet: PushMeetScheduleSnapshot;
      notifyParticipants: boolean;
      changeSummary?: string;
    }
  | {
      type: 'meet_cancelled';
      meetId: string;
      title: string;
      recipientUids: string[];
    }
  | {
      type: 'roster_changed';
      meet: PushMeetScheduleSnapshot;
      action: 'joined' | 'waitlist' | 'left';
      playerName: string;
      recipientUids: string[];
    }
  | {
      type: 'waitlist_promoted';
      meet: PushMeetScheduleSnapshot;
      promotedUid: string;
      promotedName: string;
    }
  | {
      type: 'chat_message';
      meetId: string;
      meetTitle: string;
      senderName: string;
      preview: string;
      recipientUids: string[];
    }
  | {
      type: 'virtual_room_chat';
      roomId: string;
      roomTitle: string;
      senderName: string;
      preview: string;
      recipientUids: string[];
    }
  | {
      type: 'match_started';
      meetId: string;
      meetTitle: string;
      courtLabel: string;
      matchSummary: string;
      recipientUids: string[];
    }
  | {
      type: 'match_completed';
      meetId: string;
      meetTitle: string;
      matchSummary: string;
      scoreSummary: string;
      recipientUids: string[];
      nextUpMatchSummary?: string;
      nextUpRecipientUids?: string[];
    };

// ============================================================================
// Virtual Mahjong Mode Types
// ============================================================================

export type VirtualBonusTileCode =
  | 'f1' | 'f2' | 'f3' | 'f4'
  | 'q1' | 'q2' | 'q3' | 'q4';

export type VirtualTileCode = MahjongTileCode | VirtualBonusTileCode;

export interface VirtualTile {
  uid: number;
  code: VirtualTileCode;
}

export interface VirtualMeld {
  kind: 'chow' | 'pong' | 'kong';
  tiles: VirtualTile[];
  concealed: boolean;
  claimedFromSeat?: MahjongSeatIndex | null;
  addedFromPong?: boolean;
}

export type VirtualRoomStatus =
  | 'lobby'
  | 'countdown'
  | 'playing'
  | 'hand_result'
  | 'ended';

export type VirtualTurnPhase =
  | 'awaiting_action'
  | 'claim_window'
  | 'rob_kong_window';

export type VirtualClaimType = 'hu' | 'kong' | 'pong' | 'chow' | 'pass';

export interface VirtualRoomSeat {
  seatIndex: MahjongSeatIndex;
  uid: string;
  displayName: string;
  ready: boolean;
  connected: boolean;
  joinedAt: number;
  isBot?: boolean;
}

export interface VirtualSpectator {
  uid: string;
  displayName: string;
  joinedAt: number;
}

export interface VirtualChowOption {
  tiles: [MahjongTileCode, MahjongTileCode];
  tileUids: [number, number];
  sequence: [MahjongTileCode, MahjongTileCode, MahjongTileCode];
}

export interface VirtualClaimOptions {
  canHu: boolean;
  huScorePreview?: number | null;
  huPrimaryName?: string | null;
  huBlockedReason?: string | null;
  canKong: boolean;
  canPong: boolean;
  chowOptions: VirtualChowOption[];
}

export interface VirtualTurnSelfActions {
  canSelfDrawHu: boolean;
  huScorePreview?: number | null;
  huPrimaryName?: string | null;
  huBlockedReason?: string | null;
  concealedKongCodes: MahjongTileCode[];
  addedKongCodes: MahjongTileCode[];
}

export interface VirtualInstantNotice {
  id: string;
  kind: MahjongInstantKind;
  receiverSeat: MahjongSeatIndex;
  receiverName: string;
  deltas: [number, number, number, number];
  label: string;
  createdAt: number;
}

export interface VirtualHandResult {
  handNumber: number;
  roundNumber: number;
  tableWind: MahjongWind;
  dealerSeat: MahjongSeatIndex;
  outcome: 'win' | 'draw';
  winnerSeat?: MahjongSeatIndex | null;
  winMethod?: MahjongWinMethod | null;
  shooterSeat?: MahjongSeatIndex | null;
  baoSeat?: MahjongSeatIndex | null;
  baoReason?: MahjongBaoReason | null;
  winningTile?: VirtualTile | null;
  primaryHandName?: string | null;
  breakdown?: MahjongBreakdownItem[];
  calculatedScore?: number;
  effectiveScore?: number;
  capped?: boolean;
  basePoints?: number;
  deltas: [number, number, number, number];
  revealedHands: [VirtualTile[], VirtualTile[], VirtualTile[], VirtualTile[]];
  revealedMelds: [VirtualMeld[], VirtualMeld[], VirtualMeld[], VirtualMeld[]];
  revealedBonuses: [VirtualTile[], VirtualTile[], VirtualTile[], VirtualTile[]];
  eventRecord: Omit<MahjongEvent, 'meetId'>;
}

export interface VirtualSeatPublicView {
  seatIndex: MahjongSeatIndex;
  player: VirtualRoomSeat | null;
  seatWind: MahjongWind;
  isDealer: boolean;
  score: number;
  netPoints: number;
  handCount: number;
  /** Populated only for the owning player, during hand_result, or for spectators when spectatorOpenHands is enabled */
  hand: VirtualTile[] | null;
  /** The newly drawn tile UID (for visual separation in the player's hand) */
  drawnTileUid: number | null;
  melds: VirtualMeld[];
  bonuses: VirtualTile[];
  discards: VirtualTile[];
  /** Number of concealed tiles if hand is hidden */
  hasSubmittedClaim?: boolean;
}

export interface VirtualLastDiscard {
  seat: MahjongSeatIndex;
  tile: VirtualTile;
  discardIndex: number;
}

export interface VirtualDiscardPoolEntry {
  tile: VirtualTile;
  seat: MahjongSeatIndex;
  seq: number;
}

export interface VirtualPendingRobKong {
  kongSeat: MahjongSeatIndex;
  tile: VirtualTile;
}

export type VirtualTableActionKind =
  | 'discard'
  | 'pong'
  | 'chow'
  | 'kong'
  | 'concealed_kong'
  | 'added_kong'
  | 'flower'
  | 'hu'
  | 'self_draw_hu'
  | 'rob_kong';

export interface VirtualTableActionEvent {
  id: string;
  seat: MahjongSeatIndex;
  kind: VirtualTableActionKind;
  tileCode?: VirtualTileCode | null;
  actorName: string;
  createdAt: number;
}

export interface VirtualClientViewState {
  roomId: string;
  roomCode: string;
  title: string;
  isPrivate?: boolean;
  meetId: string | null;
  tableId: string;
  sessionNumber?: number;
  sessionHadBots?: boolean;
  hostId: string;
  hostName: string;
  config: MahjongConfig;
  spectatorOpenHands: boolean;
  turnTimeLimitSec: number; // 0 = no limit
  claimTimeLimitSec: number;
  status: VirtualRoomStatus;
  countdownEndsAt: number | null;
  roundNumber: number;
  handNumber: number;
  tableWind: MahjongWind;
  dealerSeat: MahjongSeatIndex;
  dealerStreak: number;
  wallRemaining: number;
  deadWallCount: number;
  turnSeat: MahjongSeatIndex;
  turnPhase: VirtualTurnPhase;
  phaseDeadlineAt: number | null;
  timerPaused: boolean;
  lastDiscard: VirtualLastDiscard | null;
  /** Unified chronological pool of unclaimed discarded tiles on the table */
  discardPool?: VirtualDiscardPoolEntry[];
  pendingRobKong: VirtualPendingRobKong | null;
  seats: [
    VirtualSeatPublicView,
    VirtualSeatPublicView,
    VirtualSeatPublicView,
    VirtualSeatPublicView,
  ];
  spectators: VirtualSpectator[];
  viewerRole: 'player' | 'spectator';
  viewerSeat: MahjongSeatIndex | null;
  myTurnActions: VirtualTurnSelfActions | null;
  myClaimOptions: VirtualClaimOptions | null;
  mySubmittedClaim: VirtualClaimType | null;
  lastInstantNotice: VirtualInstantNotice | null;
  lastActionEvent?: VirtualTableActionEvent | null;
  lastHandResult: VirtualHandResult | null;
  /** Completed hand/instant MahjongEvents awaiting or available for Firestore ledger sync */
  ledgerEvents: Omit<MahjongEvent, 'meetId'>[];
  version: number;
  updatedAt: number;
}

export interface VirtualRoomDirectorySeatSummary {
  seatIndex: MahjongSeatIndex;
  uid: string;
  displayName: string;
  isBot?: boolean;
}

export interface VirtualRoomDirectoryDoc {
  id: string;
  roomCode: string;
  title: string;
  isPrivate?: boolean;
  meetId: string | null;
  tableId: string;
  sessionNumber?: number;
  sessionHadBots?: boolean;
  hostId: string;
  hostName: string;
  variant: MahjongVariant;
  config: MahjongConfig;
  spectatorOpenHands: boolean;
  turnTimeLimitSec: number;
  status: VirtualRoomStatus;
  seats: (VirtualRoomDirectorySeatSummary | null)[];
  seatUids: string[];
  spectatorCount: number;
  currentRound: number;
  tableWind: MahjongWind;
  handsCompleted: number;
  createdAt: number;
  updatedAt: number;
}
