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
  const title = payload.notification?.title || 'VIBE';
  const options = {
    body: payload.notification?.body || 'New message on VIBE',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    vibrate: [120, 60, 120],
    data: payload.data || { url: '/' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
