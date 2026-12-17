export type Sport = 'table_tennis' | 'tennis' | 'padel';

export type ScoringPresetId =
  | 'tt_single_11'
  | 'tt_bo3_11'
  | 'tt_bo5_11'
  | 'ten_club_4'
  | 'ten_total_5'
  | 'ten_set_6'
  | 'pad_americano'
  | 'pad_set_6'
  | 'pad_bo3_6';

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
