/*
  Mi Alarma · service worker
  Guarda la app en el teléfono para que abra al instante y aunque no haya
  internet. Los mensajes con la alarma (MQTT) nunca pasan por aquí.
  Al cambiar cualquier archivo de la app, sube el número de CACHE.
*/
const CACHE = 'mi-alarma-v52';

const ARCHIVOS = [
  './',
  'index.html',
  'estilos.css',
  'camara.css',
  'app.js',
  'cuentas.js',
  'cuentas.css',
  'manifest.webmanifest',
  'vendor/mqtt.min.js',
  'vendor/hls.min.js',
  'fuentes/outfit.woff2',
  'iconos/icon-192.png',
  'iconos/icon-512.png',
  'iconos/maskable-512.png',
  'iconos/apple-touch-icon.png',
  'iconos/favicon-32.png',
  'iconos/insignia-96.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      // «reload»: siempre de GitHub, no de la memoria del navegador. GitHub Pages deja guardar cada archivo 10 min,
      // y sin esto una versión nueva podía instalarse con el app.js viejo y quedarse así.
      .then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((nombres) => Promise.all(nombres.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const pedido = e.request;
  const url = new URL(pedido.url);
  if (pedido.method !== 'GET' || url.origin !== self.location.origin) return;
  // /__/: el inicio de sesión de Firebase (Hosting) y su configuración; nunca desde lo guardado
  if (url.pathname.startsWith('/__/')) return;
  // La administración (admin/) es otra página: siempre de la red, nada guardado en el teléfono de los clientes
  if (url.pathname.includes('/admin/')) return;

  // La página: primero la red (para tener la última versión); sin internet, la guardada.
  if (pedido.mode === 'navigate') {
    e.respondWith(
      fetch(pedido).catch(() => caches.match('./').then((r) => r || caches.match('index.html')))
    );
    return;
  }

  // Lo demás: lo guardado al instante, y se actualiza por detrás (preguntando a GitHub si cambió: «no-cache»).
  e.respondWith(
    caches.match(pedido).then((guardado) => {
      const deLaRed = fetch(pedido, { cache: 'no-cache' })
        .then((resp) => {
          if (resp.ok) {
            const copia = resp.clone();
            caches.open(CACHE).then((c) => c.put(pedido, copia));
          }
          return resp;
        })
        .catch(() => guardado);
      return guardado || deLaRed;
    })
  );
});

/*
  Aviso push del ESP32: llega aunque la app esté cerrada. Viene sin contenido
  (el ESP32 no lo cifra), así que el texto es fijo. Si la app acaba de pedir
  un aviso de prueba, dejó una marca y se muestra como prueba.
*/
self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let datos = {};
    try { datos = e.data ? e.data.json() : {}; } catch (err) { /* sin contenido */ }

    let prueba = false;
    try {
      const marca = await caches.match('prueba-aviso', { cacheName: 'mi-alarma-datos' });
      if (marca) {
        prueba = Date.now() - Number(await marca.text()) < 120000;
        await (await caches.open('mi-alarma-datos')).delete('prueba-aviso');
      }
    } catch (err) { /* sin marca */ }

    const titulo = datos.titulo || (prueba ? 'Aviso de prueba' : '⚠️ ¡Alerta de tu alarma!');
    const texto = datos.texto || (prueba
      ? 'Así te van a llegar las alertas, aunque la app esté cerrada.'
      : 'Detectó movimiento. Toca para ver qué pasó y apagarla.');

    await self.registration.showNotification(titulo, {
      body: texto,
      tag: 'alarma',
      renotify: true,
      requireInteraction: !prueba,
      icon: 'iconos/icon-192.png',
      badge: 'iconos/insignia-96.png',
      vibrate: prueba ? [200] : [500, 200, 500, 200, 900],
      data: { url: './#inicio' },
    });
  })());
});

// Tocar el aviso abre la app (o la trae al frente si ya estaba abierta).
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      for (const v of ventanas) {
        if ('focus' in v) return v.focus();
      }
      return self.clients.openWindow('./#inicio');
    })
  );
});
