/* eslint-disable no-undef */
// Firebase Cloud Messaging background notification worker for VIBE
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { notification: { title: 'VIBE', body: event.data.text() } };
  }
  const data = payload.data || {};
  const convId = typeof data.conversationId === 'string' ? data.conversationId.trim() : '';
  const tag = typeof data.tag === 'string' && data.tag
    ? data.tag
    : convId
      ? `msg_${convId}`
      : undefined;
  const title = payload.notification?.title || data.title || 'VIBE';
  const body = payload.notification?.body || data.body || 'New message on VIBE';
  const targetUrl = data.url || (convId ? `/?chat=${encodeURIComponent(convId)}` : '/');

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      // If any VIBE window is currently visible & focused, the live Firestore listener handles alerts without double-notifying
      const hasFocusedVisibleWindow = windowClients.some(
        (client) => client.visibilityState === 'visible' && client.focused === true
      );
      if (hasFocusedVisibleWindow) {
        return undefined;
      }

      const options = {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        vibrate: [120, 60, 120],
        tag,
        renotify: true,
        requireInteraction: data.type === 'call',
        data: {
          ...data,
          conversationId: convId,
          url: targetUrl,
        },
      };
      return self.registration.showNotification(title, options);
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const convId = typeof data.conversationId === 'string' ? data.conversationId.trim() : '';
  const targetUrl = data.url || (convId ? `/?chat=${encodeURIComponent(convId)}` : '/');

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          await client.focus();
          if (convId && 'postMessage' in client) {
            client.postMessage({
              type: 'vibe-open-conversation',
              conversationId: convId,
            });
          }
          return client;
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
