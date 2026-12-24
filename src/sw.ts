/// <reference lib="webworker" />
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

registerRoute(
  /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\/.*/i,
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
    ],
  })
);

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});

interface IncomingPushPayload {
  title?: string;
  body?: string;
  tag?: string;
  url?: string;
  badgeCount?: number;
  data?: Record<string, unknown>;
}

function parsePushPayload(event: PushEvent): IncomingPushPayload {
  if (!event.data) return {};
  try {
    const parsed = event.data.json() as unknown;
    if (parsed && typeof parsed === 'object') {
      return parsed as IncomingPushPayload;
    }
  } catch {
    const text = event.data.text();
    if (text) {
      return { body: text };
    }
  }
  return {};
}

function resolveNotificationUrl(rawUrl?: string): string {
  const scope = self.registration.scope;
  if (!rawUrl || !rawUrl.trim()) {
    return scope;
  }
  const trimmed = rawUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('#')) {
    return `${scope}${trimmed}`;
  }
  return new URL(trimmed.replace(/^\/+/, './'), scope).toString();
}

self.addEventListener('push', (event) => {
  const payload = parsePushPayload(event);
  const title = payload.title?.trim() || 'MatchUp by Tennis Weekend';
  const body = payload.body?.trim() || 'You have a new update in MatchUp.';
  const tag = payload.tag?.trim() || undefined;
  const targetUrl = resolveNotificationUrl(payload.url);
  const iconUrl = new URL('./icons/icon-192.png', self.registration.scope).toString();
  const badgeUrl = new URL('./icons/notification-badge.png', self.registration.scope).toString();

  const notificationOptions: NotificationOptions & { renotify?: boolean } = {
    body,
    icon: iconUrl,
    badge: badgeUrl,
    tag,
    ...(tag ? { renotify: true } : {}),
    data: {
      ...(payload.data ?? {}),
      url: targetUrl,
      rawUrl: payload.url ?? '',
    },
  };

  event.waitUntil(
    (async () => {
      // Suppress OS push banner for live Virtual Mahjong room chat if that exact room is focused on screen
      if (tag?.startsWith('vchat-')) {
        const roomHash = `#/mahjong/rooms/${tag.slice('vchat-'.length)}`;
        const windowClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        const isViewingRoom = windowClients.some(
          (client) =>
            client.visibilityState === 'visible' &&
            client.focused &&
            client.url.includes(roomHash)
        );
        if (isViewingRoom) {
          return;
        }
      }

      await self.registration.showNotification(title, notificationOptions);
      const nav = self.navigator as Navigator & {
        setAppBadge?: (count?: number) => Promise<void>;
      };
      if (typeof nav.setAppBadge === 'function') {
        try {
          if (typeof payload.badgeCount === 'number' && payload.badgeCount > 0) {
            await nav.setAppBadge(payload.badgeCount);
          } else {
            await nav.setAppBadge();
          }
        } catch {
          // Badge API may be unsupported or blocked
        }
      }
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = (event.notification.data ?? {}) as {
    url?: string;
    rawUrl?: string;
  };
  const targetUrl = resolveNotificationUrl(data.url || data.rawUrl);
  const targetParsed = new URL(targetUrl);

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      const scope = self.registration.scope;
      const matchingClient = windowClients.find((client) =>
        client.url.startsWith(scope)
      );

      if (matchingClient && 'focus' in matchingClient) {
        await matchingClient.focus();
        matchingClient.postMessage({
          type: 'MATCHUP_NAVIGATE',
          hash: targetParsed.hash || '#/',
          url: targetUrl,
        });
        return;
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  const pushEvent = event as ExtendableEvent;
  pushEvent.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of windowClients) {
        client.postMessage({ type: 'MATCHUP_PUSH_SUBSCRIPTION_CHANGED' });
      }
    })()
  );
});
