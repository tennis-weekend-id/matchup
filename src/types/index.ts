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
  startedAt?: number | null;
  completedAt?: number | null;
  completedBy?: string | null;
  createdAt: number;
  updatedAt: number;
}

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
