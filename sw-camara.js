/*
  BloK · avisos de la cámara de la casa
  Los manda la PC que mira la cámara (camara.py --blok), firmados con su propia clave: por eso tienen su propio
  service worker y su propia suscripción (alcance ./camara/), aparte de los de la alarma (sw.js). Solo muestra
  avisos: no guarda nada ni atiende pedidos de la página.
  El aviso llega cifrado con el texto: {titulo, texto, tag, url, urgente, renotificar}.
*/
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let d = {};
    try { d = e.data ? e.data.json() : {}; } catch (err) { /* sin contenido: texto genérico */ }
    // Safari exige mostrar un aviso por cada push: siempre se muestra uno
    await self.registration.showNotification(d.titulo || '⚠️ Alerta de la cámara', {
      body: d.texto || 'La cámara vio a alguien. Toca para ver la foto.',
      tag: d.tag || 'camara',
      renotify: d.renotificar !== false,
      requireInteraction: !!d.urgente,
      icon: 'iconos/icon-192.png',
      badge: 'iconos/insignia-96.png',
      vibrate: d.urgente ? [500, 200, 500, 200, 900] : [200],
      data: { url: d.url || './#alerta' },
    });
  })());
});

// Tocar el aviso abre la app en la alerta (o la trae al frente y le pide ir ahí)
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './#alerta', self.location.href).href;
  const vista = url.split('#')[1] || 'alerta';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      for (const v of ventanas) {
        if ('focus' in v) {
          v.postMessage({ ir: vista });
          return v.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
