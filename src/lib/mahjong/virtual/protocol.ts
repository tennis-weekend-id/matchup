import type {
  MahjongConfig,
  MahjongSeatIndex,
  MahjongTileCode,
  VirtualClaimType,
  VirtualClientViewState,
} from '../../../types';

export type VirtualClientAction =
  | { type: 'ping' }
  | { type: 'sit'; seatIndex: MahjongSeatIndex }
  | { type: 'leave_seat' }
  | { type: 'add_bot'; seatIndex?: MahjongSeatIndex }
  | { type: 'remove_bot'; seatIndex: MahjongSeatIndex }
  | { type: 'take_over_bot'; seatIndex: MahjongSeatIndex; targetUid?: string }
  | { type: 'fill_bots' }
  | { type: 'toggle_ready'; ready?: boolean }
  | { type: 'shuffle_seats' }
  | { type: 'update_config'; config: MahjongConfig }
  | { type: 'set_spectator_open_hands'; openHands: boolean }
  | { type: 'set_turn_timer'; seconds: number }
  | { type: 'toggle_pause_timer' }
  | { type: 'start_game' }
  | { type: 'discard'; tileUid: number }
  | { type: 'self_draw_hu' }
  | { type: 'concealed_kong'; tileCode: MahjongTileCode }
  | { type: 'added_kong'; tileCode: MahjongTileCode }
  | {
      type: 'claim';
      claimType: VirtualClaimType;
      chowTileUids?: [number, number];
    }
  | { type: 'ready_next_hand' }
  | { type: 'return_to_lobby'; resetSession?: boolean }
  | { type: 'end_session' }
  | { type: 'reopen_lobby'; detachMeet?: boolean }
  | { type: 'set_meet_id'; meetId: string | null }
  | { type: 'emote'; emoji: string }
  | { type: 'chat'; text: string };

export interface VirtualEmoteEvent {
  uid: string;
  displayName: string;
  seatIndex: MahjongSeatIndex | null;
  emoji: string;
  sentAt: number;
}

export interface VirtualChatMessage {
  id: string;
  uid: string;
  displayName: string;
  seatIndex: MahjongSeatIndex | null;
  text: string;
  sentAt: number;
}

export type VirtualServerMessage =
  | { type: 'pong'; serverTime: number }
  | { type: 'state'; state: VirtualClientViewState }
  | { type: 'error'; message: string; code?: string }
  | { type: 'emote'; emote: VirtualEmoteEvent }
  | { type: 'chat'; message: VirtualChatMessage }
  | { type: 'chat_history'; messages: VirtualChatMessage[] };

export const ROOM_PASSWORD_MIN_LENGTH = 4;
export const ROOM_PASSWORD_MAX_LENGTH = 32;
export const WS_CLOSE_PASSWORD_REQUIRED = 4403;

export interface CreateVirtualRoomWorkerPayload {
  roomId: string;
  roomCode: string;
  title: string;
  isPrivate?: boolean;
  password?: string;
  meetId: string | null;
  tableId: string;
  hostName: string;
  config: MahjongConfig;
  spectatorOpenHands: boolean;
  turnTimeLimitSec: number;
  autoSitHost?: boolean;
}
