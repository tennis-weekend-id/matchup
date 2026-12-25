import { verifyFirebaseIdToken } from './firebaseAuth';
import { validateRoomPassword } from './roomAccess';
import { MahjongRoomDO } from './roomDO';
import type { CreateVirtualRoomWorkerPayload } from '../../../src/lib/mahjong/virtual';

export { MahjongRoomDO };

export interface Env {
  MAHJONG_ROOMS: DurableObjectNamespace;
  FIREBASE_PROJECT_ID: string;
  ALLOWED_ORIGINS: string;
}

function getCorsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin') ?? '';
  const allowedList = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const allowOrigin =
    allowedList.length === 0 || allowedList.includes(origin)
      ? origin || '*'
      : allowedList[0];

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(
  data: unknown,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders },
  });
}

function extractBearerToken(request: Request): string {
  const authHeader = request.headers.get('Authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = getCorsHeaders(request, env);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'GET' && pathname === '/health') {
      return jsonResponse({ ok: true, service: 'matchup-mahjong' }, 200, cors);
    }

    // POST /rooms — Initialize a Durable Object room
    if (request.method === 'POST' && pathname === '/rooms') {
      const token = extractBearerToken(request);
      let user;
      try {
        user = await verifyFirebaseIdToken(token, env.FIREBASE_PROJECT_ID);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Unauthorized' },
          401,
          cors
        );
      }

      let body: CreateVirtualRoomWorkerPayload;
      try {
        body = (await request.json()) as CreateVirtualRoomWorkerPayload;
      } catch {
        return jsonResponse({ error: 'Invalid JSON body.' }, 400, cors);
      }

      if (!body.roomId || !/^[a-zA-Z0-9_-]{4,64}$/.test(body.roomId)) {
        return jsonResponse({ error: 'Invalid roomId.' }, 400, cors);
      }

      if (body.isPrivate) {
        const pwCheck = validateRoomPassword(body.password);
        if (!pwCheck.ok) {
          return jsonResponse({ error: pwCheck.error }, 400, cors);
        }
      }

      const id = env.MAHJONG_ROOMS.idFromName(body.roomId);
      const stub = env.MAHJONG_ROOMS.get(id);
      const doRes = await stub.fetch('https://mahjong-room/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, hostId: user.uid }),
      });

      const data = await doRes.json().catch(() => ({ ok: doRes.ok }));
      return jsonResponse(data, doRes.status, cors);
    }

    // POST /rooms/:roomId/unlock — Verify password for a private room
    const unlockMatch = pathname.match(/^\/rooms\/([a-zA-Z0-9_-]{4,64})\/unlock$/);
    if (request.method === 'POST' && unlockMatch) {
      const token = extractBearerToken(request);
      let user;
      try {
        user = await verifyFirebaseIdToken(token, env.FIREBASE_PROJECT_ID);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Unauthorized' },
          401,
          cors
        );
      }

      let body: { password?: unknown };
      try {
        body = (await request.json()) as { password?: unknown };
      } catch {
        return jsonResponse({ error: 'Invalid JSON body.' }, 400, cors);
      }

      const roomId = unlockMatch[1];
      const id = env.MAHJONG_ROOMS.idFromName(roomId);
      const stub = env.MAHJONG_ROOMS.get(id);
      const doRes = await stub.fetch('https://mahjong-room/unlock', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Auth-Uid': user.uid,
        },
        body: JSON.stringify({
          password: typeof body.password === 'string' ? body.password : '',
        }),
      });
      const data = await doRes.json().catch(() => ({ ok: doRes.ok }));
      return jsonResponse(data, doRes.status, cors);
    }

    // POST /rooms/:roomId/close — Host closes/cancels a room
    const closeMatch = pathname.match(/^\/rooms\/([a-zA-Z0-9_-]{4,64})\/close$/);
    if (request.method === 'POST' && closeMatch) {
      const token = extractBearerToken(request);
      let user;
      try {
        user = await verifyFirebaseIdToken(token, env.FIREBASE_PROJECT_ID);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Unauthorized' },
          401,
          cors
        );
      }

      const roomId = closeMatch[1];
      const id = env.MAHJONG_ROOMS.idFromName(roomId);
      const stub = env.MAHJONG_ROOMS.get(id);
      const doRes = await stub.fetch('https://mahjong-room/close', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Auth-Uid': user.uid,
        },
      });
      const data = await doRes.json().catch(() => ({ ok: doRes.ok }));
      return jsonResponse(data, doRes.status, cors);
    }

    // GET /rooms/:roomId/ws — Authenticated WebSocket upgrade
    const wsMatch = pathname.match(/^\/rooms\/([a-zA-Z0-9_-]{4,64})\/ws$/);
    if (request.method === 'GET' && wsMatch) {
      if (request.headers.get('Upgrade') !== 'websocket') {
        return jsonResponse({ error: 'Expected WebSocket upgrade.' }, 426, cors);
      }

      const token = url.searchParams.get('token') ?? '';
      const nameParam = url.searchParams.get('name') ?? 'Player';

      let user;
      try {
        user = await verifyFirebaseIdToken(token, env.FIREBASE_PROJECT_ID);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Unauthorized' },
          401,
          cors
        );
      }

      const roomId = wsMatch[1];
      const id = env.MAHJONG_ROOMS.idFromName(roomId);
      const stub = env.MAHJONG_ROOMS.get(id);

      const forwardHeaders = new Headers(request.headers);
      forwardHeaders.set('X-Auth-Uid', user.uid);
      forwardHeaders.set('X-Auth-Name', encodeURIComponent(nameParam.slice(0, 48)));

      return stub.fetch('https://mahjong-room/ws', {
        method: 'GET',
        headers: forwardHeaders,
      });
    }

    return jsonResponse({ error: 'Route not found.' }, 404, cors);
  },
};
