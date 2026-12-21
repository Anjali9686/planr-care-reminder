/* PlantCare Service Worker for Notifications & Offline App Shell Support */

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'SHOW_NOTIFICATION') return;

  const title = data.title || 'PlantCare Reminder';
  const options = {
    body: data.message || 'You have a plant care task due.',
    icon: '/assets/icons/plantcare-icon.svg',
    badge: '/assets/icons/plantcare-icon.svg',
    tag: data.tag || `plantcare-${Date.now()}`,
    data: {
      url: data.url || '/notifications.html'
    }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: 'PlantCare Alert', message: event.data ? event.data.text() : '' };
  }

  const title = payload.title || 'PlantCare Reminder';
  const options = {
    body: payload.message || 'A plant care reminder is due.',
    icon: '/assets/icons/plantcare-icon.svg',
    badge: '/assets/icons/plantcare-icon.svg',
    data: {
      url: payload.url || '/notifications.html'
    }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/notifications.html';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
