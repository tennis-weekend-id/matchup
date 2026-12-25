import { DurableObject } from 'cloudflare:workers';
import {
  WS_CLOSE_PASSWORD_REQUIRED,
  applyVirtualAction,
  createInitialVirtualRoomState,
  handleTimerExpired,
  hasPendingBotAction,
  projectRoomStateForClient,
  stepNextBotAction,
  updateClientPresence,
  type CreateVirtualRoomWorkerPayload,
  type VirtualChatMessage,
  type VirtualClientAction,
  type VirtualRoomServerState,
  type VirtualServerMessage,
} from '../../../src/lib/mahjong/virtual';
import {
  addUnlockedUid,
  checkUnlockRateLimit,
  clearFailedUnlocks,
  createRoomAccessRecord,
  isUidAuthorizedForRoom,
  recordFailedUnlock,
  validateRoomPassword,
  verifyRoomPassword,
  type RoomAccessRecord,
  type UnlockAttemptWindow,
} from './roomAccess';

interface WsClientAttachment {
  uid: string;
  displayName: string;
}

const ROOM_STORAGE_KEY = 'room_state_v1';
const ROOM_CHAT_KEY = 'room_chat_v1';
const ROOM_ACCESS_KEY = 'room_access_v1';
const MAX_CHAT_MESSAGES = 60;
const MAX_CHAT_LENGTH = 240;
const ALLOWED_EMOTES = new Set(['👍', '🔥', '😂', '😱', '👏', '🀄', '🙏', '💀']);

export class MahjongRoomDO extends DurableObject {
  private roomState: VirtualRoomServerState | null = null;
  private chatMessages: VirtualChatMessage[] | null = null;
  private roomAccess: RoomAccessRecord | null | undefined = undefined;
  private failedUnlocks = new Map<string, UnlockAttemptWindow>();

  private async loadState(): Promise<VirtualRoomServerState | null> {
    if (this.roomState) return this.roomState;
    const stored =
      await this.ctx.storage.get<VirtualRoomServerState>(ROOM_STORAGE_KEY);
    if (stored) {
      this.roomState = stored;
    }
    return this.roomState;
  }

  private async loadChatMessages(): Promise<VirtualChatMessage[]> {
    if (this.chatMessages) return this.chatMessages;
    const stored =
      await this.ctx.storage.get<VirtualChatMessage[]>(ROOM_CHAT_KEY);
    this.chatMessages = Array.isArray(stored) ? stored : [];
    return this.chatMessages;
  }

  private async clearChatMessages(): Promise<void> {
    this.chatMessages = [];
    await this.ctx.storage.delete(ROOM_CHAT_KEY);
  }

  private async loadAccess(): Promise<RoomAccessRecord | null> {
    if (this.roomAccess !== undefined) return this.roomAccess;
    const stored =
      await this.ctx.storage.get<RoomAccessRecord>(ROOM_ACCESS_KEY);
    this.roomAccess = stored ?? null;
    return this.roomAccess;
  }

  private async saveAccess(access: RoomAccessRecord): Promise<void> {
    this.roomAccess = access;
    await this.ctx.storage.put(ROOM_ACCESS_KEY, access);
  }

  private async saveStateAndSchedule(
    state: VirtualRoomServerState
  ): Promise<void> {
    this.roomState = state;
    await this.ctx.storage.put(ROOM_STORAGE_KEY, state);

    const now = Date.now();
    const timerAlarmAt =
      state.status === 'countdown'
        ? state.countdownEndsAt
        : state.status === 'playing' && !state.timerPaused
        ? state.phaseDeadlineAt
        : null;

    const botAlarmAt = hasPendingBotAction(state)
      ? now +
        (state.turnPhase === 'claim_window' ||
        state.turnPhase === 'rob_kong_window'
          ? 550
          : 850)
      : null;

    let nextAlarmAt: number | null = null;
    if (timerAlarmAt && botAlarmAt) {
      nextAlarmAt = Math.min(timerAlarmAt, botAlarmAt);
    } else {
      nextAlarmAt = timerAlarmAt ?? botAlarmAt;
    }

    if (nextAlarmAt && nextAlarmAt > 0) {
      await this.ctx.storage.setAlarm(nextAlarmAt);
    } else {
      await this.ctx.storage.deleteAlarm();
    }
  }

  private sendToSocket(ws: WebSocket, msg: VirtualServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // Socket already closed
    }
  }

  private broadcastState(state: VirtualRoomServerState): void {
    const sockets = this.ctx.getWebSockets();
    for (const ws of sockets) {
      const att = ws.deserializeAttachment() as WsClientAttachment | null;
      if (!att?.uid) continue;
      const view = projectRoomStateForClient(state, att.uid);
      this.sendToSocket(ws, { type: 'state', state: view });
    }
  }

  private broadcastMessage(msg: VirtualServerMessage): void {
    const raw = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(raw);
      } catch {
        // Ignore closed socket
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Initialize room via internal POST /init
    if (request.method === 'POST' && url.pathname === '/init') {
      const body = (await request.json()) as CreateVirtualRoomWorkerPayload & {
        hostId: string;
      };
      const existing = await this.loadState();
      if (existing) {
        return new Response(
          JSON.stringify({ ok: true, alreadyExists: true, roomId: existing.roomId }),
          { headers: { 'Content-Type': 'application/json' } }
        );
      }

      const isPrivate = Boolean(body.isPrivate);
      let accessRecord: RoomAccessRecord | null = null;
      if (isPrivate) {
        const pwCheck = validateRoomPassword(body.password);
        if (!pwCheck.ok) {
          return new Response(JSON.stringify({ error: pwCheck.error }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        accessRecord = await createRoomAccessRecord(body.hostId, pwCheck.password);
      }

      const initial = createInitialVirtualRoomState({
        roomId: body.roomId,
        roomCode: body.roomCode,
        title: body.title,
        isPrivate,
        meetId: body.meetId ?? null,
        tableId: body.tableId || 'table-1',
        hostId: body.hostId,
        hostName: body.hostName || 'Host',
        config: body.config,
        spectatorOpenHands: Boolean(body.spectatorOpenHands),
        turnTimeLimitSec: body.turnTimeLimitSec ?? 30,
        autoSitHost: body.autoSitHost !== false,
      });

      if (accessRecord) {
        await this.saveAccess(accessRecord);
      }
      await this.saveStateAndSchedule(initial);
      return new Response(
        JSON.stringify({ ok: true, roomId: initial.roomId }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Verify private room password via internal POST /unlock
    if (request.method === 'POST' && url.pathname === '/unlock') {
      const uid = request.headers.get('X-Auth-Uid') ?? '';
      if (!uid) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const state = await this.loadState();
      if (!state) {
        return new Response(
          JSON.stringify({ error: 'Virtual Mahjong room not found.' }),
          {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }

      const access = await this.loadAccess();
      if (isUidAuthorizedForRoom(state, access, uid)) {
        return new Response(JSON.stringify({ ok: true, unlocked: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const limit = checkUnlockRateLimit(this.failedUnlocks, uid);
      if (!limit.allowed) {
        return new Response(
          JSON.stringify({
            error: `Too many incorrect attempts. Try again in ${limit.retryAfterSec}s.`,
            code: 'RATE_LIMITED',
          }),
          {
            status: 429,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }

      let body: { password?: string };
      try {
        body = (await request.json()) as { password?: string };
      } catch {
        return new Response(JSON.stringify({ error: 'Invalid JSON body.' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const candidate = typeof body.password === 'string' ? body.password : '';
      const matched = access ? await verifyRoomPassword(access, candidate) : false;
      if (!matched || !access) {
        recordFailedUnlock(this.failedUnlocks, uid);
        return new Response(
          JSON.stringify({
            error: 'Incorrect room password.',
            code: 'INVALID_PASSWORD',
          }),
          {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }

      clearFailedUnlocks(this.failedUnlocks, uid);
      await this.saveAccess(addUnlockedUid(access, uid));
      return new Response(JSON.stringify({ ok: true, unlocked: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Close / cancel room via internal POST /close
    if (request.method === 'POST' && url.pathname === '/close') {
      const uid = request.headers.get('X-Auth-Uid') ?? '';
      if (!uid) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const state = await this.loadState();
      if (!state) {
        return new Response(JSON.stringify({ ok: true, alreadyClosed: true }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (state.status === 'ended') {
        return new Response(JSON.stringify({ ok: true, alreadyClosed: true }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const res = applyVirtualAction(
        state,
        { uid, displayName: state.hostName },
        { type: 'end_session' },
        Date.now()
      );
      if (res.error) {
        return new Response(JSON.stringify({ error: res.error }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      await this.saveStateAndSchedule(res.state);
      await this.clearChatMessages();
      this.broadcastState(res.state);
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // WebSocket upgrade via internal GET /ws
    if (request.headers.get('Upgrade') === 'websocket') {
      const uid = request.headers.get('X-Auth-Uid') ?? '';
      const displayName = decodeURIComponent(
        request.headers.get('X-Auth-Name') ?? 'Player'
      ).slice(0, 48);

      if (!uid) {
        return new Response('Missing authenticated user.', { status: 401 });
      }

      const state = await this.loadState();
      if (!state) {
        return new Response('Virtual Mahjong room not found.', { status: 404 });
      }

      const access = await this.loadAccess();
      if (!isUidAuthorizedForRoom(state, access, uid)) {
        const pair = new WebSocketPair();
        const [client, server] = Object.values(pair);
        server.accept();
        server.close(WS_CLOSE_PASSWORD_REQUIRED, 'PASSWORD_REQUIRED');
        return new Response(null, { status: 101, webSocket: client });
      }

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);

      // Accept with Hibernation API (0 idle compute duration cost!)
      this.ctx.acceptWebSocket(server);
      const attachment: WsClientAttachment = { uid, displayName };
      server.serializeAttachment(attachment);

      const { state: updated } = updateClientPresence(
        state,
        { uid, displayName },
        true,
        Date.now()
      );
      await this.saveStateAndSchedule(updated);
      this.broadcastState(updated);

      // Send ephemeral session chat history to the newly connected socket
      if (updated.status !== 'ended') {
        const history = await this.loadChatMessages();
        if (history.length > 0) {
          this.sendToSocket(server, {
            type: 'chat_history',
            messages: history,
          });
        }
      }

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not found', { status: 404 });
  }

  async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer
  ): Promise<void> {
    if (typeof message !== 'string') return;
    const att = ws.deserializeAttachment() as WsClientAttachment | null;
    if (!att?.uid) return;

    let action: VirtualClientAction;
    try {
      action = JSON.parse(message) as VirtualClientAction;
    } catch {
      this.sendToSocket(ws, { type: 'error', message: 'Malformed JSON action.' });
      return;
    }

    if (action.type === 'ping') {
      this.sendToSocket(ws, { type: 'pong', serverTime: Date.now() });
      return;
    }

    const state = await this.loadState();
    if (!state) {
      this.sendToSocket(ws, { type: 'error', message: 'Room no longer exists.' });
      return;
    }

    if (action.type === 'emote') {
      if (!ALLOWED_EMOTES.has(action.emoji)) return;
      const seat = state.seats.find((s) => s.player?.uid === att.uid);
      this.broadcastMessage({
        type: 'emote',
        emote: {
          uid: att.uid,
          displayName: att.displayName,
          seatIndex: seat ? seat.seatIndex : null,
          emoji: action.emoji,
          sentAt: Date.now(),
        },
      });
      return;
    }

    if (action.type === 'chat') {
      if (state.status === 'ended') return;
      const cleaned =
        typeof action.text === 'string'
          ? action.text.replace(/\s+/g, ' ').trim().slice(0, MAX_CHAT_LENGTH)
          : '';
      if (!cleaned) return;

      const seat = state.seats.find((s) => s.player?.uid === att.uid);
      const now = Date.now();
      const chatMsg: VirtualChatMessage = {
        id: `${now}_${Math.random().toString(36).slice(2, 8)}`,
        uid: att.uid,
        displayName: att.displayName,
        seatIndex: seat ? seat.seatIndex : null,
        text: cleaned,
        sentAt: now,
      };
      const existing = await this.loadChatMessages();
      const nextHistory = [...existing.slice(-(MAX_CHAT_MESSAGES - 1)), chatMsg];
      this.chatMessages = nextHistory;
      await this.ctx.storage.put(ROOM_CHAT_KEY, nextHistory);
      this.broadcastMessage({ type: 'chat', message: chatMsg });
      return;
    }

    const result = applyVirtualAction(
      state,
      { uid: att.uid, displayName: att.displayName },
      action,
      Date.now()
    );

    if (result.error) {
      this.sendToSocket(ws, { type: 'error', message: result.error });
      return;
    }

    if (result.state !== state) {
      await this.saveStateAndSchedule(result.state);
      if (result.state.status === 'ended') {
        await this.clearChatMessages();
      }
      this.broadcastState(result.state);
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.handleSocketDisconnect(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.handleSocketDisconnect(ws);
  }

  private async handleSocketDisconnect(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as WsClientAttachment | null;
    if (!att?.uid) return;

    // Check if the same UID still has another open socket (e.g., tab refresh)
    const remainingForUid = this.ctx
      .getWebSockets()
      .filter((s) => {
        if (s === ws) return false;
        const other = s.deserializeAttachment() as WsClientAttachment | null;
        return other?.uid === att.uid;
      });
    if (remainingForUid.length > 0) return;

    const state = await this.loadState();
    if (!state) return;

    const { state: updated } = updateClientPresence(
      state,
      { uid: att.uid, displayName: att.displayName },
      false,
      Date.now()
    );
    await this.saveStateAndSchedule(updated);
    this.broadcastState(updated);
  }

  async alarm(): Promise<void> {
    const state = await this.loadState();
    if (!state) return;

    const now = Date.now();
    if (state.status === 'countdown') {
      const res = handleTimerExpired(state, now);
      if (res.state !== state) {
        await this.saveStateAndSchedule(res.state);
        this.broadcastState(res.state);
      }
      return;
    }

    if (hasPendingBotAction(state)) {
      const botRes = stepNextBotAction(state, now);
      if (botRes.state !== state) {
        await this.saveStateAndSchedule(botRes.state);
        this.broadcastState(botRes.state);
        return;
      }
    }

    if (
      state.status === 'playing' &&
      !state.timerPaused &&
      state.phaseDeadlineAt &&
      now >= state.phaseDeadlineAt
    ) {
      const res = handleTimerExpired(state, now);
      if (res.state !== state) {
        await this.saveStateAndSchedule(res.state);
        this.broadcastState(res.state);
      }
      return;
    }

    await this.saveStateAndSchedule(state);
  }
}
