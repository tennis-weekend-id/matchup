import {
  buildDispatchJobs,
  parsePrefs,
  selectDueReminders,
  type DispatchJob,
  type MeetScheduleSnapshot,
  type PushEventPayload,
  type ScheduledMeetRow,
} from './events';
import { verifyFirebaseIdToken } from './firebaseAuth';
import { sendWebPush, type VapidConfig, type WebPushMessage } from './webPush';

export interface Env {
  DB: D1Database;
  FIREBASE_PROJECT_ID: string;
  ALLOWED_ORIGINS: string;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT: string;
}

interface SubscriptionRow {
  endpoint: string;
  uid: string;
  p256dh: string;
  auth: string;
  prefs_json: string;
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
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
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
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders,
    },
  });
}

function getVapidConfig(env: Env): VapidConfig {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) {
    throw new Error('VAPID secrets are not configured on this Worker.');
  }
  return {
    publicKey: env.VAPID_PUBLIC_KEY.trim(),
    privateKey: env.VAPID_PRIVATE_KEY.trim(),
    subject: env.VAPID_SUBJECT.trim(),
  };
}

async function upsertScheduledMeet(
  db: D1Database,
  meet: MeetScheduleSnapshot
): Promise<void> {
  const now = Date.now();
  const existing = await db
    .prepare('SELECT starts_at_ms FROM scheduled_meets WHERE meet_id = ?')
    .bind(meet.meetId)
    .first<{ starts_at_ms: number }>();

  const resetReminders =
    !existing || existing.starts_at_ms !== meet.startsAtMs;

  if (resetReminders) {
    await db
      .prepare(
        `INSERT INTO scheduled_meets (
          meet_id, title, club_name, sport, date_str, start_hour, duration_hours,
          starts_at_ms, status, host_id, participant_uids_json, reminded_24h, reminded_1h, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
        ON CONFLICT(meet_id) DO UPDATE SET
          title = excluded.title,
          club_name = excluded.club_name,
          sport = excluded.sport,
          date_str = excluded.date_str,
          start_hour = excluded.start_hour,
          duration_hours = excluded.duration_hours,
          starts_at_ms = excluded.starts_at_ms,
          status = excluded.status,
          host_id = excluded.host_id,
          participant_uids_json = excluded.participant_uids_json,
          reminded_24h = 0,
          reminded_1h = 0,
          updated_at = excluded.updated_at`
      )
      .bind(
        meet.meetId,
        meet.title.slice(0, 140),
        meet.clubName.slice(0, 140),
        meet.sport,
        meet.date,
        meet.startHour,
        meet.durationHours,
        meet.startsAtMs,
        meet.status,
        meet.hostId,
        JSON.stringify(meet.participantUids),
        now
      )
      .run();
  } else {
    await db
      .prepare(
        `UPDATE scheduled_meets
         SET title = ?, club_name = ?, sport = ?, date_str = ?, start_hour = ?,
             duration_hours = ?, status = ?, host_id = ?, participant_uids_json = ?, updated_at = ?
         WHERE meet_id = ?`
      )
      .bind(
        meet.title.slice(0, 140),
        meet.clubName.slice(0, 140),
        meet.sport,
        meet.date,
        meet.startHour,
        meet.durationHours,
        meet.status,
        meet.hostId,
        JSON.stringify(meet.participantUids),
        now,
        meet.meetId
      )
      .run();
  }
}

async function fetchSubscriptionsForUids(
  db: D1Database,
  uids: readonly string[]
): Promise<SubscriptionRow[]> {
  if (uids.length === 0) return [];
  const results: SubscriptionRow[] = [];
  // Chunk queries to stay comfortably under D1 bind-parameter limits
  const chunkSize = 50;
  for (let i = 0; i < uids.length; i += chunkSize) {
    const chunk = uids.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(',');
    const { results: rows } = await db
      .prepare(
        `SELECT endpoint, uid, p256dh, auth, prefs_json
         FROM push_subscriptions
         WHERE uid IN (${placeholders})`
      )
      .bind(...chunk)
      .all<SubscriptionRow>();
    results.push(...rows);
  }
  return results;
}

async function deliverToSubscriptions(
  db: D1Database,
  subs: readonly SubscriptionRow[],
  message: WebPushMessage,
  vapid: VapidConfig,
  options?: { urgency?: 'very-low' | 'low' | 'normal' | 'high'; topic?: string }
): Promise<{ sent: number; pruned: number }> {
  let sent = 0;
  const staleEndpoints: string[] = [];

  await Promise.all(
    subs.map(async (sub) => {
      try {
        const res = await sendWebPush(sub, message, vapid, options);
        if (res.ok) {
          sent += 1;
        } else if (res.gone) {
          staleEndpoints.push(sub.endpoint);
        }
      } catch {
        // Ignore single-endpoint transient failures
      }
    })
  );

  for (const endpoint of staleEndpoints) {
    await db
      .prepare('DELETE FROM push_subscriptions WHERE endpoint = ?')
      .bind(endpoint)
      .run()
      .catch(() => {});
  }

  return { sent, pruned: staleEndpoints.length };
}

async function executeDispatchJob(
  env: Env,
  job: DispatchJob,
  vapid: VapidConfig
): Promise<{ sent: number; pruned: number }> {
  let candidates: SubscriptionRow[];
  if (job.broadcast) {
    const { results } = await env.DB.prepare(
      'SELECT endpoint, uid, p256dh, auth, prefs_json FROM push_subscriptions'
    ).all<SubscriptionRow>();
    candidates = results;
  } else {
    candidates = await fetchSubscriptionsForUids(env.DB, job.recipientUids);
  }

  const eligible = candidates.filter((sub) => {
    if (job.excludeUid && sub.uid === job.excludeUid) return false;
    const prefs = parsePrefs(sub.prefs_json);
    return prefs[job.category];
  });

  if (eligible.length === 0) {
    return { sent: 0, pruned: 0 };
  }

  return deliverToSubscriptions(env.DB, eligible, job.message, vapid, {
    urgency: job.urgency,
    topic: job.topic,
  });
}

async function authenticateRequest(request: Request, env: Env) {
  const authHeader = request.headers.get('Authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    throw new Error('Missing Authorization Bearer token.');
  }
  return verifyFirebaseIdToken(match[1].trim(), env.FIREBASE_PROJECT_ID);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const corsHeaders = getCorsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/health') {
      return jsonResponse({ ok: true, service: 'matchup-push' }, 200, corsHeaders);
    }

    let authedUser;
    try {
      authedUser = await authenticateRequest(request, env);
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Unauthorized' },
        401,
        corsHeaders
      );
    }

    try {
      if (request.method === 'POST' && url.pathname === '/api/subscriptions') {
        const body = (await request.json()) as {
          endpoint?: string;
          keys?: { p256dh?: string; auth?: string };
          prefs?: unknown;
          userAgent?: string;
        };

        if (
          !body.endpoint ||
          !body.keys?.p256dh ||
          !body.keys?.auth ||
          !body.endpoint.startsWith('https://')
        ) {
          return jsonResponse(
            { error: 'Invalid push subscription payload.' },
            400,
            corsHeaders
          );
        }

        const now = Date.now();
        const prefsJson = JSON.stringify(parsePrefs(body.prefs));
        await env.DB.prepare(
          `INSERT INTO push_subscriptions (
            endpoint, uid, p256dh, auth, prefs_json, user_agent, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(endpoint) DO UPDATE SET
            uid = excluded.uid,
            p256dh = excluded.p256dh,
            auth = excluded.auth,
            prefs_json = excluded.prefs_json,
            user_agent = excluded.user_agent,
            updated_at = excluded.updated_at`
        )
          .bind(
            body.endpoint,
            authedUser.uid,
            body.keys.p256dh,
            body.keys.auth,
            prefsJson,
            (body.userAgent ?? '').slice(0, 200),
            now,
            now
          )
          .run();

        return jsonResponse({ ok: true }, 200, corsHeaders);
      }

      if (
        request.method === 'PATCH' &&
        url.pathname === '/api/subscriptions/prefs'
      ) {
        const body = (await request.json()) as { prefs?: unknown };
        const prefsJson = JSON.stringify(parsePrefs(body.prefs));
        await env.DB.prepare(
          'UPDATE push_subscriptions SET prefs_json = ?, updated_at = ? WHERE uid = ?'
        )
          .bind(prefsJson, Date.now(), authedUser.uid)
          .run();
        return jsonResponse({ ok: true }, 200, corsHeaders);
      }

      if (request.method === 'DELETE' && url.pathname === '/api/subscriptions') {
        const body = (await request.json()) as { endpoint?: string };
        if (!body.endpoint) {
          return jsonResponse({ error: 'Missing endpoint.' }, 400, corsHeaders);
        }
        await env.DB.prepare(
          'DELETE FROM push_subscriptions WHERE endpoint = ? AND uid = ?'
        )
          .bind(body.endpoint, authedUser.uid)
          .run();
        return jsonResponse({ ok: true }, 200, corsHeaders);
      }

      if (request.method === 'POST' && url.pathname === '/api/test') {
        const vapid = getVapidConfig(env);
        const subs = await fetchSubscriptionsForUids(env.DB, [authedUser.uid]);
        const result = await deliverToSubscriptions(
          env.DB,
          subs,
          {
            title: 'MatchUp Push Active',
            body: 'Your PWA push notifications are working!',
            url: '#/profile',
            tag: 'matchup-test',
          },
          vapid,
          { urgency: 'high' }
        );
        return jsonResponse({ ok: true, ...result }, 200, corsHeaders);
      }

      if (request.method === 'POST' && url.pathname === '/api/events') {
        const event = (await request.json()) as PushEventPayload;
        if (!event || typeof event.type !== 'string') {
          return jsonResponse({ error: 'Invalid event payload.' }, 400, corsHeaders);
        }

        // Sync scheduled_meets table for reminder cron
        if (
          event.type === 'meet_created' ||
          event.type === 'meet_updated' ||
          event.type === 'roster_changed' ||
          event.type === 'waitlist_promoted'
        ) {
          await upsertScheduledMeet(env.DB, event.meet);
        } else if (event.type === 'meet_cancelled') {
          await env.DB.prepare('DELETE FROM scheduled_meets WHERE meet_id = ?')
            .bind(event.meetId)
            .run();
        }

        const jobs = buildDispatchJobs(event, authedUser.uid);
        if (jobs.length === 0) {
          return jsonResponse({ ok: true, sent: 0 }, 200, corsHeaders);
        }

        const vapid = getVapidConfig(env);
        let totalSent = 0;
        let totalPruned = 0;
        for (const job of jobs) {
          const res = await executeDispatchJob(env, job, vapid);
          totalSent += res.sent;
          totalPruned += res.pruned;
        }

        return jsonResponse(
          { ok: true, sent: totalSent, pruned: totalPruned },
          200,
          corsHeaders
        );
      }

      return jsonResponse({ error: 'Not found' }, 404, corsHeaders);
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Internal server error' },
        500,
        corsHeaders
      );
    }
  },

  async scheduled(
    _controller: ScheduledController,
    env: Env,
    _ctx: ExecutionContext
  ): Promise<void> {
    const nowMs = Date.now();
    const vapid = getVapidConfig(env);

    const { results: upcomingRows } = await env.DB.prepare(
      `SELECT meet_id, title, club_name, sport, date_str, start_hour, duration_hours,
              starts_at_ms, status, host_id, participant_uids_json, reminded_24h, reminded_1h
       FROM scheduled_meets
       WHERE status = 'upcoming'
         AND starts_at_ms > ?
         AND starts_at_ms <= ?`
    )
      .bind(nowMs, nowMs + 25 * 60 * 60 * 1000)
      .all<ScheduledMeetRow>();

    const dueReminders = selectDueReminders(upcomingRows, nowMs);

    for (const rem of dueReminders) {
      const subs = await fetchSubscriptionsForUids(env.DB, rem.recipientUids);
      const eligible = subs.filter((s) => parsePrefs(s.prefs_json).meetReminders);

      if (eligible.length > 0) {
        await deliverToSubscriptions(env.DB, eligible, rem.message, vapid, {
          urgency: rem.kind === '1h' ? 'high' : 'normal',
        });
      }

      const column = rem.kind === '1h' ? 'reminded_1h' : 'reminded_24h';
      await env.DB.prepare(
        `UPDATE scheduled_meets SET ${column} = 1, updated_at = ? WHERE meet_id = ?`
      )
        .bind(nowMs, rem.meetId)
        .run();
    }

    // Prune past/completed meets older than 7 days
    const sevenDaysAgo = nowMs - 7 * 24 * 60 * 60 * 1000;
    await env.DB.prepare('DELETE FROM scheduled_meets WHERE starts_at_ms < ?')
      .bind(sevenDaysAgo)
      .run();
  },
};
