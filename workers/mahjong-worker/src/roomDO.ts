import { DurableObject } from 'cloudflare:workers';
import {
  applyVirtualAction,
  createInitialVirtualRoomState,
  handleTimerExpired,
  hasPendingBotAction,
  projectRoomStateForClient,
  stepNextBotAction,
  updateClientPresence,
  type CreateVirtualRoomWorkerPayload,
  type VirtualClientAction,
  type VirtualRoomServerState,
  type VirtualServerMessage,
} from '../../../src/lib/mahjong/virtual';

interface WsClientAttachment {
  uid: string;
  displayName: string;
}

const ROOM_STORAGE_KEY = 'room_state_v1';
const ALLOWED_EMOTES = new Set(['👍', '🔥', '😂', '😱', '👏', '🀄', '🙏', '💀']);

export class MahjongRoomDO extends DurableObject {
  private roomState: VirtualRoomServerState | null = null;

  private async loadState(): Promise<VirtualRoomServerState | null> {
    if (this.roomState) return this.roomState;
    const stored =
      await this.ctx.storage.get<VirtualRoomServerState>(ROOM_STORAGE_KEY);
    if (stored) {
      this.roomState = stored;
    }
    return this.roomState;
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

      const initial = createInitialVirtualRoomState({
        roomId: body.roomId,
        roomCode: body.roomCode,
        title: body.title,
        meetId: body.meetId ?? null,
        tableId: body.tableId || 'table-1',
        hostId: body.hostId,
        hostName: body.hostName || 'Host',
        config: body.config,
        spectatorOpenHands: Boolean(body.spectatorOpenHands),
        turnTimeLimitSec: body.turnTimeLimitSec ?? 30,
        autoSitHost: body.autoSitHost !== false,
      });

      await this.saveStateAndSchedule(initial);
      return new Response(
        JSON.stringify({ ok: true, roomId: initial.roomId }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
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
