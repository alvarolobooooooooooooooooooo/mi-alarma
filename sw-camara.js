/*
  BloK · avisos de la cámara de la casa
  Los manda la PC que mira la cámara (camara.py --blok), firmados con su propia clave: por eso tienen su propio
  service worker y su propia suscripción (alcance ./camara/), aparte de los de la alarma (sw.js). Solo muestra
  avisos: no guarda nada ni atiende pedidos de la página.
  El aviso llega cifrado con el texto: {titulo, texto, tag, url, urgente, renotificar, sirena}.
  sirena (v110): mientras suena la sirena la PC manda un aviso cada 5 s, cada uno con su tag (así vuelve a sonar y
  vibrar); todos llevan sirena = el mismo grupo. Al mostrar uno se quitan los anteriores del grupo: queda solo el último.
*/
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let d = {};
    try { d = e.data ? e.data.json() : {}; } catch (err) { /* sin contenido: texto genérico */ }
    // Safari exige mostrar un aviso por cada push: siempre se muestra uno
    const tag = d.tag || 'camara';
    await self.registration.showNotification(d.titulo || '⚠️ Alerta de la cámara', {
      body: d.texto || 'La cámara vio a alguien. Toca para ver la foto.',
      tag,
      renotify: d.renotificar !== false,
      requireInteraction: !!d.urgente,
      icon: 'iconos/icon-192.png',
      badge: 'iconos/insignia-96.png',
      vibrate: d.urgente ? [500, 200, 500, 200, 900] : [200],
      data: { url: d.url || './#alerta' },
    });
    if (typeof d.sirena === 'string' && d.sirena) { // los de la sirena: queda solo el último (el nuevo ya se mostró)
      try {
        const antes = await self.registration.getNotifications();
        antes.filter((n) => n.tag && n.tag !== tag && n.tag.startsWith(d.sirena + '-')).forEach((n) => n.close());
      } catch (err) { /* sin getNotifications: se quedan, igual se ven */ }
    }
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
