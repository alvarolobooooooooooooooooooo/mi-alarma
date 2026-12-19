/*
  BloK · app del teléfono (PWA)

  Habla con la PC de la casa por MQTT (un servidor de mensajes, EMQX):
    seguridad/<código>/camara/…   ↔ la cámara de la casa: la PC que mira la Tapo (camara.py --blok, ver blok.py)
                                    publica alertas con foto, la familia y avisos push propios; la app escanea
                                    caras con la cámara del celular y se las manda cifradas a esa PC.
    seguridad/<código>/contactos  ↔ teléfonos de la caseta y de emergencias (retenido, lo comparte la familia)

  Sin código (o sin cuenta), la app queda «sin conectar»: se ve, pero sin datos.
*/
'use strict';

(function () {
  const VERSION = '148'; // el mismo número que CACHE en sw.js (se suben juntos): así se sabe qué versión tiene cada teléfono
  // Servidor privado (EMQX Cloud): pide usuario (el código) y contraseña, y cada
  // casa solo puede ver sus propios mensajes.
  const SERVIDOR_POR_DEFECTO = 'wss://d0f1e1f1.ala.us-east-1.emqxsl.com:8084/mqtt';
  const SERVIDOR_PUBLICO = 'wss://broker.hivemq.com:8884/mqtt'; // el de las primeras pruebas, sin contraseña
  const CLAVE_PREFS = 'mi-alarma:prefs';
  const VISTAS = ['inicio', 'videos', 'historial', 'ajustes'];
  // Pantallas hijas del menú de inicio (no están en la barra de abajo)
  const HIJAS = ['camara', 'alerta', 'familia', 'escanear', 'muestras', 'perfil', 'dispositivo', 'zona', 'envivo', 'ayuda', 'ayudaTema'];

  const $ = (s) => document.querySelector(s);
  // Cuentas (cuentas.js): solo en Firebase Hosting; en GitHub Pages la app sigue con código y contraseña a mano
  const cuentas = window.BlokCuentas && window.BlokCuentas.activo() ? window.BlokCuentas : null;

  /* ---------- Íconos: un solo juego (Lucide), trazo 2 y puntas redondas ---------- */

  const ESCUDO = '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>';
  const BOCINA = '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/>';
  const I = {
    escudo: ESCUDO,
    escudoCheck: ESCUDO + '<path d="m9 12 2 2 4-4"/>',
    escudoAlerta: ESCUDO + '<path d="M12 8v4"/><path d="M12 16h.01"/>',
    huella: '<circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z"/>',
    persona: '<circle cx="12" cy="5" r="1"/><path d="m9 20 3-6 3 6"/><path d="m6 8 6 2 6-2"/><path d="M12 10v4"/>',
    power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>',
    volumen: BOCINA + '<path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',
    volumenX: BOCINA + '<path d="m22 9-6 6"/><path d="m16 9 6 6"/>',
    microfono: '<path d="M12 19v3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><rect x="9" y="2" width="6" height="13" rx="3"/>',
    maximizar: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
    wifi: '<path d="M12 20h.01"/><path d="M2 8.82a15 15 0 0 1 20 0"/><path d="M5 12.859a10 10 0 0 1 14 0"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/>',
    wifiOff: '<path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/><path d="M5 12.859a10 10 0 0 1 5.17-2.69"/><path d="M19 12.859a10 10 0 0 0-2.007-1.523"/><path d="M2 8.82a15 15 0 0 1 4.177-2.643"/><path d="M22 8.82a15 15 0 0 0-11.288-3.764"/><path d="m2 2 20 20"/>',
    campana: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
    enviar: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
    lapiz: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
    camara: '<path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>',
    casa: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    historial: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
    reloj: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    letra: '<path d="M12 4v16"/><path d="M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2"/><path d="M9 20h6"/>',
    reiniciar: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    derecha: '<path d="m9 18 6-6-6-6"/>',
    adelante: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    descargar: '<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>',
    diagonal: '<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    telefono: '<path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384"/>',
    usuarios: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    escanear: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01"/><path d="M15 9h.01"/>',
    basura: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    imagen: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    zona: '<line x1="22" x2="2" y1="6" y2="6"/><line x1="22" x2="2" y1="18" y2="18"/><line x1="6" x2="6" y1="2" y2="22"/><line x1="18" x2="18" y1="2" y2="22"/>',
    grabar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/>',
    detener: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
    play: '<path d="M7 5.2a1.5 1.5 0 0 1 2.26-1.3l10.5 6.3a2 2 0 0 1 0 3.43L9.26 19.9A1.5 1.5 0 0 1 7 18.6z" fill="currentColor" stroke="none"/>',
    videoApagado: '<path d="M10.66 6H14a2 2 0 0 1 2 2v2.5l5.25-3.06A.5.5 0 0 1 22 7.87v8.2"/><path d="M16 16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2"/><path d="m2 2 20 20"/>',
    pelicula: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18"/><path d="M3 7.5h4"/><path d="M3 12h18"/><path d="M3 16.5h4"/><path d="M17 3v18"/><path d="M17 7.5h4"/><path d="M17 16.5h4"/>',
    salir: '<path d="m16 17 5-5-5-5"/><path d="M21 12H9"/><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>',
    gota: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>',
    ayuda: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  };

  function icono(nombre, clase) {
    return `<svg class="ic${clase ? ' ' + clase : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${I[nombre] || I.info}</svg>`;
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ---------- Preferencias: viven solo en este teléfono ---------- */

  function leerPrefs() {
    try { return JSON.parse(localStorage.getItem(CLAVE_PREFS)) || {}; } catch (e) { return {}; }
  }

  const prefs = Object.assign(
    { nombre: 'Casa', modo: 'demo', codigo: '', clave: '', servidor: SERVIDOR_POR_DEFECTO, letraGrande: false,
      // Teléfonos de emergencia: se comparten con la familia por el servidor (tema «contactos») y quedan aquí también
      contactos: { casetaNombre: 'Caseta de seguridad', caseta: '', emergencias: '911' },
      avisosCamara: false, videosHd: false,
      // «Avisarme cuando pite» (el usuario, 2026-12-14): opcional y apagado para todos al empezar, porque si no a
      // toda la familia le llega un aviso cada vez que alguien de la casa sale
      avisoPitido: false },
    leerPrefs()
  );
  // BloK ya no tiene alarma (2026-12-03): lo que quedó de ella en este teléfono se olvida (la suscripción de sus
  // avisos push se da de baja al arrancar, más abajo)
  const RESTOS_ALARMA = ['avisos', 'vapidUsada', 'pushDireccion', 'conAlarma', 'sensDemo'];
  const habiaAlarma = RESTOS_ALARMA.some((k) => k in prefs);
  RESTOS_ALARMA.forEach((k) => { delete prefs[k]; });
  if (habiaAlarma) guardarPrefs();
  try { localStorage.removeItem('mi-alarma:ultimo'); } catch (e) { /* sin almacenamiento */ }
  // Quien venía usando el servidor público pasa al privado (ahí está ahora su casa)
  if (prefs.servidor === SERVIDOR_PUBLICO) prefs.servidor = SERVIDOR_POR_DEFECTO;
  const pideClave = () => prefs.servidor !== SERVIDOR_PUBLICO;

  function guardarPrefs() {
    try { localStorage.setItem(CLAVE_PREFS, JSON.stringify(prefs)); } catch (e) { /* sin almacenamiento: la app sigue funcionando */ }
  }

  /* ---------- Estado de la app ---------- */

  // conexion: demo (sin conectar) · conectando · reconectando · en_linea · sin_servidor · sin_permiso
  const st = { vista: 'inicio', conexion: 'demo' };

  /*
    La cámara de la casa: el PC que mira la Tapo (camara.py --blok) publica en seguridad/<código>/camara/…
    Lo que llega aquí es lo último que se sabe.
  */
  // Con comodín: el servidor (EMQX gratuito) acepta como máximo 10 suscripciones por conexión y rechaza el resto
  // sin avisar. Con un tema por mensaje eran 17 y se perdían la foto de ahora, el escaneo y los contactos.
  // camara/+ cubre un solo nivel: no trae de vuelta los cuadros del escaneo (camara/registro/foto).
  // camaras/+/+: las demás cámaras de la casa (paquete de 2 o más), cada una con lo suyo
  const TEMAS_CAMARA = ['camara/+', 'contactos', 'camaras/+/+'];
  function camaraVacia(id = 'tapo') {
    return {
      id,                  // tapo (la 1 de la casa) · tapo2, tapo3… (las demás del paquete)
      conexion: null,      // 'en_linea' · 'desconectada' · null (todavía no se sabe)
      estado: null,        // {camara, senal, noche}
      alerta: null,        // {id, t, personas, estado: activa|vista|familia, nombres, via, aviso}
      fotoUrl: null,       // foto de la última alerta (blob:)
      caraUrl: null,       // la cara del intruso de cerca, de la foto donde mejor se vio (mejor_cara.py en la PC)
      caraN: 1,            // cuántas caras trae esa imagen: con varias personas, una al lado de la otra (v108)
      caraCuerpos: 0,      // de esas, cuántas son la persona entera porque no se le vio la cara (v118)
      caraAlerta: '',      // el id de la alerta de esa cara (v111): solo se muestra con esa alerta ('' = PC de antes)
      instantaneaUrl: null,
      instantaneaPedida: 0,
      historial: [],
      videos: [],          // [{id, t, s, n, partes}] videos de la alarma que esperan en la PC (grabacion.py)
      familia: null,       // [{id, nombre, color, nocturna, otras}] o null si todavía no llegó
      vapid: null,         // clave pública de los avisos push de la cámara
      clave: null,         // clave pública para cifrar el escaneo de caras
      avisos: null,        // {telefonos, ultimo, motivo}
      // gracia_s: tiempo para reconocer a la familia tras el pitido · pausa_s: pausa tras reconocerla · sirena_s: cuánto
      // suena la sirena si nadie la apaga, 0 = sin límite (Ajustes) · sirena_prueba: «Probar sin sonar» (todo igual,
      // pero la sirena no suena: para probar de noche sin despertar a la familia, pedido del usuario 2026-12-10) ·
      // pausa_juntas: «Pausar juntas», para cámaras que miran el mismo lugar: si una lo reconoce, todas quedan en pausa
      // y pitan una sola vez (pedido del usuario 2026-12-12 y 12-13; apagado, cámaras en lugares distintos, una adelante
      // y otra atrás: cada una tiene que reconocerlo) · guardar_familia: «Guardar los videos de la familia» (pedido del
      // usuario 2026-12-15: «que las alertas, aunque se desactive con Face ID, se guarden»; para toda la casa)
      ajustes: { familiares: false, sirena: true, saludo: true, gracia_s: 10, pausa_s: 30, sirena_s: 120, sirena_prueba: false,
                 pausa_juntas: false, guardar_familia: false, zona: null },
      zonaEdicion: null,   // {puntos: [[x, y], ...]} mientras se marca la zona en la pantalla «Zona de vigilancia»
      perfiles: {},        // {id: blob:} fotos de la familia compartidas (camara/perfil-<id>, cifradas)
      dispositivo: null,   // estado y ajustes de la cámara que publica la PC (camara/dispositivo)
      dispPendiente: null, // {id, ajuste, valor}: un ajuste que la PC todavía no confirma
    };
  }
  // La sirena de la Tapo, si la PC la maneja: lista · aviso · alarma · familia · silenciada · apagada
  const sirenaCamara = (c = cam) => (c.estado && typeof c.estado.sirena === 'string' ? c.estado.sirena : null);
  const sirenaSonando = () => camaras().some((c) => sirenaCamara(c) === 'alarma'); // en cualquier cámara
  // Los ajustes de la sirena son de la casa: se muestran si CUALQUIER cámara la maneja. Antes se miraba solo la 1, y
  // con la C100 (cámara 1) sin señal desaparecieron los tiempos y los interruptores (lo vio el usuario, 2026-12-06)
  const haySirena = () => camaras().some((c) => sirenaCamara(c) !== null);
  // Segundos que la sirena espera una cara de la familia (los publica la PC; 5 desde 2026-12-01)
  const graciaSirena = () => (cam.estado && typeof cam.estado.gracia === 'number' ? Math.round(cam.estado.gracia) : cam.ajustes.gracia_s);
  // Los tiempos de la sirena que se eligen en Ajustes (la PC los usa al momento)
  const GRACIAS = [10, 20, 30, 45];
  const PAUSAS = [30, 60, 180, 300];
  // Cuánto suena la sirena si nadie la apaga (pedido del usuario, 2026-12-08). 0: sin límite, hasta que reconozca una
  // cara de la familia o la apaguen desde BloK
  const DURACIONES = [120, 300, 900, 0];
  const textoTiempo = (s) => (s < 60 ? `${s} s` : s === 60 ? '1 min' : `${s / 60} min`);
  const textoDuracion = (s) => (s ? textoTiempo(s) : 'Sin límite');
  // Lo que falta para una hora (epoch), para leerlo de un vistazo: «45 s» o «4:05 min»
  function faltan(hasta) {
    const s = Math.max(0, Math.ceil(hasta - Date.now() / 1000));
    return s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`;
  }
  let cam = camaraVacia();

  /*
    Paquete de 2 o más cámaras: la PC corre un programa por cámara. La 1 («tapo», en camara/…) trae además lo de la
    casa: familia, avisos, escaneo y los ajustes de la sirena. Las demás llegan en camaras/<id>/… con lo suyo (estado,
    alerta, foto, historial, ajustes de la cámara y su zona). «cam» es siempre la 1; las pantallas de una cámara
    (Cámara, Alerta, Ajustes de la cámara, Zona) llaman «cam» a la que se está viendo (camVista).
  */
  let otras = {};          // {tapo2: {...}}: las demás cámaras, con los mismos campos que cam
  let listaCamaras = [];   // [{id, nombre}] que publica la PC (camara/camaras); vacía: una sola cámara o PC de antes
  let camId = 'tapo';      // la cámara que se está viendo
  const casa = () => cam;  // la 1 (lo de la casa), también donde «cam» es la que se está viendo
  const camDe = (id) => (!id || id === 'tapo' ? cam : otras[id] || null);
  const camVista = () => camDe(camId) || cam;
  // Las cámaras de la casa, en el orden de la PC
  function camaras() {
    return [cam, ...listaCamaras.filter((l) => l.id !== 'tapo' && otras[l.id]).map((l) => otras[l.id])];
  }
  const variasCamaras = () => camaras().length > 1;
  // Los nombres que se acaban de cambiar en este teléfono (Ajustes), mientras la PC los toma (menos de un minuto): así
  // no vuelve a salir el de antes, ni al cerrar y abrir la app. Se olvidan cuando llegan de la PC, o a los 10 minutos
  const NOMBRE_NUEVO_MS = 10 * 60 * 1000;
  let nombresNuevos = {};
  try { nombresNuevos = JSON.parse(localStorage.getItem('blok:nombresCamaras') || '{}') || {}; } catch (e) { nombresNuevos = {}; }
  const guardarNombresNuevos = () => localStorage.setItem('blok:nombresCamaras', JSON.stringify(nombresNuevos));
  function nombreNuevo(id) {
    const n = nombresNuevos[id];
    return n && n.casa === prefs.codigo && Date.now() - n.t < NOMBRE_NUEVO_MS ? n.nombre : '';
  }
  function nombreCamara(c) {
    const l = listaCamaras.find((x) => x.id === c.id);
    return nombreNuevo(c.id) || (l && l.nombre) || (c.id === 'tapo' ? 'Cámara 1' : `Cámara ${c.id.slice(4)}`);
  }
  // Donde publica y escucha cada cámara
  const temaDe = (c) => base() + (c.id === 'tapo' ? 'camara/' : `camaras/${c.id}/`);
  function recibirListaCamaras(l) {
    listaCamaras = Array.isArray(l) ? l.filter((x) => x && /^tapo([2-9]|[1-9][0-9])?$/.test(x.id))
      .map((x) => ({ id: x.id, nombre: String(x.nombre || '').slice(0, 30) })) : [];
    listaCamaras.forEach((x) => { if (x.id !== 'tapo' && !otras[x.id]) otras[x.id] = camaraVacia(x.id); });
    const llegaron = listaCamaras.filter((x) => nombresNuevos[x.id] && (!nombreNuevo(x.id) || nombreNuevo(x.id) === x.nombre));
    llegaron.forEach((x) => delete nombresNuevos[x.id]);
    if (llegaron.length) guardarNombresNuevos();
    if (!listaCamaras.some((x) => x.id === camId)) camId = 'tapo';
  }
  function vaciarCamaras() {
    cam = camaraVacia();
    otras = {};
    listaCamaras = [];
    camId = 'tapo';
  }
  // Para elegir cuál cámara se ve (con una sola, nada)
  function selectorCamara() {
    if (!variasCamaras()) return '';
    const actual = camVista().id;
    return segmentos('camara', camaras().map((c) => ({ valor: c.id, texto: nombreCamara(c) })), actual, '', 'Cámara');
  }

  /* ---------- Fechas y horas ---------- */

  const fmtHora = new Intl.DateTimeFormat('es-HN', { hour: 'numeric', minute: '2-digit' });
  const fmtDia = new Intl.DateTimeFormat('es-HN', { weekday: 'long', day: 'numeric', month: 'long' });

  function inicioDelDia(ms) {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function etiquetaDia(ms) {
    const hoy = inicioDelDia(Date.now());
    const dia = inicioDelDia(ms);
    if (dia === hoy) return 'Hoy';
    if (dia === inicioDelDia(hoy - 1)) return 'Ayer';
    const s = fmtDia.format(ms);
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function cuando(seg) {
    if (!seg) return 'Hora desconocida';
    const ms = seg * 1000;
    return `${etiquetaDia(ms)}, ${fmtHora.format(ms)}`;
  }

  /* ---------- Conexión con el servidor de mensajes (MQTT) ---------- */
  /*
    Al salir de la app el teléfono corta la conexión para ahorrar batería.
    Al volver:
      - se reconecta de inmediato (no se espera a descubrir que se cortó),
      - se sigue mostrando lo último que se sabía de la cámara,
      - «Sin internet» solo aparece si de verdad no se pudo en GRACIA_MS.
  */
  const GRACIA_MS = 10000;

  let cliente = null;
  let gracia = null;
  const base = () => `seguridad/${prefs.codigo}/`;

  let generacion = 0;   // cada conectar() nuevo deja sin efecto a los anteriores
  let intentos = [];
  let refuerzo = null;

  function desconectar() {
    generacion++;
    clearTimeout(gracia);
    clearTimeout(refuerzo);
    intentos.forEach((c) => { try { c.end(true); } catch (e) { /* ya estaba cerrado */ } });
    intentos = [];
    cliente = null;
  }

  // Se cortó la conexión: se reintenta en silencio y solo después de GRACIA_MS se avisa
  function empezarGracia(este) {
    if (st.conexion !== 'reconectando' && st.conexion !== 'conectando') {
      st.conexion = 'reconectando';
      render();
    }
    clearTimeout(gracia);
    gracia = setTimeout(() => {
      if (este === cliente && !este.connected) {
        st.conexion = 'sin_servidor';
        render();
      }
    }, GRACIA_MS);
  }

  // reanudar: volver a conectar sin borrar lo que se ve
  function conectar(opciones = {}) {
    const reanudar = !!opciones.reanudar;
    desconectar();

    if (prefs.modo !== 'real' || !prefs.codigo) {
      prefs.modo = 'demo';
      st.conexion = 'demo';
      render();
      return;
    }

    if (!reanudar) vaciarCamaras();

    if (!window.mqtt) {
      st.conexion = 'sin_servidor';
      render();
      return;
    }

    if (pideClave() && !prefs.clave) {
      st.conexion = 'sin_permiso';
      render();
      return;
    }

    st.conexion = reanudar ? 'reconectando' : 'conectando';
    render();

    const gen = generacion;
    const b = base();
    let ganador = null;

    // Abre un intento de conexión. Si hay dos a la vez, gana el primero que conecte.
    const intentar = () => {
      let c;
      try {
        c = window.mqtt.connect(prefs.servidor, {
          clientId: 'app-' + Math.random().toString(16).slice(2, 10),
          username: pideClave() ? prefs.codigo : undefined,
          password: pideClave() ? prefs.clave : undefined,
          clean: true,
          keepalive: 20,
          // El servidor gratuito a veces no contesta un intento: mejor rendirse
          // rápido y reintentar (el siguiente casi siempre entra en ~1 s)
          reconnectPeriod: 500,
          connectTimeout: 3000,
        });
      } catch (e) {
        return null;
      }
      intentos.push(c);

      c.on('connect', () => {
        if (gen !== generacion) return;
        if (ganador && ganador !== c) {
          try { c.end(true); } catch (e) { /* nada */ }
          return;
        }
        if (!ganador) {
          ganador = c;
          cliente = c;
          clearTimeout(refuerzo);
          intentos.filter((o) => o !== c).forEach((o) => { try { o.end(true); } catch (e) { /* nada */ } });
          intentos = [c];
        }
        clearTimeout(gracia);
        c.subscribe(TEMAS_CAMARA.map((t) => b + t), { qos: 1 });
        revisarSuscripcionCamara(c); // la de verdad (si el teléfono la cambió), y la anota en la PC
        if (prefs.contactosPendientes) { // cambiados sin conexión: el servidor manda primero los viejos y luego estos
          c.publish(b + 'contactos', JSON.stringify(prefs.contactos), { qos: 1, retain: true });
          prefs.contactosPendientes = false;
          guardarPrefs();
        }
        st.conexion = 'en_linea';
        st.enLineaDesde = Date.now();
        setTimeout(render, ESPERA_CAMARAS_MS + 100); // si una cámara no contestó, que ya cuente como sin señal
        render();
      });

      c.on('message', (tema, datos) => {
        if (gen !== generacion || c !== cliente || !tema.startsWith(b)) return;
        const corto = tema.slice(b.length);
        if (corto.startsWith('camara/video/')) trozoVideo(corto.slice(13), datos); // un video de la alarma, en trozos
        else if (corto.startsWith('camara/')) recibirCamara(corto.slice(7), datos); // las fotos llegan en binario
        else if (corto.startsWith('camaras/')) { // las demás cámaras: camaras/<id>/<tema>
          const partes = corto.split('/');
          if (partes.length === 3) recibirCamara(partes[2], datos, partes[1]);
          else if (partes.length === 4 && partes[2] === 'video') trozoVideo(partes[3], datos);
        }
        else if (corto === 'contactos') recibirContactos(datos.toString());
      });

      c.on('error', (err) => {
        // 4 = usuario o contraseña incorrectos · 5 = no autorizado (también en MQTT 5: 134/135)
        if (gen !== generacion || !err || ![4, 5, 134, 135].includes(err.code)) return;
        desconectar();
        st.conexion = 'sin_permiso';
        render();
      });

      c.on('offline', () => {
        if (gen === generacion && ganador === c) empezarGracia(c);
      });

      c.on('close', () => {
        if (gen !== generacion || ganador !== c) return;
        if (st.conexion === 'en_linea') empezarGracia(c);
      });

      return c;
    };

    const primero = intentar();
    if (!primero) {
      st.conexion = 'sin_servidor';
      render();
      return;
    }
    cliente = primero;
    empezarGracia(primero);

    // Si en 1.2 s no conectó, se abre un segundo intento en paralelo
    refuerzo = setTimeout(() => {
      if (gen === generacion && !ganador) intentar();
    }, 1200);
  }

  /* ---------- Avisos ---------- */

  let notaTimer = null;

  function nota(texto, tipo) {
    const el = $('#nota');
    el.textContent = texto;
    el.className = 'nota' + (tipo === 'error' ? ' nota--error' : '');
    el.dataset.visible = '';
    clearTimeout(notaTimer);
    notaTimer = setTimeout(() => { delete el.dataset.visible; }, tipo === 'error' ? 6000 : 3500);
  }

  // Claves en base64url (la de los avisos push de la cámara, la del cifrado del escaneo, Face ID) a bytes
  function claveABytes(b64url) {
    const relleno = '='.repeat((4 - (b64url.length % 4)) % 4);
    const binario = atob((b64url + relleno).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(binario, (c) => c.charCodeAt(0));
  }

  const esIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  /* ---------- Pantallas ---------- */

  // El botón fuerte lleva el texto a la izquierda y un círculo con el ícono a la derecha
  function boton({ accion, texto, tipo, ic, deshabilitado }) {
    const attr = `data-accion="${accion}"`;
    const fuerte = tipo === 'fuerte' || tipo === 'peligro';
    const interior = fuerte
      ? `<span>${texto}</span><span class="boton-circulo">${icono(ic || 'adelante', 'ic--20')}</span>`
      : `${ic ? icono(ic, 'ic--20') : ''}<span>${texto}</span>`;
    return `<button type="button" class="boton boton--${tipo}" ${attr}${deshabilitado ? ' disabled' : ''}>${interior}</button>`;
  }

  function titular(titulo, sub) {
    return `<section class="titular">
      <h1 class="titular-texto">${esc(titulo)}</h1>
      ${sub ? `<p class="titular-sub">${sub}</p>` : ''}
    </section>`;
  }

  function aviso(ic, titulo, texto, conEnlace) {
    return `<section class="aviso">
      <span class="aviso-icono">${icono(ic, 'ic--20')}</span>
      <div class="aviso-cuerpo">
        <h2 class="aviso-titulo">${titulo}</h2>
        <p class="aviso-texto">${texto}</p>
        ${conEnlace ? '<button type="button" class="enlace" data-accion="conectar">Revisar la conexión</button>' : ''}
      </div>
    </section>`;
  }

  function avisoConexion() {
    switch (st.conexion) {
      case 'conectando':
        return aviso('wifi', 'Conectando…', `Buscando el servidor para hablar con <strong>${esc(prefs.codigo)}</strong>.`);
      case 'sin_permiso':
        return prefs.clave
          ? aviso('wifiOff', 'La contraseña no es correcta', 'El servidor no aceptó el código y la contraseña. Revísalos: distinguen mayúsculas y minúsculas.', true)
          : aviso('wifiOff', 'Falta la contraseña', 'Escribe la contraseña de BloK para conectarte.', true);
      case 'sin_servidor':
        return aviso('wifiOff', 'Sin internet', 'Este teléfono no llega al servidor. Revisa tus datos o tu WiFi: la app se vuelve a conectar sola.');
      default:
        return '';
    }
  }

  // Eventos de la cámara (historial que publica la PC): el título depende de quién era
  function infoEventoCamara(ev) {
    const nombres = Array.isArray(ev.nombres) ? ev.nombres.join(' y ') : '';
    switch (ev.e) {
      case 'desconocido': return { titulo: ev.n > 1 ? `${ev.n} personas desconocidas` : 'Persona desconocida', icono: 'persona', tono: 'peligro' };
      case 'vista': return { titulo: 'Persona desconocida · revisada', icono: 'persona', tono: '' };
      case 'era_familia': return { titulo: `Cámara: era ${nombres || 'alguien de la familia'}`, icono: 'escudoCheck', tono: 'ok' };
      case 'familia': return { titulo: `La cámara vio a ${ev.nombre || 'alguien de la familia'}`, icono: 'casa', tono: '' };
      case 'faceid': return { titulo: `${ev.nombre || 'Alguien'} la desactivó con Face ID`, icono: 'escanear', tono: 'ok' };
      case 'sirena_falla': return { titulo: 'La sirena no respondía', icono: 'volumenX', tono: 'peligro' };
      case 'sirena_ok': return { titulo: 'La sirena volvió a funcionar', icono: 'volumen', tono: 'ok' };
      case 'firmware': return { titulo: `Firmware ${ev.version || ''} sin probar en BloK`, icono: 'info', tono: 'peligro' };
      case 'manipulada': return { titulo: 'Taparon o movieron la cámara', icono: 'escudoAlerta', tono: 'peligro' };
      // Pitó por el sensor de la cámara y la IA no vio a nadie: ya no pasa (desde el 2026-12-08 suena la sirena igual,
      // decisión del usuario); queda para los eventos de antes
      case 'video': return infoVideo(ev);
      case 'descartado': return { titulo: 'Pitó, pero no era una persona', sub: 'BloK revisó y no vio a nadie: no sonó la sirena', icono: 'volumen', tono: '' };
      default: return { titulo: ev.e, icono: 'camara', tono: '' };
    }
  }

  function filaEvento(ev, conDia) {
    const info = infoEventoCamara(ev);
    const hora = !ev.t ? 'Hora desconocida' : conDia ? cuando(ev.t) : fmtHora.format(ev.t * 1000);
    const sub = [ev.camara, info.sub].filter(Boolean).join(' · ');
    // El video de la alarma que ya está en este celular: se toca para verlo
    const abre = ev.e === 'video' && videosLocales.has(ev.v);
    return `<${abre ? `button type="button" class="fila" data-accion="ver-video" data-video="${esc(ev.v)}"` : 'div class="fila"'}>
      <span class="fila-icono${info.tono ? ' fila-icono--' + info.tono : ''}">${icono(info.icono)}</span>
      <span class="fila-texto"><span class="fila-titulo">${esc(info.titulo)}</span>${sub ? `<span class="fila-sub">${esc(sub)}</span>` : ''}</span>
      <span class="fila-valor fila-valor--suave">${hora}</span>
    </${abre ? 'button' : 'div'}>`;
  }

  // Lo que ha visto la cámara, de lo más nuevo a lo más viejo
  // Con 2 o más cámaras, todas juntas y cada evento con el nombre de su cámara
  function todosLosEventos() {
    const varias = variasCamaras();
    const todos = camaras().flatMap((c) => c.historial.map((ev) => (varias ? Object.assign({}, ev, { camara: nombreCamara(c) }) : ev)))
      .sort((a, b) => (b.t || 0) - (a.t || 0));
    // El Face ID se manda a cada cámara con video: el mismo, una sola vez (mismo nombre, con menos de 30 s)
    return todos.filter((ev, i) => ev.e !== 'faceid' || !todos.slice(0, i).some((o) => o.e === 'faceid'
      && o.nombre === ev.nombre && Math.abs((o.t || 0) - (ev.t || 0)) < 30));
  }

  function ultimos() {
    const h = todosLosEventos().slice(0, 3);
    if (!h.length) return '';
    return `<section class="grupo">
      <h2 class="rotulo-seccion">Últimos eventos</h2>
      <div class="lista">${h.map((ev) => filaEvento(ev, true)).join('')}</div>
      <a class="enlace" href="#historial">Ver todo el historial ${icono('derecha', 'ic--20')}</a>
    </section>`;
  }

  function vacio(ic, titulo, texto) {
    return `<section class="vacio">
      <span class="vacio-icono">${icono(ic)}</span>
      <h2 class="vacio-titulo">${titulo}</h2>
      <p class="vacio-texto">${texto}</p>
    </section>`;
  }

  function eventosDeHoy() {
    const n = todosLosEventos().filter((ev) => ev.t && etiquetaDia(ev.t * 1000) === 'Hoy').length;
    if (!n) return 'Sin eventos hoy';
    return `${n} ${n === 1 ? 'evento' : 'eventos'} hoy`;
  }

  function volverInicio() {
    return `<a class="volver" href="#inicio">${icono('derecha')}<span>Inicio</span></a>`;
  }

  function vistaInicio() {
    const real = prefs.modo === 'real';
    const partes = [titular('Tu casa', eventosDeHoy())];
    // Inicio: una tarjeta por cámara (la grande con radar va en la pantalla Cámara)
    const varias = variasCamaras();
    // En línea (su PC conectada y la cámara manda video): verde sutil; si se sabe que no: rojo sutil (pedido del
    // usuario, 2026-12-07). Mientras la app todavía no sabe (abriendo, sin internet en el celular), sin color.
    // Con el pitido (esperando una cara de la familia), la sirena sonando o un desconocido: naranja (pedido del usuario,
    // 2026-12-08). Solo con la cámara en línea: si no, el estado que tiene es viejo y la tarjeta dice «Apagada» (rojo)
    const tarjeta = (c) => {
      const s = sirenaCamara(c);
      const sabe = conectadoAlServidor() && !!c.conexion;
      const atencion = sabe && c.conexion === 'en_linea' && (s === 'aviso' || s === 'alarma' || alertaDe(c));
      const tono = atencion ? ' tarjeta--atencion' : !sabe ? '' : conSenal(c) ? ' tarjeta--en-linea' : ' tarjeta--fuera';
      return `<a class="tarjeta${varias ? '' : ' tarjeta--sola'}${tono}" href="${alertaDe(c) ? '#alerta' : '#camara'}" data-camara="${esc(c.id)}">
        <span class="tarjeta-icono">${icono(!atencion ? 'camara' : s === 'alarma' ? 'volumen' : 'escudoAlerta')}</span>
        <span class="tarjeta-titulo">${varias ? esc(nombreCamara(c)) : 'Cámara'}</span>
        <span class="tarjeta-sub">${textoCamara(c)}</span>
      </a>`;
    };
    partes.push(`<section class="mosaico menu">${camaras().map(tarjeta).join('')}</section>`);
    // Sonando o con un desconocido: un solo recuadro (apagar y «Ver la foto y llamar»), no botones sueltos. Mientras
    // suena, el recuadro ya dice si es una prueba sin sonar: el aviso amarillo de la prueba sobraría
    partes.push(panelUrgente('inicio'));
    if (!sirenaSonando()) partes.push(avisoSinSonar());
    if (real && st.conexion !== 'en_linea') partes.push(avisoConexion());
    if (real && camaras().length) {
      partes.push(`<div class="acciones">${boton({ accion: 'ir-envivo', tipo: 'fuerte', ic: 'camara',
        texto: varias ? 'Ver las cámaras en vivo' : 'Ver en vivo', deshabilitado: !camaraParaVer() })}</div>`);
    }
    partes.push(seccionGrabaciones());
    partes.push(tarjetaAvisos());
    partes.push(ultimos());
    return partes.join('');
  }

  // «Probar sin sonar» activado (Ajustes): que no se olvide, en Inicio y en la cámara, porque la casa queda sin sirena
  function avisoSinSonar() {
    if (prefs.modo !== 'real' || !casa().ajustes.sirena || !casa().ajustes.sirena_prueba) return '';
    return aviso('volumenX', 'Probando sin sonar',
      'Pita y te avisa igual, pero la sirena no suena. Apágalo en Ajustes cuando termines de probar.');
  }

  // Si este teléfono no recibe los avisos de la cámara, se dice en Inicio (es lo principal de BloK). «Ahora no» la
  // esconde 7 días.
  function tarjetaAvisos() {
    if (prefs.modo !== 'real' || !camaraEnLinea() || avisosActivos()) return '';
    if (prefs.avisosLuego && Date.now() - prefs.avisosLuego < 7 * 86400000) return '';
    const negado = avisosPosibles() && Notification.permission === 'denied';
    const texto = !avisosPosibles()
      ? (esIOS() ? 'Para que te avise aunque BloK esté cerrada, agrégala a la pantalla de inicio (Compartir → Agregar a inicio) y ábrela desde ahí.'
        : 'Este navegador no permite avisos.')
      : negado ? 'El teléfono tiene bloqueadas las notificaciones de BloK. Actívalas en Ajustes del teléfono → Notificaciones → BloK.'
      : 'Para que este teléfono te avise si la cámara ve a un desconocido, aunque BloK esté cerrada.';
    return `<section class="aviso aviso--avisos">
      <span class="aviso-icono">${icono('campana', 'ic--20')}</span>
      <div class="aviso-cuerpo">
        <h2 class="aviso-titulo">Este teléfono no recibe avisos</h2>
        <p class="aviso-texto">${texto}</p>
        <div class="aviso-botones">
          ${avisosPosibles() && !negado ? boton({ accion: 'activar-avisos', texto: 'Activar avisos', tipo: 'fuerte', ic: 'campana' }) : ''}
          <button type="button" class="enlace" data-accion="avisos-luego">Ahora no</button>
        </div>
      </div>
    </section>`;
  }

  function vistaCamara() {
    const cam = camVista();
    const partes = [volverInicio(), titular(variasCamaras() ? nombreCamara(cam) : 'Cámara', textoCamara(cam)), selectorCamara(),
      `<div class="principal">${heroeCamara('#historial', cam)}${botonApagarSirena()}</div>`];
    if (prefs.modo !== 'real') {
      partes.push(vacio('camara', 'Conecta BloK', 'En Ajustes → Conexión escribe el código y la contraseña de BloK. Son los mismos para toda tu familia.'));
      return partes.join('');
    }
    if (!enLinea(cam)) {
      // La PC está con BloK, no en la casa del cliente: no hay nada que la familia pueda hacer (el vigía del hub
      // también les avisa al celular si dura más de 5 minutos)
      partes.push(aviso('wifiOff', cam.conexion === 'desconectada' ? 'BloK no está vigilando' : 'Conectando con BloK…',
        cam.conexion === 'desconectada' ? 'La vigilancia de BloK está caída en este momento. Ya estamos trabajando para arreglarlo lo antes posible.' : 'Buscando la vigilancia de esta cámara…'));
    }
    // La PC no controla la cámara: la sirena no sonaría (las alertas al celular sí llegan)
    const tapo = cam.estado && typeof cam.estado.tapo === 'string' ? cam.estado.tapo : '';
    partes.push(avisoSinSonar());
    if (enLinea(cam) && tapo && tapo !== 'conectada' && casa().ajustes.sirena) {
      partes.push(aviso('volumenX', 'La sirena no responde',
        `${esc(textoConexionDisp(tapo))}. Las alertas siguen llegando al celular. Más detalles en Ajustes de la cámara.`));
    }
    if (cam.alerta && cam.alerta.estado === 'activa') {
      partes.push(`<a class="tarjeta tarjeta--alerta tarjeta--ancha" href="#alerta">
        <span class="tarjeta-icono">${icono('escudoAlerta')}</span>
        <span class="tarjeta-titulo">${esc(tituloAlerta(cam.alerta))}</span>
        <span class="tarjeta-sub">${cuando(cam.alerta.t)} · Toca para ver la foto y llamar</span>
      </a>`);
    }
    partes.push(seccionVivo(cam));
    const grabaciones = seccionGrabaciones();
    if (grabaciones) partes.push(grabaciones);
    const eventos = cam.historial.slice(0, 5);
    if (eventos.length) {
      partes.push(`<section class="grupo">
        <h2 class="rotulo-seccion">Últimos de la cámara</h2>
        <div class="lista">${eventos.map((ev) => filaEvento(ev, true)).join('')}</div>
      </section>`);
    }
    partes.push(`<section class="grupo"><div class="lista">
        <a class="fila" href="#familia">
          <span class="fila-icono">${icono('usuarios')}</span>
          <span class="fila-texto"><span class="fila-titulo">Familia</span><span class="fila-sub">${textoFamilia()}</span></span>
          ${icono('derecha', 'ic--20 fila-flecha')}
        </a>
        ${filaDispositivo(cam)}
      </div></section>`);
    return partes.join('');
  }

  /* ---------- Ajustes de la cámara (sin la app Tapo) ----------
     La PC de la casa los aplica directo en la cámara (sirena.py) y publica su estado retenido en camara/dispositivo:
     {conexion, modelo, firmware, probado, privacidad, vision, voltear, led, personas, wifi, sd, actualizar, volumen,
     ultimo}.
     Cada cambio va como 'disp:{"ajuste", "valor", "id"}' a camara/cmd; la PC contesta con ultimo = {id, ok, error}. */

  const TEXTO_CONEXION_DISP = {
    conectada: 'Conectada',
    conectando: 'Conectando…',
    reiniciando: 'Reiniciando: vuelve en un minuto',
    'contraseña incorrecta': 'Rechazó la contraseña de la cuenta Tapo',
    'sin conexión': 'La PC no la encuentra en la red',
    'cambiando de red': 'Cambiando de red WiFi…',
  };

  // Señal de una red que ve la cámara (scanApList da 0 a 3)
  function textoSenal(n) {
    return n >= 3 ? 'Señal muy buena' : n === 2 ? 'Señal buena' : n === 1 ? 'Señal débil' : 'Señal muy débil';
  }

  function textoConexionDisp(c) {
    if (!c) return 'Sin datos todavía';
    if (/^bloqueada/.test(c)) return 'Bloqueada por intentos fallidos: se reintenta sola';
    return TEXTO_CONEXION_DISP[c] || c;
  }

  function textoWifi(rssi) {
    if (typeof rssi !== 'number') return 'Sin datos';
    const nivel = rssi >= -50 ? 'Excelente' : rssi >= -65 ? 'Buena' : rssi >= -75 ? 'Regular' : 'Débil';
    return `${nivel} (${rssi} dBm)`;
  }

  function textoSD(sd) {
    if (!sd) return 'Sin datos';
    if (sd.estado === 'sin tarjeta') return 'Sin tarjeta: no graba (para ver grabaciones, ponle una microSD)';
    return sd.libre && sd.total ? `${sd.libre} libres de ${sd.total}` : String(sd.estado || '');
  }

  // El valor que se muestra: el pedido mientras la PC lo aplica (para que el interruptor no «rebote»), si no el real
  function valorDisp(clave) {
    const cam = camVista();
    const p = cam.dispPendiente;
    if (p && p.ajuste === clave) return p.valor;
    return cam.dispositivo ? cam.dispositivo[clave] : undefined;
  }

  function enviarAjusteCamara(ajuste, valor) {
    pedirAjuste(ajuste, valor, idSesion(), 15000);
  }

  // espera: cuánto se espera la respuesta. Cambiar de red tarda más: la cámara se desconecta y vuelve (~1-2 min).
  function pedirAjuste(ajuste, valor, id, espera) {
    const cam = camVista();
    if (!cliente || !cliente.connected || !enLinea(cam)) {
      nota('Sin conexión con la PC de la cámara. Inténtalo otra vez.', 'error');
      render();
      return;
    }
    // Lo que se muestra mientras tanto (de un cambio de red, solo el nombre: la contraseña no se guarda)
    cam.dispPendiente = { id, ajuste, valor: ajuste === 'wifi_conectar' ? valor.ssid : valor };
    cliente.publish(temaDe(cam) + 'cmd', 'disp:' + JSON.stringify({ ajuste, valor, id }), { qos: 1 });
    setTimeout(() => {
      if (cam.dispPendiente && cam.dispPendiente.id === id) {
        cam.dispPendiente = null;
        nota(ajuste === 'wifi_conectar'
          ? 'La cámara no terminó de cambiar de red. Revisa en unos minutos en qué red quedó.'
          : 'La cámara no respondió. Inténtalo otra vez.', 'error');
        render();
      }
    }, espera);
    render();
  }

  function recibirDispositivo(d, c = casa()) {
    const cam = c;
    cam.dispositivo = d && typeof d === 'object' ? d : null;
    const p = cam.dispPendiente;
    const u = cam.dispositivo && cam.dispositivo.ultimo;
    if (p && u && u.id === p.id) {
      // Cambio de red en curso: la PC avisa que lo mandó; el resultado llega cuando la cámara vuelve (o no)
      if (u.ajuste === 'wifi_conectar' && u.estado === 'cambiando') {
        if (!p.avisado) {
          p.avisado = true;
          nota(`Cambiando a «${u.red}»: la cámara se desconecta unos segundos.`);
        }
        return;
      }
      cam.dispPendiente = null;
      if (u.ajuste === 'wifi_buscar') {
        if (u.ok) { camId = cam.id; hojaRedesWifi(); }
        else nota(`No se pudo buscar redes: ${u.error || 'error de la cámara'}.`, 'error');
        return;
      }
      if (u.ajuste === 'wifi_conectar') {
        if (!u.ok) nota(`No se cambió de red: ${u.error || 'error de la cámara'}.`, 'error');
        else if (u.fuera) nota(`La cámara dejó esta red: debe estar en «${u.red}». Esta PC ya no la ve: revisa en la app Tapo que esté en línea.`);
        else nota(`Listo: la cámara está en «${u.red}».`);
        return;
      }
      if (u.ajuste === 'probar_voz' || u.ajuste === 'probar_pitido') {
        if (!u.ok) nota(`No se pudo probar ${u.ajuste === 'probar_voz' ? 'la voz de la alarma' : 'el pitido y el saludo'}: ${u.error || 'error de la cámara'}.`, 'error');
        return;
      }
      if (!u.ok) nota(`No se pudo cambiar: ${u.error || 'error de la cámara'}.`, 'error');
      else if (u.ajuste === 'reiniciar') nota('Reiniciando la cámara: vuelve en un minuto.');
      else if (u.ajuste === 'volumen') nota('Listo: toca «Probar la voz de la alarma» para oír cómo quedó.');
      else if (u.ajuste === 'pitido') nota('Listo: toca «Probar el pitido y el saludo» para oír cómo quedó.');
      else nota('Listo, guardado en la cámara.');
    }
  }

  function filaDispositivo(c = cam) {
    const d = c.dispositivo;
    const mal = d && d.conexion && d.conexion !== 'conectada';
    const sub = !d ? 'Imagen, privacidad, WiFi y más'
      : mal ? textoConexionDisp(d.conexion)
      : d.privacidad ? 'Modo privacidad: no está vigilando'
      : `${d.modelo || 'Cámara'} · WiFi ${textoWifi(d.wifi).split(' ')[0].toLowerCase()}`;
    const alerta = mal || (d && (d.privacidad || d.probado === false));
    return `<a class="fila" href="#dispositivo" data-camara="${esc(c.id)}">
          <span class="fila-icono${alerta ? ' fila-icono--peligro' : ''}">${icono('camara')}</span>
          <span class="fila-texto"><span class="fila-titulo">Ajustes de la cámara</span><span class="fila-sub">${esc(sub)}</span></span>
          ${icono('derecha', 'ic--20 fila-flecha')}
        </a>`;
  }

  /* «Ajustes de la cámara»: un apartado propio dentro de Ajustes (antes era una pantalla aparte y había que entrar;
     el usuario lo prefirió a la vista, 2026-12-03). #dispositivo (avisos, la pantalla Cámara, volver de la zona) lleva
     a Ajustes y baja hasta aquí. */
  const VISIONES = [
    { valor: 'auto', texto: 'Automática', ayuda: 'Cambia sola cuando oscurece.' },
    { valor: 'on', texto: 'Noche', ayuda: 'Siempre en blanco y negro con luz infrarroja, aunque sea de día.' },
    { valor: 'off', texto: 'Color', ayuda: 'Siempre a color: de noche casi no se ve.' },
  ];
  // Volumen de la bocina de la cámara, 0-100 (pedido del usuario, 2026-12-05: la voz de la alarma se oía bajita). Si la
  // cámara tiene otro valor (puesto en la app Tapo), se marca el más cercano
  const VOLUMENES = [
    { valor: 25, texto: 'Bajo' }, { valor: 50, texto: 'Medio' }, { valor: 75, texto: 'Alto' }, { valor: 100, texto: 'Máximo' },
  ];
  const volumenCercano = (v) => (typeof v === 'number'
    ? VOLUMENES.reduce((a, o) => (Math.abs(o.valor - v) < Math.abs(a.valor - v) ? o : a)).valor : undefined);
  // Volumen del pitido de aviso (el de la alarma de la cámara, que la PC sube solo si suena la sirena de la cámara) y
  // del saludo «te he reconocido» (la PC lo manda más bajo; la bocina queda alta para la alarma)
  // (pedido del usuario, 2026-12-05: de madrugada el pitido en «Alto» asustaba a su abuela)
  const PITIDOS = [{ valor: 'low', texto: 'Bajo' }, { valor: 'normal', texto: 'Normal' }, { valor: 'high', texto: 'Alto' }];

  function apartadoCamara() {
    if (prefs.modo !== 'real') return '';
    const cam = camVista();
    const d = cam.dispositivo;
    const partes = [`<section class="apartado" id="ajustesCamara">
        <span class="apartado-icono">${icono('camara')}</span>
        <div class="apartado-texto">
          <h2 class="apartado-titulo">Ajustes de la cámara</h2>
          <p class="apartado-sub">${d ? esc(`${variasCamaras() ? nombreCamara(cam) + ' · ' : ''}${d.modelo || 'Cámara'} · ${textoConexionDisp(d.conexion)}`) : 'Imagen, privacidad, WiFi y más'}</p>
        </div>
      </section>`, selectorCamara()];
    if (!enLinea(cam)) {
      partes.push(aviso('wifiOff', 'La PC de la cámara no está conectada', 'Estos ajustes se aplican desde la PC de tu casa: cuando vuelva, se pueden cambiar.'));
    }
    if (!d) {
      partes.push('<p class="ayuda-lista">La PC todavía no ha mandado el estado de la cámara. Si no aparece, revisa en Menu.bat que la cámara tenga la contraseña de la cuenta Tapo.</p>');
      return partes.join('');
    }
    const conectada = d.conexion === 'conectada';
    if (!conectada) {
      partes.push(aviso('volumenX', 'Sin control de la cámara',
        esc(textoConexionDisp(d.conexion)) + '. La sirena y estos ajustes no funcionan hasta que vuelva; las alertas al celular sí siguen llegando.'));
    }
    if (valorDisp('privacidad')) {
      partes.push(aviso('escudoAlerta', 'Modo privacidad activado', 'La imagen está tapada: BloK no ve nada, no vigila ni avisa. Apágalo para volver a vigilar.'));
    }
    if (d.probado === false) {
      partes.push(aviso('info', 'Firmware sin probar',
        `La cámara tiene la versión ${esc(d.firmware || '?')}, que BloK todavía no ha probado: la sirena podría no funcionar. Avísale a quien te instaló BloK.`));
    }
    const ocupado = !conectada || !enLinea(cam) || !!cam.dispPendiente;
    const dis = ocupado ? ' disabled' : '';
    const pend = (clave) => (cam.dispPendiente && cam.dispPendiente.ajuste === clave ? 'Guardando…' : '');
    const vision = valorDisp('vision');
    const interruptor = (id, ic, titulo, sub, clave) => `<label class="fila" for="${id}">
            <span class="fila-icono">${icono(ic)}</span>
            <span class="fila-texto"><span class="fila-titulo">${titulo}</span><span class="fila-sub">${pend(clave) || sub}</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="${id}"${valorDisp(clave) ? ' checked' : ''}${dis}>
          </label>`;
    const dato = (ic, titulo, valor) => `<div class="fila">
            <span class="fila-icono">${icono(ic)}</span>
            <span class="fila-texto"><span class="fila-titulo">${titulo}</span><span class="fila-sub">${esc(valor)}</span></span>
          </div>`;
    const zonaOn = zonaActiva(cam.ajustes.zona);
    const vis = VISIONES.find((o) => o.valor === vision);
    partes.push(`<section class="grupo">
        <h2 class="rotulo-seccion">Imagen</h2>
        <div class="lista">
          <a class="fila" href="#zona">
            <span class="fila-icono">${icono('zona')}</span>
            <span class="fila-texto"><span class="fila-titulo">Qué vigila: ${zonaOn ? 'solo una zona' : 'toda la imagen'}</span><span class="fila-sub">${zonaOn
              ? 'Solo cuenta a quien pisa dentro de la zona marcada.'
              : 'Marca una zona para que ignore lo de afuera, como la calle o la acera.'}</span></span>
            ${icono('derecha', 'ic--20 fila-flecha')}
          </a>
          <div class="fila fila--columna">
            <span class="fila-texto"><span class="fila-titulo">Visión nocturna</span><span class="fila-sub">${pend('vision') || (vis ? vis.ayuda : 'Sin datos todavía')}</span></span>
            ${segmentos('vision', VISIONES, vision, dis, 'Visión nocturna')}
          </div>
          ${interruptor('swVoltear', 'imagen', 'Voltear la imagen', 'Si la cámara está colgada de cabeza.', 'voltear')}
          ${interruptor('swLed', 'power', 'Luz de la cámara', 'El foquito de estado: apágalo para que no se note.', 'led')}
        </div>
      </section>`);
    // Dos volúmenes (pedido del usuario, 2026-12-05): el pitido y el saludo, bajos para no despertar a nadie de
    // madrugada; la sirena y la voz de la alarma, fuertes. (Una PC de antes no los manda: sin esas filas.)
    const sonando = (ajuste) => cam.dispPendiente && cam.dispPendiente.ajuste === ajuste;
    const filasSonido = [];
    if (typeof d.pitido === 'string') {
      filasSonido.push(`<div class="fila fila--columna">
            <span class="fila-texto"><span class="fila-titulo">Pitido y saludo</span><span class="fila-sub">${pend('pitido') || 'El pitido al ver a alguien y el «te he reconocido». No cambia la alarma.'}</span></span>
            ${segmentos('pitido', PITIDOS, valorDisp('pitido'), dis, 'Volumen del pitido y el saludo')}
          </div>
          <button type="button" class="fila" data-accion="probar-pitido"${dis}>
            <span class="fila-icono">${icono('volumen')}</span>
            <span class="fila-texto"><span class="fila-titulo">Probar el pitido y el saludo</span><span class="fila-sub">${sonando('probar_pitido') ? 'Sonando en la cámara…' : 'La cámara pita y dice «te he reconocido» una vez.'}</span></span>
          </button>`);
    }
    if (typeof d.volumen === 'number') {
      const vol = valorDisp('volumen');
      filasSonido.push(`<div class="fila fila--columna">
            <span class="fila-texto"><span class="fila-titulo">Alarma</span><span class="fila-sub">${pend('volumen') || `${vol} %: la sirena y la voz «estás siendo grabado».`}</span></span>
            ${segmentos('volumen', VOLUMENES, volumenCercano(vol), dis, 'Volumen de la alarma')}
          </div>
          <button type="button" class="fila" data-accion="probar-voz"${dis}>
            <span class="fila-icono">${icono('volumen')}</span>
            <span class="fila-texto"><span class="fila-titulo">Probar la voz de la alarma</span><span class="fila-sub">${sonando('probar_voz') ? 'Sonando en la cámara…' : 'La cámara la dice una vez, sin la sirena.'}</span></span>
          </button>`);
    }
    if (typeof d.microfono === 'boolean') { // para oír la casa en el video en vivo (como en la app Tapo)
      filasSonido.push(interruptor('swMicrofono', 'microfono', 'Micrófono',
        'Para oír lo que pasa en el video en vivo (botón «Escuchar»). Apagado, el video llega sin sonido.', 'microfono'));
    }
    if (filasSonido.length) {
      partes.push(`<section class="grupo">
        <h2 class="rotulo-seccion">Sonido</h2>
        <div class="lista">
          ${filasSonido.join('\n          ')}
        </div>
      </section>`);
    }
    partes.push(`<section class="grupo">
        <h2 class="rotulo-seccion">Privacidad</h2>
        <div class="lista">
          ${interruptor('swPrivacidad', 'escudo', 'Modo privacidad', 'Tapa la imagen. Mientras esté activado, BloK no vigila.', 'privacidad')}
          ${typeof d.manipulacion === 'boolean' ? interruptor('swManipulacion', 'escudoAlerta', 'Avisar si la tapan o la mueven',
            'Si alguien tapa la cámara, la mueve o la cubre, te llega un aviso urgente.', 'manipulacion') : ''}
        </div>
      </section>`);
    const cambiando = cam.dispPendiente && cam.dispPendiente.ajuste === 'wifi_conectar';
    const buscando = cam.dispPendiente && cam.dispPendiente.ajuste === 'wifi_buscar';
    partes.push(`<section class="grupo">
        <h2 class="rotulo-seccion">WiFi</h2>
        <div class="lista">
          ${dato('wifi', 'Conectada a', cambiando ? `Cambiando a «${cam.dispPendiente.valor}»…` : (d.red || 'Sin datos'))}
          <button type="button" class="fila" data-accion="wifi-buscar"${dis}>
            <span class="fila-icono">${icono('wifi')}</span>
            <span class="fila-texto"><span class="fila-titulo">Cambiar de red WiFi</span><span class="fila-sub">${buscando ? 'Buscando redes…' : 'Elige otra red, sin la app Tapo.'}</span></span>
            ${icono('derecha', 'ic--20 fila-flecha')}
          </button>
        </div>
      </section>`);
    partes.push(`<section class="grupo">
        <h2 class="rotulo-seccion">Estado</h2>
        <div class="lista">
          ${dato(conectada ? 'check' : 'volumenX', 'Conexión con la PC', textoConexionDisp(d.conexion))}
          ${dato('wifi', 'Señal WiFi', textoWifi(d.wifi))}
          ${dato('info', 'Firmware', `${d.firmware || '?'} · ${d.probado ? 'probado en BloK' : 'sin probar en BloK'}`)}
          ${dato('descargar', 'Actualizaciones automáticas', d.actualizar ? 'Encendidas: TP-Link puede cambiar la cámara sola' : 'Apagadas: BloK decide cuándo actualizar')}
          ${dato('persona', 'Detección de personas', d.personas === false ? 'Apagada: BloK la usa para ahorrar recursos' : 'Activada (BloK la usa como filtro)')}
          ${dato('imagen', 'Tarjeta microSD', textoSD(d.sd))}
        </div>
        ${boton({ accion: 'reiniciar-camara', texto: cam.dispPendiente && cam.dispPendiente.ajuste === 'reiniciar' ? 'Reiniciando…' : 'Reiniciar la cámara', tipo: 'suave', ic: 'reiniciar', deshabilitado: ocupado })}
        <p class="ayuda-lista">Estos ajustes los aplica la PC de tu casa directo en la cámara: no hace falta la app Tapo.</p>
      </section>`);
    return partes.join('');
  }

  /* ---------- Zona de vigilancia ----------
     Se marcan las esquinas tocando una foto de la cámara. Va en camara/ajustes (zona: {activa, puntos [[x, y]] de 0
     a 1}). La PC cuenta a una persona solo si sus pies (el centro de abajo de su recuadro) están dentro: fuera de la
     zona no hay pitido, alarma, alerta ni saludo. Pensado para exteriores: la calle y la acera no cuentan. */

  const MAX_PUNTOS_ZONA = 12;

  function zonaValida(z) {
    if (!z || typeof z !== 'object' || !Array.isArray(z.puntos)) return null;
    const puntos = z.puntos.slice(0, MAX_PUNTOS_ZONA)
      .filter((p) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && n >= 0 && n <= 1))
      .map((p) => [p[0], p[1]]);
    return { activa: !!z.activa && puntos.length >= 3, puntos };
  }

  function zonaActiva(z) {
    return !!(z && z.activa && z.puntos && z.puntos.length >= 3);
  }

  function vistaZona() {
    const cam = camVista();
    const partes = [`<a class="volver" href="#dispositivo">${icono('derecha')}<span>Ajustes de la cámara</span></a>`];
    const guardada = zonaActiva(cam.ajustes.zona);
    partes.push(titular(variasCamaras() ? `Zona de vigilancia · ${nombreCamara(cam)}` : 'Zona de vigilancia', guardada
      ? 'Ahora vigila solo la zona guardada. Toca la foto para marcar otra.'
      : 'Ahora vigila toda la imagen. Toca la foto para marcar las esquinas.'));
    if (prefs.modo !== 'real') {
      partes.push(vacio('camara', 'Conecta BloK', 'En Ajustes → Conexión escribe el código y la contraseña de BloK.'));
      return partes.join('');
    }
    if (!cam.zonaEdicion) {
      // Se parte de la zona guardada solo si está activa: una apagada no se muestra (parecía que seguía puesta)
      cam.zonaEdicion = { puntos: guardada ? cam.ajustes.zona.puntos.map((p) => p.slice()) : [] };
    }
    const pts = cam.zonaEdicion.puntos;
    // Coordenadas de 16:9 (la imagen de la cámara): así los puntos salen redondos y no estirados
    const xy = (p) => `${(p[0] * 1600).toFixed(1)},${(p[1] * 900).toFixed(1)}`;
    const forma = pts.length >= 3 ? `<polygon class="zona-area" points="${pts.map(xy).join(' ')}"/>`
      : pts.length === 2 ? `<polyline class="zona-linea" points="${pts.map(xy).join(' ')}"/>` : '';
    const puntos = pts.map((p, k) => `<circle class="zona-punto${k === pts.length - 1 ? ' zona-punto--ultimo' : ''}" cx="${(p[0] * 1600).toFixed(1)}" cy="${(p[1] * 900).toFixed(1)}" r="18"/>`).join('');
    partes.push(`<div class="zona-lienzo" id="zonaLienzo" role="application" aria-label="Foto de la cámara: toca para marcar las esquinas de la zona">
        ${cam.instantaneaUrl ? `<img src="${cam.instantaneaUrl}" alt="" draggable="false">`
          : `<p class="zona-sin-foto">${cam.instantaneaPedida ? 'Pidiendo la foto…' : 'Sin foto: toca «Actualizar la foto»'}</p>`}
        <svg viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden="true">${forma}${puntos}</svg>
      </div>`);
    partes.push(`<p class="pie">${pts.length < 3
      ? `Marca al menos 3 esquinas (llevas ${pts.length}). Rodea el patio, la entrada o lo que quieras vigilar.`
      : `${pts.length} esquinas. BloK solo cuenta a quien tenga los pies dentro de la zona verde.`}</p>`);
    const sinConexion = !enLinea(cam);
    partes.push(`<div class="acciones">
        ${boton({ accion: 'zona-guardar', texto: 'Guardar zona', tipo: 'fuerte', ic: 'check', deshabilitado: pts.length < 3 || sinConexion })}
        ${boton({ accion: 'zona-deshacer', texto: 'Quitar el último punto', tipo: 'suave', ic: 'x', deshabilitado: !pts.length })}
        ${boton({ accion: 'instantanea', texto: cam.instantaneaPedida ? 'Pidiendo la foto…' : 'Actualizar la foto', tipo: 'suave', ic: 'imagen', deshabilitado: sinConexion || !!cam.instantaneaPedida })}
        ${guardada ? boton({ accion: 'zona-quitar', texto: 'Quitar la zona: vigilar toda la imagen', tipo: 'suave', ic: 'camara', deshabilitado: sinConexion }) : ''}
      </div>`);
    if (sinConexion) partes.push('<p class="pie">La PC de la cámara no está conectada: la zona se puede guardar cuando lo esté.</p>');
    return partes.join('');
  }

  // Un toque en la foto: una esquina más (en fracciones de la imagen, 0 a 1)
  function tocarZona(e, lienzo) {
    const cam = camVista();
    if (!cam.zonaEdicion) return;
    const r = lienzo.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return;
    if (cam.zonaEdicion.puntos.length >= MAX_PUNTOS_ZONA) {
      nota(`Máximo ${MAX_PUNTOS_ZONA} esquinas. Quita alguna para mover la zona.`, 'error');
      return;
    }
    cam.zonaEdicion.puntos.push([Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
    render();
  }

  // activa = false: «Vigilar toda la imagen» borra la zona (antes guardaba las esquinas y, al volver, la zona se
  // veía marcada otra vez aunque ya no se usaba: lo reportó el usuario, 2026-12-02)
  function guardarZona(activa) {
    const cam = camVista();
    const anterior = cam.ajustes.zona;
    const puntos = activa ? cam.zonaEdicion.puntos.map((p) => p.slice()) : [];
    cam.ajustes.zona = { activa, puntos };
    if (!publicarZona(cam)) {
      cam.ajustes.zona = anterior;
      nota('Sin conexión: no se pudo guardar. Inténtalo otra vez.', 'error');
      return;
    }
    cam.zonaEdicion = null;
    nota(activa ? 'Listo: la cámara vigila solo esa zona.' : 'Listo: la cámara vigila toda la imagen otra vez.');
    location.hash = '#dispositivo';
  }

  /* ---------- Cambiar de red WiFi (como «Conexión de red → Cambiar Wi-Fi» de la app Tapo) ----------
     1. wifi_buscar: la cámara busca redes y la PC publica la lista en camara/dispositivo (redes).
     2. Se elige una y se escribe la contraseña. Va cifrada para la PC (ECDH con camara/clave, HKDF con el id del
        pedido, AES-GCM): el servidor de BloK no puede leerla. La PC la cifra otra vez para la cámara.
     3. wifi_conectar: la cámara se desconecta y se cambia. La PC avisa «cambiando» y, cuando vuelve a verla, en qué
        red quedó. Si no vuelve, se fue a una red que esta PC no alcanza (otro router u otra casa). */

  function hojaRedesWifi() {
    const d = camVista().dispositivo || {};
    const redes = Array.isArray(d.redes) ? d.redes : [];
    const filas = redes.map((r) => `<button type="button" class="fila" data-accion="wifi-elegir" data-ssid="${esc(r.ssid)}" data-segura="${r.segura ? 1 : 0}">
          <span class="fila-icono">${icono('wifi')}</span>
          <span class="fila-texto"><span class="fila-titulo">${esc(r.ssid)}${r.ssid === d.red ? ' · la actual' : ''}</span><span class="fila-sub">${textoSenal(r.senal)}${r.segura ? '' : ' · sin contraseña'}</span></span>
          ${icono('derecha', 'ic--20 fila-flecha')}
        </button>`).join('');
    abrirHoja('Redes que ve la cámara', `<div class="formulario">
      ${filas ? `<div class="lista">${filas}</div>` : `<p class="hoja-texto">${/C310/i.test(d.modelo || '') ? 'Esta cámara (C310) no da la lista de redes mientras está conectada: con la que ya tiene, sigue funcionando.' : 'La cámara no encontró redes. Acércala al router e inténtalo otra vez.'}</p>`}
      <p class="hoja-texto">Solo aparecen redes de 2.4 GHz: la cámara no ve las de 5 GHz.</p>
      <div class="formulario-botones">
        <button type="button" class="boton boton--suave" data-accion="wifi-buscar">Buscar otra vez</button>
      </div>
    </div>`);
  }

  function hojaClaveWifi(ssid, segura) {
    const d = camVista().dispositivo || {};
    const misma = ssid === d.red;
    abrirHoja(`Conectar a «${esc(ssid)}»`, `<form class="formulario" id="formWifi" data-ssid="${esc(ssid)}" data-segura="${segura ? 1 : 0}" novalidate>
      ${segura ? `<div class="campo">
        <label for="inClaveWifi">Contraseña de la red</label>
        <input id="inClaveWifi" name="clave" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="63" aria-describedby="errClaveWifi">
        <p class="campo-error" id="errClaveWifi" hidden></p>
      </div>` : ''}
      <p class="hoja-texto">${misma
        ? 'Es la red en la que ya está: sirve para probar que el cambio funciona. Se desconecta unos segundos y vuelve.'
        : 'La cámara se desconecta unos segundos para cambiarse. Si no logra conectarse, debería volver sola a la red de ahora; BloK te dice cómo terminó.'}</p>
      ${misma ? '' : '<p class="hoja-texto">Si la red nueva es de otro router o de otra casa, esta PC deja de ver la cámara (no vigila ni suena la sirena) hasta que esa red tenga su conexión con BloK.</p>'}
      <p class="hoja-texto">La contraseña viaja cifrada: solo la PC de tu casa puede leerla.</p>
      <div class="formulario-botones">
        <button type="submit" class="boton boton--fuerte"><span>Conectar</span><span class="boton-circulo">${icono('wifi', 'ic--20')}</span></button>
        <button type="button" class="boton boton--suave" data-accion="cerrar-hoja">Cancelar</button>
      </div>
    </form>`);
  }

  async function enviarWifi(ssid, clave) {
    // La contraseña va cifrada con la clave de la PC (camara/clave): la misma para todas las cámaras de la casa
    const cam = camVista();
    const clavePc = casa().clave;
    if (!cliente || !cliente.connected || !enLinea(cam) || !clavePc) {
      nota('Sin conexión con la PC de la cámara. Inténtalo otra vez.', 'error');
      return;
    }
    const id = idSesion();
    const valor = { ssid };
    if (clave) {
      try {
        const par = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
        const pc = await crypto.subtle.importKey('raw', claveABytes(clavePc), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
        const secreto = await crypto.subtle.deriveBits({ name: 'ECDH', public: pc }, par.privateKey, 256);
        const hkdf = await crypto.subtle.importKey('raw', secreto, 'HKDF', false, ['deriveKey']);
        const aes = await crypto.subtle.deriveKey(
          { name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode(id), info: new TextEncoder().encode('blok-wifi-v1') },
          hkdf, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const dato = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, new TextEncoder().encode(clave)));
        valor.pub = bytesAClave(new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey)));
        valor.iv = bytesAClave(iv);
        valor.dato = bytesAClave(dato);
      } catch (e) {
        nota('Este teléfono no pudo cifrar la contraseña. Abre BloK desde el ícono de la pantalla de inicio.', 'error');
        return;
      }
    }
    pedirAjuste('wifi_conectar', valor, id, 200000);
  }

  function hojaReiniciarCamara() {
    abrirHoja('¿Reiniciar la cámara?', `<div class="formulario">
      <p class="hoja-texto">Se apaga y vuelve a encender sola. Durante un minuto BloK no ve nada y la sirena no funciona.</p>
      <div class="formulario-botones">
        ${boton({ accion: 'confirmar-reiniciar', texto: 'Reiniciar ahora', tipo: 'fuerte', ic: 'reiniciar' })}
        <button type="button" class="boton boton--suave" data-accion="cerrar-hoja">No, dejarla</button>
      </div>
    </div>`);
  }

  function hojaPrivacidad() {
    abrirHoja('¿Activar el modo privacidad?', `<div class="formulario">
      <p class="hoja-texto">La imagen queda tapada: mientras esté activado, BloK no ve a nadie, no avisa y la sirena no suena.</p>
      <div class="formulario-botones">
        ${boton({ accion: 'confirmar-privacidad', texto: 'Activar modo privacidad', tipo: 'peligro', ic: 'escudo' })}
        <button type="button" class="boton boton--suave" data-accion="cerrar-hoja">No, seguir vigilando</button>
      </div>
    </div>`);
  }

  /* ---------- Cámara de la casa: alertas, familia y teléfonos de emergencia ---------- */

  const conectadoAlServidor = () => prefs.modo === 'real' && !!(cliente && cliente.connected);
  // La PC de la casa (la de la cámara 1, que atiende familia y avisos) · una cámara en particular
  const camaraEnLinea = () => conectadoAlServidor() && cam.conexion === 'en_linea';
  const enLinea = (c) => conectadoAlServidor() && c.conexion === 'en_linea';
  // Una alerta pide atención si sigue activa y la PC avisó (en esa cámara · en cualquiera)
  const alertaDe = (c) => !!(c.alerta && c.alerta.estado === 'activa' && c.alerta.aviso);
  const alertaActiva = () => camaras().some(alertaDe);

  function textoDe(datos) {
    return typeof datos === 'string' ? datos : new TextDecoder().decode(datos);
  }

  function jsonDe(datos) {
    try {
      const t = textoDe(datos);
      return t ? JSON.parse(t) : null;
    } catch (e) { return null; }
  }

  /* Con varias personas, la imagen «cara» trae la de cada una, una al lado de la otra, y la PC anota cuántas son en un
     comentario del JPEG («BloK caras=2», blok.jpeg_caras). Sin comentario (una sola, o una PC de antes): 1. */
  // El comentario que la PC pone en la imagen «cara» (blok.jpeg_caras): «BloK caras=2 alerta=3f9c… cuerpos=1».
  // {n, alerta, cuerpos}: cuerpos, cuántas de esas personas van enteras porque no se les vio la cara (v118)
  function marcaDeCaras(datos) {
    const sin = { n: 1, alerta: '', cuerpos: 0 };
    if (!datos) return sin;
    const u8 = datos instanceof Uint8Array ? datos : new Uint8Array(datos);
    let i = 2;
    for (let vueltas = 0; vueltas < 16 && i + 4 <= u8.length && u8[i] === 0xFF; vueltas++) {
      const marca = u8[i + 1];
      if (marca === 0xDA || marca === 0xD9) break; // empieza la imagen: ya no hay comentarios
      const largo = (u8[i + 2] << 8) | u8[i + 3];
      if (marca === 0xFE && largo > 2 && i + 2 + largo <= u8.length) {
        const m = /^BloK caras=(\d+)(?: alerta=([0-9A-Za-z]+))?(?: cuerpos=(\d+))?/.exec(String.fromCharCode(...u8.subarray(i + 4, i + 2 + largo)));
        if (m) {
          const n = Math.max(1, Math.min(9, parseInt(m[1], 10)));
          return { n, alerta: m[2] || '', cuerpos: Math.min(n, parseInt(m[3] || '0', 10)) };
        }
      }
      i += 2 + largo;
    }
    return sin;
  }
  const carasEnJpeg = (datos) => marcaDeCaras(datos).n;

  function urlDeImagen(anterior, datos) {
    if (anterior) URL.revokeObjectURL(anterior);
    if (!datos || !datos.length) return null;
    return URL.createObjectURL(new Blob([datos], { type: 'image/jpeg' }));
  }

  function bytesAClave(bytes) {
    let s = '';
    bytes.forEach((b) => { s += String.fromCharCode(b); });
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function textoCamara(c = cam) {
    if (prefs.modo !== 'real') return 'Sin conectar';
    if (!conectadoAlServidor()) return 'Sin conexión';
    if (c.conexion !== 'en_linea') return c.conexion ? 'Vigilancia caída' : 'Buscando…';
    const s = sirenaCamara(c);
    if (s === 'alarma') return casa().ajustes.sirena_prueba ? 'Habría sonado: estás probando sin sonar' : '¡Sirena sonando!';
    if (alertaDe(c)) return '¡Persona desconocida!';
    if (c.estado && c.estado.senal === false) return 'Sin señal de la cámara';
    // Recién arrancada: hasta que se conecta el detector de personas de la cámara, no vigila (pedido del usuario, 2026-12-07)
    if (c.estado && c.estado.preparando) return 'Preparando: conectando el detector de personas…';
    if (s === 'aviso') return 'Vio a alguien: esperando una cara de la familia';
    if (s === 'familia' || s === 'silenciada') {
      // A quién reconoció (pedido del usuario, 2026-12-06: la cámara confundió a alguien con un familiar y en la app solo
      // se veía la pausa, sin saber con quién): «En pausa: Ana a la vista»
      const quien = c.estado && typeof c.estado.quien === 'string' ? c.estado.quien.trim().slice(0, 40) : '';
      return c.estado && c.estado.reanuda ? 'En pausa: ya no hay nadie a la vista'
        : `En pausa: ${quien ? esc(quien) : 'familia'} a la vista`;
    }
    return 'Vigilando' + (c.estado && c.estado.noche ? ' · de noche' : '')
      + (casa().ajustes.sirena && casa().ajustes.sirena_prueba ? ' · sin sirena (probando)' : '');
  }

  function textoFamilia() {
    if (!cam.familia) return camaraEnLinea() ? 'Cargando…' : 'La PC de la cámara no está conectada';
    const n = cam.familia.length;
    return n ? `${n} ${n === 1 ? 'persona' : 'personas'}` : 'Nadie todavía: escanéalos';
  }

  function tituloAlerta(a) {
    if (a.estado === 'familia') return `Era ${(a.nombres || []).join(' y ') || 'alguien de la familia'}`;
    const n = a.personas || 1;
    return n === 1 ? 'Persona desconocida' : `${n} personas desconocidas`;
  }

  // id: la cámara (tapo = la 1, que trae también lo de la casa; tapo2… = las demás)
  function recibirCamara(tema, datos, id = 'tapo') {
    if (id === 'tapo' && tema === 'camaras') { // la lista de cámaras de la casa
      recibirListaCamaras(jsonDe(datos));
      render();
      return;
    }
    if (id !== 'tapo') {
      if (!/^tapo([2-9]|[1-9][0-9])$/.test(id)) return;
      if (!otras[id]) otras[id] = camaraVacia(id); // llega antes que la lista: se guarda y aparece con ella
    }
    const cam = camDe(id);
    if (tema.startsWith('perfil-')) { // foto de alguien de la familia que otro teléfono compartió
      if (id === 'tapo') recibirPerfil(tema.slice(7), datos);
      return;
    }
    const urgenteAntes = alertaActiva() || sirenaSonando();
    const golpe = () => { if (!urgenteAntes && (alertaActiva() || sirenaSonando())) golpeAlarma(); };
    switch (tema) {
      case 'conexion':
        cam.conexion = textoDe(datos) || null;
        if (st.vista === 'envivo') setTimeout(iniciarVigilancia, 0);
        break;
      case 'estado': {
        const antes = sirenaCamara(cam);
        cam.estado = jsonDe(datos);
        if (st.vista === 'envivo') setTimeout(iniciarVigilancia, 0);
        if (sirenaCamara(cam) === 'aviso' && antes !== 'aviso') irAlAviso(cam);
        break;
      }
      case 'alerta': {
        const a = jsonDe(datos);
        cam.alerta = a && typeof a.id === 'string' ? Object.assign({ nombres: [], personas: 1 }, a) : null;
        if (cam.alerta) avisarCamara(cam.alerta, cam);
        // Su cara grande abierta, pero esa cara era de otra alerta (ver caraDeCerca): se cierra
        if (document.querySelector('#hoja .cara-grande') && cam === camAlerta() && !caraDeCerca(cam)) cerrarHoja();
        break;
      }
      case 'foto':
        cam.fotoUrl = urlDeImagen(cam.fotoUrl, datos);
        cam.fotoBlob = datos && datos.length ? new Blob([datos], { type: 'image/jpeg' }) : null;
        break;
      case 'cara': // la cara del intruso, de cerca: llega con la alerta y se cambia sola si después se vio mejor
        cam.caraUrl = urlDeImagen(cam.caraUrl, datos);
        cam.caraBlob = datos && datos.length ? new Blob([datos], { type: 'image/jpeg' }) : null;
        ({ n: cam.caraN, alerta: cam.caraAlerta, cuerpos: cam.caraCuerpos } = marcaDeCaras(datos));
        { // la hoja con su cara grande, si está abierta: la nueva (la vieja ya se soltó); si cambió cuántas son, otra vez
          const grande = document.querySelector('#hoja .cara-grande');
          if (grande && cam === camAlerta()) {
            if (!cam.caraUrl) cerrarHoja();
            else if ((cam.caraN > 1) !== grande.classList.contains('cara-grande--varias')) hojaCara();
            else grande.src = cam.caraUrl;
          }
        }
        break;
      case 'vivo':
        recibirVivo(cam, jsonDe(datos));
        return;
      case 'hablar':
        recibirHabla(cam, jsonDe(datos));
        return;
      case 'instantanea':
        cam.instantaneaUrl = urlDeImagen(cam.instantaneaUrl, datos);
        cam.instantaneaBlob = datos && datos.length ? new Blob([datos], { type: 'image/jpeg' }) : null;
        cam.instantaneaPedida = 0;
        cam.instantaneaT = Date.now();
        fotoEnHoja(cam);
        break;
      case 'videos': { // los videos de la alarma que esperan en la PC: se bajan solos
        const l = jsonDe(datos);
        cam.videos = Array.isArray(l) ? l.filter((v) => v && typeof v.id === 'string' && /^[a-z0-9-]{1,60}$/.test(v.id)
          && Number.isInteger(v.partes) && v.partes > 0) : [];
        setTimeout(bajarVideos, 0);
        break;
      }
      case 'historial': {
        const h = jsonDe(datos);
        cam.historial = Array.isArray(h) ? h.filter((ev) => ev && typeof ev.e === 'string') : [];
        break;
      }
      case 'familia': {
        const f = jsonDe(datos);
        cam.familia = Array.isArray(f) ? f.filter((p) => p && typeof p.id === 'string') : [];
        break;
      }
      case 'vapid': {
        const v = textoDe(datos);
        if (/^[A-Za-z0-9_-]{80,}$/.test(v)) {
          cam.vapid = v;
          // La PC cambió de claves (o todavía no había suscripción): se vuelve a suscribir
          if (prefs.avisosCamara && prefs.camVapidUsada !== v) suscribirAvisosCamara().catch(() => {});
          else if (suscripcionPerdida) revisarSuscripcionCamara(cliente); // no había ninguna: ahora sí se puede
        }
        break;
      }
      case 'clave': cam.clave = textoDe(datos) || null; break;
      case 'avisos': cam.avisos = jsonDe(datos); resultadoPruebaAviso(); break;
      case 'dispositivo': recibirDispositivo(jsonDe(datos), cam); break;
      case 'ajustes': {
        const a = jsonDe(datos);
        if (a) cam.ajustes = { familiares: !!a.familiares, gracia_s: GRACIAS.includes(a.gracia_s) ? a.gracia_s : 10,
                               pausa_s: PAUSAS.includes(a.pausa_s) ? a.pausa_s : 30, sirena_s: DURACIONES.includes(a.sirena_s) ? a.sirena_s : 120,
                               sirena: a.sirena !== false, saludo: a.saludo !== false, sirena_prueba: a.sirena_prueba === true,
                               pausa_juntas: a.pausa_juntas === true, guardar_familia: a.guardar_familia === true,
                               zona: zonaValida(a.zona) };
        break;
      }
      case 'registro': recibirRegistro(jsonDe(datos)); return;
      default: return;
    }
    render();
    golpe(); // al pasar a desconocido o sirena, el centro del radar da un golpe
  }

  // La cámara vio a alguien y espera una cara de la familia: con la app abierta, se va a esa pantalla, donde se
  // puede desactivar con Face ID antes de que suene (pedido del usuario)
  function irAlAviso(c = cam) {
    const hasta = (c.estado && c.estado.hasta) || 0;
    if (!hasta || hasta * 1000 < Date.now()) return; // un aviso viejo que quedó guardado en el servidor
    if (document.visibilityState !== 'visible' || st.vista === 'escanear' || !$('#hoja').hidden) return;
    try { if (navigator.vibrate) navigator.vibrate([150, 80, 150]); } catch (e) { /* sin vibración */ }
    if (st.vista !== 'alerta') {
      camId = c.id;
      location.hash = '#alerta';
    }
  }

  /*
    Face ID: el iPhone verifica que es el dueño (Face ID, o el código del teléfono si falla) con WebAuthn, la misma
    tecnología de las «llaves de acceso». La primera vez se crea la llave en este teléfono (el iPhone pregunta si
    guardarla); después solo pide la cara. Si se verifica, la PC lo trata como si hubiera reconocido a alguien de la
    familia: sirena y alertas en pausa hasta que no quede nadie a la vista.
  */
  // iOS a veces rechaza al instante el primer pedido de Face ID (al abrir BloK desde un aviso o al volver a la app), sin
  // mostrarlo: salía «Face ID cancelado» en el primer intento (lo vio el usuario, 2026-12-06). Si falló así de rápido,
  // se pide otra vez en el mismo toque; si la persona canceló (tardó más), no se insiste.
  const RECHAZO_RAPIDO_MS = 1500;
  async function pedirFaceID(opciones, crear) {
    const t = performance.now();
    try {
      return crear ? await navigator.credentials.create(opciones) : await navigator.credentials.get(opciones);
    } catch (e) {
      if (e && e.name === 'NotAllowedError' && performance.now() - t < RECHAZO_RAPIDO_MS) {
        try {
          return crear ? await navigator.credentials.create(opciones) : await navigator.credentials.get(opciones);
        } catch (e2) {
          if (e2 && e2.name === 'NotAllowedError') e2.rapido = performance.now() - t < 2 * RECHAZO_RAPIDO_MS;
          throw e2;
        }
      }
      throw e;
    }
  }

  async function desactivarConFaceID() {
    if (!window.PublicKeyCredential || !navigator.credentials || !window.isSecureContext) {
      nota('Este navegador no permite Face ID. Abre BloK desde el ícono de la pantalla de inicio.', 'error');
      return;
    }
    try {
      const reto = crypto.getRandomValues(new Uint8Array(32));
      let verificado;
      if (!prefs.faceId) {
        const cred = await pedirFaceID({ publicKey: {
          challenge: reto,
          rp: { name: 'BloK' },
          user: { id: crypto.getRandomValues(new Uint8Array(16)), name: `BloK · ${prefs.nombre || 'Casa'}`, displayName: `BloK · ${prefs.nombre || 'Casa'}` },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
          authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
          attestation: 'none',
          timeout: 60000,
        } }, true);
        prefs.faceId = bytesAClave(new Uint8Array(cred.rawId));
        guardarPrefs();
        verificado = true; // crear la llave ya pidió Face ID (userVerification: required)
      } else {
        const a = await pedirFaceID({ publicKey: {
          challenge: reto,
          allowCredentials: [{ type: 'public-key', id: claveABytes(prefs.faceId), transports: ['internal'] }],
          userVerification: 'required',
          timeout: 60000,
        } }, false);
        verificado = (new Uint8Array(a.response.authenticatorData)[32] & 0x04) !== 0; // bit UV: verificó a la persona
      }
      if (!verificado) {
        nota('El teléfono no verificó tu cara: la sirena sigue activa.', 'error');
        return;
      }
      if (!cliente || !cliente.connected) {
        nota('Sin conexión con la PC de la cámara. Inténtalo otra vez.', 'error');
        return;
      }
      // Con el nombre de quien usa este teléfono: queda en el historial quién la desactivó
      // Solo a las cámaras que vieron a alguien (avisando, sonando o con su alerta): solo esas quedan en pausa; las
      // demás siguen vigilando (pedido del usuario, 2026-12-08: la pausa de una cámara no es la de toda la casa). Si
      // sonaba, su PC calla la sirena de las demás. Nunca solo a la 1: con la C100 (cámara 1) sin señal su programa,
      // atorado buscándola, no lo atendía y la C310 nunca se enteraba (lo vio el usuario, 2026-12-06)
      const piden = camaras().filter((c) => enLinea(c) && (['aviso', 'alarma'].includes(sirenaCamara(c)) || alertaDe(c)));
      const destinos = piden.length ? piden : [camAlerta()];
      (destinos.length ? destinos : [cam]).forEach((c) => cliente.publish(temaDe(c) + 'cmd', 'sirena:faceid:' + (prefs.quienSoy || ''), { qos: 1 }));
      try { if (navigator.vibrate) navigator.vibrate([60, 80, 60]); } catch (e) { /* nada */ }
      nota('Listo: sirena y alertas desactivadas hasta que no quede nadie a la vista.');
    } catch (e) {
      console.warn('Face ID:', e && e.name, e && e.message); // para revisar en Safari si alguna vez falla
      nota(e && e.name === 'NotAllowedError'
        ? (e.rapido ? 'El iPhone no abrió Face ID: toca el botón otra vez.' : 'Face ID cancelado: la sirena sigue activa.')
        : 'No se pudo usar Face ID en este teléfono.', 'error');
    }
  }

  // ¿Quién usa Face ID en este teléfono? Se pregunta la primera vez (con los nombres de la familia a mano) y queda
  // guardado aquí: así el historial dice «Faby la desactivó con Face ID». luegoFaceId: seguir con Face ID al elegir.
  function hojaQuienSoy(luegoFaceId) {
    const nombres = (cam.familia || []).map((p) => p.nombre).filter(Boolean);
    const extra = luegoFaceId ? ' data-faceid="1"' : '';
    const botones = nombres.map((n) => `<button type="button" class="boton boton--suave" data-accion="soy" data-nombre="${esc(n)}"${extra}>${esc(n)}</button>`).join('');
    abrirHoja('¿Quién eres?', `<form class="formulario" id="formQuienSoy" novalidate${extra}>
      <p class="hoja-texto">Para que el historial diga quién desactivó la sirena con Face ID. Se recuerda en este teléfono.</p>
      ${botones ? `<div class="formulario-botones">${botones}</div>` : ''}
      <div class="campo">
        <label for="inQuienSoy">${botones ? 'Otro nombre' : 'Tu nombre'}</label>
        <input id="inQuienSoy" name="nombre" maxlength="30" autocomplete="given-name" autocapitalize="words" value="${esc(prefs.quienSoy || '')}" aria-describedby="errQuienSoy">
        <p class="campo-error" id="errQuienSoy" hidden></p>
      </div>
      <div class="formulario-botones">
        <button type="submit" class="boton boton--fuerte"><span>${luegoFaceId ? 'Seguir con Face ID' : 'Guardar'}</span><span class="boton-circulo">${icono(luegoFaceId ? 'escanear' : 'adelante', 'ic--20')}</span></button>
      </div>
    </form>`);
  }

  function elegirQuienSoy(nombre, luegoFaceId) {
    prefs.quienSoy = nombre;
    guardarPrefs();
    cerrarHoja(true);
    if (luegoFaceId) desactivarConFaceID(); // sigue en el mismo toque: el iPhone solo pide Face ID tras un toque
    else { render(); nota(`Listo: Face ID en este teléfono es de ${nombre}.`); }
  }

  // Face ID tiene sentido si alguna cámara en línea espera una cara, suena o tiene a un desconocido
  function faceIdPosible() {
    const esperando = camaras().some((c) => enLinea(c) && ['aviso', 'alarma'].includes(sirenaCamara(c)));
    return camaras().some(enLinea) && (esperando || alertaActiva());
  }

  function botonFaceID() {
    if (!faceIdPosible()) return '';
    return `<div class="acciones">${boton({ accion: 'faceid', texto: 'Soy yo: desactivar con Face ID', tipo: 'fuerte', ic: 'escanear' })}
      <p class="ayuda">Desactiva la sirena y las alertas hasta que no quede nadie a la vista.</p></div>`;
  }

  // Alerta nueva con la app abierta: vibra y la muestra (el aviso push lo manda la PC aparte)
  function avisarCamara(a, c = cam) {
    if (a.estado !== 'activa' || !a.aviso || prefs.alertaAvisada === a.id) return;
    prefs.alertaAvisada = a.id;
    guardarPrefs();
    if (Date.now() / 1000 - a.t > 600) return; // una alerta vieja que quedó guardada en el servidor
    try { if (navigator.vibrate) navigator.vibrate([500, 200, 500, 200, 900]); } catch (e) { /* sin vibración */ }
    const ocupado = st.vista === 'escanear' || !$('#hoja').hidden;
    if (st.vista !== 'alerta') camId = c.id;
    if (!ocupado && st.vista !== 'alerta') location.hash = '#alerta';
    else if (st.vista !== 'alerta') nota(`¡Persona desconocida en ${variasCamaras() ? '«' + nombreCamara(c) + '»' : 'la cámara'}! Ve a Inicio → Cámara.`, 'error');
  }

  function recibirContactos(texto) {
    let c;
    try { c = JSON.parse(texto); } catch (e) { return; }
    if (!c || typeof c !== 'object') return;
    prefs.contactos = {
      casetaNombre: typeof c.casetaNombre === 'string' && c.casetaNombre.trim() ? c.casetaNombre.trim().slice(0, 40) : 'Caseta de seguridad',
      caseta: telefonoValido(c.caseta) ? c.caseta.trim() : '',
      emergencias: telefonoValido(c.emergencias) ? c.emergencias.trim() : '911',
    };
    guardarPrefs();
    render();
  }

  const telefonoValido = (t) => typeof t === 'string' && /^\+?[\d\s().-]{3,24}$/.test(t.trim()) && /\d{3}/.test(t.replace(/\D/g, ''));
  const marcable = (t) => String(t || '').replace(/[^\d+]/g, '');

  // Los botones de llamar: la llamada la hace la persona, con un toque (una app web no puede llamar sola)
  function botonesEmergencia() {
    const c = prefs.contactos;
    const caseta = marcable(c.caseta);
    const sos = marcable(c.emergencias) || '911';
    const llamarCaseta = caseta
      ? `<a class="boton boton--naranja" href="tel:${caseta}"><span>Llamar a la caseta</span><span class="boton-circulo">${icono('telefono', 'ic--20')}</span></a>`
      : `<button type="button" class="boton boton--suave" data-accion="contactos">${icono('telefono', 'ic--20')}<span>Agregar el teléfono de la caseta</span></button>`;
    return `<section class="emergencia" aria-label="Llamadas de emergencia">
      ${llamarCaseta}
      <a class="boton boton--peligro" href="tel:${sos}"><span>Llamar al ${esc(c.emergencias || '911')}</span><span class="boton-circulo">${icono('telefono', 'ic--20')}</span></a>
    </section>`;
  }

  /*
    La tarjeta negra de la cámara: el radar de BloK (estilos.css: .heroe, .radar, @keyframes onda).
    Vigilando: anillos verdes lentos · Vio a alguien: ámbar y más rápido · Familia: verde y calmado ·
    Desconocido o sirena: la capa roja aparece con un fundido, latido rápido y golpe del centro (golpeAlarma) ·
    Apagada o sin señal: quieta. Al ser el mismo elemento entre un estado y otro, los colores se animan solos.
  */
  function heroeCamara(enlace, c = cam) {
    const cam = c;
    const sir = sirenaCamara(cam);
    let clase = '';
    let centro = 'camara';
    let titulo;
    let texto;
    let textoEsHtml = false; // solo el aviso: lleva la cuenta regresiva (números, sin datos de fuera)
    if (prefs.modo !== 'real') {
      titulo = 'Cámara';
      texto = 'Conecta BloK en Ajustes → Conexión para ver tu cámara.';
    } else if (!conectadoAlServidor()) {
      titulo = 'Sin conexión';
      centro = 'wifiOff';
      texto = 'Este teléfono no llega al servidor. Se vuelve a conectar solo.';
    } else if (cam.conexion !== 'en_linea') {
      titulo = cam.conexion ? 'Vigilancia caída' : 'Buscando la cámara…';
      centro = cam.conexion ? 'wifiOff' : 'camara';
      texto = cam.conexion ? 'La vigilancia de BloK está caída en este momento. Ya estamos trabajando para arreglarlo lo antes posible.' : 'Conectando con BloK…';
    } else if (sir === 'alarma') {
      clase = 'alarma';
      centro = 'volumen';
      titulo = casa().ajustes.sirena_prueba ? 'Habría sonado' : '¡Sirena sonando!';
      texto = casa().ajustes.sirena_prueba ? 'No reconoció a nadie de la familia. Estás probando: la sirena no suena.'
        : 'No reconoció a nadie de la familia.';
    } else if (alertaDe(cam)) {
      clase = 'alarma';
      centro = 'escudoAlerta';
      titulo = tituloAlerta(cam.alerta);
      texto = 'La cámara no la reconoce. Mira la foto antes de llamar.';
    } else if (cam.estado && cam.estado.senal === false) {
      centro = 'wifiOff';
      titulo = 'Sin señal';
      texto = 'La PC no recibe imagen de la Tapo. Revisa que esté encendida y con WiFi.';
    } else if (sir === 'aviso') {
      clase = 'aviso';
      centro = 'persona';
      titulo = 'Vio a alguien';
      const hasta = Math.round(Number(cam.estado && cam.estado.hasta)) || 0; // solo un número entra al HTML
      texto = hasta
        ? `Muéstrale tu cara a la cámara o usa Face ID: si en <strong data-hasta="${hasta}">${faltan(hasta)}</strong> no reconoce a nadie de la familia, suena la sirena.`
        : `Esperando una cara de la familia: si en ${graciaSirena()} s no la reconoce, suena la sirena.`;
      textoEsHtml = true;
    } else if (sir === 'familia' || sir === 'silenciada') {
      // En pausa (familia, Face ID o sirena apagada desde la app). Cuando ya no hay nadie a la vista, la PC manda a
      // qué hora vuelve (estado.reanuda) y aquí corre la cuenta; si alguien reaparece, la cuenta se va.
      clase = 'familia';
      centro = sir === 'familia' ? 'escudoCheck' : 'volumenX';
      const reanuda = Math.round(Number(cam.estado && cam.estado.reanuda)) || 0; // solo un número entra al HTML
      if (reanuda && reanuda * 1000 > Date.now()) {
        titulo = 'Ya no hay nadie';
        texto = `La sirena y las alertas vuelven en <strong data-hasta="${reanuda}">${faltan(reanuda)}</strong>, si no aparece nadie.`;
        textoEsHtml = true;
      } else if (sir === 'familia') {
        titulo = 'Familia a la vista';
        texto = 'La sirena y las alertas están en pausa hasta que no se vea a nadie.';
      } else {
        titulo = 'Sirena apagada';
        texto = 'Vuelve a quedar lista cuando no se vea a nadie.';
      }
    } else {
      clase = 'vigilando';
      titulo = 'Vigilando';
      texto = sir && sir !== 'apagada' && casa().ajustes.sirena
        ? (casa().ajustes.sirena_prueba
          ? `Si ve a alguien, pita y espera ${graciaSirena()} s a reconocer una cara. Estás probando: la sirena no suena.`
          : `Si ve a alguien, pita y espera ${graciaSirena()} s a reconocer una cara de la familia.`)
        : 'Te avisa si ve a alguien que no es de la familia.';
    }
    // Pastilla: de noche, que está en visión nocturna; si no, cuándo vio a alguien por última vez
    const noche = !!(cam.estado && cam.estado.noche) && enLinea(cam);
    const ultimoEv = cam.historial.find((ev) => ev.t);
    const pastillaTexto = noche ? 'Visión nocturna' : ultimoEv ? `Último: ${cuando(ultimoEv.t)}`
      : variasCamaras() ? nombreCamara(cam) : (cam.estado && cam.estado.camara) || 'Cámara';
    const pastilla = `<span class="pastilla-vidrio">${icono(noche ? 'info' : ultimoEv ? 'reloj' : 'camara')}<span class="pastilla-texto">${esc(pastillaTexto)}</span></span>`;
    const conectada = enLinea(cam);
    const acciones = clase === 'alarma' || clase === 'aviso' ? '' : `<div class="heroe-acciones">
        <button type="button" class="accion" data-accion="ver-foto" data-camara="${esc(cam.id)}"${conectada ? '' : ' disabled'}>
          <span class="accion-circulo">${icono('imagen')}</span><span>Foto de ahora</span></button>
        <a class="accion" href="#familia"><span class="accion-circulo">${icono('usuarios')}</span><span>Familia</span></a>
        <a class="accion" href="#historial"><span class="accion-circulo">${icono('historial')}</span><span>Historial</span></a>
      </div>`;
    return `<section class="heroe heroe--camara${clase ? ' heroe--' + clase : ''}">
      <div class="heroe-arriba">
        ${pastilla}
        <a class="circulo circulo--blanco" href="${alertaDe(cam) ? '#alerta' : enlace}" data-camara="${esc(cam.id)}" aria-label="${alertaDe(cam) ? 'Ver la alerta' : enlace === '#camara' ? 'Abrir la cámara' : 'Ver el historial'}">${icono('diagonal', 'ic--20')}</a>
      </div>
      <div class="radar" aria-hidden="true">
        <span class="radar-anillo"></span><span class="radar-anillo"></span><span class="radar-anillo"></span>
        <span class="radar-centro">${icono(centro)}</span>
      </div>
      <div class="heroe-texto">
        <h2 class="heroe-titulo">${esc(titulo)}</h2>
        <p class="heroe-sub">${textoEsHtml ? texto : esc(texto)}</p>
      </div>
      ${acciones}
    </section>`;
  }

  /*
    Guardar una foto en la galería. Una página web no puede escribir en Fotos directamente: se abre el menú de
    compartir con la foto (en iPhone: «Guardar imagen» → Fotos; en Android, Galería o Drive). Si el navegador no
    comparte archivos, se descarga. Tiene que llamarse en el mismo toque (sin esperas antes de share()).
  */
  function nombreFoto(prefijo, seg) {
    const d = seg ? new Date(seg * 1000) : new Date();
    const dos = (n) => String(n).padStart(2, '0');
    return `${prefijo}-${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}-${dos(d.getHours())}${dos(d.getMinutes())}.jpg`;
  }

  function guardarFoto(blob, nombre) {
    if (!blob) { nota('Todavía no hay foto para guardar.', 'error'); return; }
    guardarArchivo(blob, nombre, 'image/jpeg', 'Foto descargada.');
  }

  // La foto de la alerta y, si la hay, la cara del intruso de cerca: las dos en la misma hoja de Compartir
  function guardarFotoAlerta(c) {
    if (!c.fotoBlob) { nota('Todavía no hay foto para guardar.', 'error'); return; }
    const nombre = nombreFoto('alerta', c.alerta && c.alerta.t);
    if (!caraDeCerca(c)) { guardarFoto(c.fotoBlob, nombre); return; }
    guardarArchivos([new File([c.fotoBlob], nombre, { type: 'image/jpeg' }),
      new File([c.caraBlob], nombre.replace('alerta-', 'alerta-cara-'), { type: 'image/jpeg' })], 'Fotos descargadas.');
  }

  // La cara de cerca se muestra (y se guarda) mientras la alerta no resultó ser de la familia, y solo si es de ESTA
  // alerta (v111): el 2026-12-11 una alerta sin cara salió con la cara de la anterior. La PC borra la cara retenida,
  // pero un celular que no estaba conectado no recibe nada al volver y se quedaba con la vieja en la memoria
  const caraDeCerca = (c) => !!(c.caraUrl && c.caraBlob && !(c.alerta && c.alerta.estado === 'familia')
    && (!c.caraAlerta || !c.alerta || c.caraAlerta === c.alerta.id));

  // Al celular: en el iPhone, la hoja de Compartir (Guardar imagen / Guardar video, a Fotos); si no se puede, se
  // descarga. hecho(): ya se guardó (o se descargó)
  function guardarArchivo(blob, nombre, tipo, textoDescarga, hecho) {
    guardarArchivos([new File([blob], nombre, { type: tipo })], textoDescarga, hecho);
  }

  function guardarArchivos(archivos, textoDescarga, hecho) {
    const descargar = () => {
      archivos.forEach((f) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(f);
        a.download = f.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      });
      nota(textoDescarga);
      if (hecho) hecho();
    };
    if (navigator.canShare && navigator.canShare({ files: archivos })) {
      navigator.share({ files: archivos })
        .then(() => { if (hecho) hecho(); })
        .catch((e) => { if (!e || e.name !== 'AbortError') descargar(); });
    } else {
      descargar();
    }
  }

  /* ---------- Video en vivo (blok.Vivo en la PC) ----------
     Lo pasa el servidor de BloK (go2rtc en Oracle) de la cámara al celular por WebRTC, tal cual y sin pasar por la PC:
     no le quita cámaras. La app manda su oferta por cmd ('vivo:{sesion, oferta}') y la PC contesta en «vivo»
     ({sesion, respuesta} o {sesion, error}). Solo se pide al abrir la pantalla de vigilancia: ahí se ven todas las
     cámaras a la vez (grilla, pedido del usuario 2026-12-08), una sesión por cámara; si nadie mira, el servidor deja de
     pedirle video a la cámara. Una sola calidad (la ligera de la cámara): sin HD, para cuidar el
     internet de la casa y el del servidor (pedido del usuario, 2026-12-07).
     Grabar: MediaRecorder, en el celular. Se guarda solo en el celular (nada en la PC ni en el servidor). */
  const VIVO_ESPERA_MS = 25000;            // sin video en este tiempo: no se pudo
  const VIVO_MAX_MS = 10 * 60 * 1000;      // se pausa solo: cuida el internet de la casa (la cámara sube el video)
  const GRABACION_MAX_MS = 5 * 60 * 1000;  // la grabación vive en la memoria del celular hasta guardarla
  const TIPOS_GRABACION = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  // Con el sonido de la cámara: MP4 sin decir códecs (cada navegador pone los suyos: el iPhone, H.264 + AAC). Pedir
  // «avc1,mp4a.40.2» lo aceptaba Edge y después la grabación quedaba vacía (EncodingError, medido 2026-12-12)
  const TIPOS_GRABACION_SONIDO = ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const vivo = {
    sel: '',                               // la cámara elegida en la grilla: Hablar, Escuchar, Foto y Grabar van a ella
    sola: '',                              // entrando desde la pantalla de una cámara: solo esa (si no, todas en grilla)
    ses: {},                               // por cámara: {sesion, estado, mensaje, pc, stream, espera}; estado: conectando · en_vivo · cerrado · error
    auto: false,                           // en la pantalla de vigilancia: abrir solas las cámaras que se vayan conectando
    reintentos: {},                        // por cámara: cuántas veces se reintentó sola desde que entró
    limite: 0, sonido: false,
    rec: null, recCam: '', recDesde: 0, recReloj: 0, recFin: 0,
    habla: null, hablaEstado: '',          // «Mantener para hablar»: {sesion, cam, ctx, mic, nodo, suelto} · abriendo · hablando
    grabaciones: [],                       // {blob, tipo, ms, t, cam, nombre}: hechas y sin guardar todavía
  };
  const mmss = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const sesionDe = (id) => vivo.ses[id] || null;
  const abierta = (s) => !!s && (s.estado === 'conectando' || s.estado === 'en_vivo' || !!s.reintento);
  const enVivoSel = () => { const s = sesionDe(vivo.sel); return !!s && s.estado === 'en_vivo'; };
  const hayVivo = () => Object.values(vivo.ses).some((s) => s.pc);
  const videoDe = (id) => document.querySelector(`video[data-vivo="${CSS.escape(id)}"]`);
  const lienzoDe = (id) => document.querySelector(`canvas[data-lienzo="${CSS.escape(id)}"]`);

  /* El usuario (2026-12-14), en los iPhone de dos personas de la casa (iOS 27.2): «cuando aprieta en ver cámaras en
     vivo salen los 2 cuadritos en negro, solo si se le da a pantalla completa se abre el video, pero si me salgo
     entonces ya se ve negro otra vez». En su iPhone (iOS 26.5) y en un Samsung sí se ve. El video llega (en pantalla
     completa se ve): es ese iPhone el que no lo pinta dentro de la página. Ahí la app lo dibuja ella misma, cuadro por
     cuadro, en un lienzo encima del <video> (como la grabación en iPhone, fuenteGrabacion). El <video> sigue debajo:
     de él sale cada cuadro, y la pantalla completa sigue siendo la del iPhone. */
  const VIVO_LIENZO = (() => {
    if (!esIOS()) return false;
    const m = /Version\/(\d+)/.exec(navigator.userAgent);
    return !!m && Number(m[1]) >= 27;
  })();
  const LIENZO_CADA_MS = 45; // ~20 cuadros por segundo como máximo (la cámara manda unos 15)
  let lienzoReloj = 0;
  let lienzoUltimo = 0;
  function dibujarLienzos(t) {
    lienzoReloj = 0;
    if (!VIVO_LIENZO || !hayVivo()) return;
    if (t - lienzoUltimo >= LIENZO_CADA_MS) {
      lienzoUltimo = t;
      Object.entries(vivo.ses).forEach(([id, s]) => {
        if (!s.stream) return;
        const v = videoDe(id);
        const l = lienzoDe(id);
        if (!v || !l || !v.videoWidth || !v.videoHeight) return;
        const ctx = l.getContext('2d');
        // Entero y sin estirar (como object-fit: contain), centrado en el lienzo de 16:9
        const k = Math.min(l.width / v.videoWidth, l.height / v.videoHeight);
        const w = Math.round(v.videoWidth * k);
        const h = Math.round(v.videoHeight * k);
        if (w !== l.width || h !== l.height) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, l.width, l.height); }
        try {
          ctx.drawImage(v, (l.width - w) / 2, (l.height - h) / 2, w, h);
          s.dibujados = (s.dibujados || 0) + 1;
        } catch (e) { /* todavía sin cuadro */ }
      });
    }
    lienzoReloj = requestAnimationFrame(dibujarLienzos);
  }
  function seguirLienzos() {
    if (VIVO_LIENZO && hayVivo() && !lienzoReloj) lienzoReloj = requestAnimationFrame(dibujarLienzos);
  }

  // El logo de BloK (el de la carga de la app: un trazo verde recorre el escudo) mientras llega el video
  const ESCUDO_D = (ESCUDO.match(/ d="([^"]+)"/) || [])[1] || '';
  function escudoCargando() {
    const trazo = (clase) => `<path class="cuentas-escudo-${clase}" d="${ESCUDO_D}" pathLength="100"/>`;
    return `<div class="cuentas-escudo cuentas-escudo--cargando vivo-escudo" aria-hidden="true"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${trazo('base')}${trazo('trazo')}<path class="cuentas-escudo-check" d="m9 12 2 2 4-4" pathLength="100"/></svg></div>`;
  }

  // Pide el video de UNA cámara (las demás siguen como están)
  async function verEnVivo(c) {
    if (!c || !enLinea(c) || !cliente || !cliente.connected) { nota('Sin conexión con la PC de la cámara. Inténtalo otra vez.', 'error'); return; }
    if (!window.RTCPeerConnection) { nota('Este celular no puede mostrar video en vivo.', 'error'); return; }
    cerrarVivo(c.id);
    const s = { sesion: idSesion(), estado: 'conectando', mensaje: '', pc: null, stream: null, espera: 0,
      desde: Date.now(), bloqueado: false, pausas: [] };
    vivo.ses[c.id] = s;
    if (!camDe(vivo.sel)) vivo.sel = c.id;
    anotarVivo(c.id, 'pide', st.vista === 'muestras' ? 'muestras' : vivo.sola ? 'sola' : 'grilla');
    render();
    let pc;
    try {
      pc = new RTCPeerConnection({ bundlePolicy: 'max-bundle' });
      s.pc = pc;
      pc.addTransceiver('video', { direction: 'recvonly' });
      pc.addTransceiver('audio', { direction: 'recvonly' });
      const stream = new MediaStream();
      s.stream = stream;
      pc.ontrack = (e) => { if (s.pc === pc) { stream.addTrack(e.track); montarVivo(); } };
      pc.oniceconnectionstatechange = () => { if (s.pc === pc) anotarVivo(c.id, 'ice', pc.iceConnectionState); };
      pc.onconnectionstatechange = () => {
        if (s.pc !== pc) return;
        if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') anotarVivo(c.id, 'red', pc.connectionState);
        if (pc.connectionState === 'failed') fallarVivo(c.id, 'Se cortó el video. Revisa el internet del celular.');
      };
      await pc.setLocalDescription(await pc.createOffer());
    } catch (e) {
      if (vivo.ses[c.id] === s) fallarVivo(c.id, 'Este celular no pudo preparar el video en vivo.');
      return;
    }
    if (vivo.ses[c.id] !== s) return;
    cliente.publish(temaDe(c) + 'cmd', 'vivo:' + JSON.stringify({ sesion: s.sesion, oferta: pc.localDescription.sdp }), { qos: 1 });
    esperarVideo(c.id, s);
    setTimeout(() => revisarVivo(c.id, s, '4 s'), 4000);
    setTimeout(() => revisarVivo(c.id, s, '12 s'), 12000);
    if (!vivo.limite) vivo.limite = setTimeout(limiteVivo, VIVO_MAX_MS);
  }

  function esperarVideo(id, s) {
    clearTimeout(s.espera);
    s.espera = setTimeout(() => {
      if (vivo.ses[id] === s && s.estado === 'conectando' && !s.bloqueado) fallarVivo(id, 'La cámara no mandó video.');
    }, VIVO_ESPERA_MS);
  }

  // A los 10 minutos se cierran todas (cuida el internet de la casa); grabando, cuando termine
  function limiteVivo() {
    vivo.limite = 0;
    if (!hayVivo()) return;
    if (vivo.rec) { vivo.limite = setTimeout(limiteVivo, 5000); return; }
    vivo.auto = false;
    Object.keys(vivo.ses).forEach((id) => cerrarVivo(id, 'cerrado', 'Se cerró a los 10 minutos para cuidar el internet de la casa.'));
    render();
  }

  function recibirVivo(c, d) {
    const s = sesionDe(c.id);
    if (!d || !s || d.sesion !== s.sesion || !s.pc) return;
    if (typeof d.error === 'string' && d.error) { fallarVivo(c.id, d.error); return; }
    if (typeof d.respuesta !== 'string') return;
    const pc = s.pc;
    pc.setRemoteDescription({ type: 'answer', sdp: d.respuesta }).catch(() => {
      if (s.pc === pc) fallarVivo(c.id, 'No se pudo abrir el video en vivo.');
    });
  }

  // Después de cada dibujo: cada <video> puede ser otro (si cambió lo de arriba); se le vuelve a poner su video. Solo
  // se oye la cámara elegida, y solo con «Escuchar».
  function montarVivo() {
    Object.entries(vivo.ses).forEach(([id, s]) => {
      const v = videoDe(id);
      if (!v || !s.stream) return;
      v.muted = !(vivo.sonido && id === vivo.sel && st.vista === 'envivo'); // en las muestras, siempre sin sonido
      if (v.srcObject !== s.stream) {
        v.srcObject = s.stream;
        reproducir(id, s, v);
      }
      v.onplaying = () => {
        if (vivo.ses[id] !== s) return;
        const estaba = s.bloqueado;
        s.bloqueado = false;
        if (s.estado === 'conectando') {
          s.estado = 'en_vivo';
          clearTimeout(s.espera);
          delete vivo.reintentos[id];
          anotarVivo(id, 'en_vivo', Date.now() - s.desde);
        } else if (!estaba) {
          return;
        }
        render();
      };
      // El iPhone a veces lo pausa solo (en la grilla, con dos videos): se le vuelve a dar play; si no lo deja, el ▶
      v.onpause = () => {
        if (vivo.ses[id] !== s || v.srcObject !== s.stream || document.hidden || s.bloqueado) return;
        anotarVivo(id, 'pausa', s.estado + (v.isConnected ? '' : ' · fuera de la pantalla'));
        revisarVivo(id, s, 'pausa');
        const ahora = Date.now();
        s.pausas = (s.pausas || []).filter((t) => ahora - t < 10000).concat(ahora);
        if (s.pausas.length > 3) { bloquearVivo(id, s, 'pausas'); return; } // se pausa y se pausa: mejor el ▶
        reproducir(id, s, v);
      };
    });
    seguirLienzos();
  }

  /* La abuela de la casa no veía las dos cámaras en la grilla (el usuario, 2026-12-13). Si el iPhone no deja que el
     video arranque solo (pasa, p. ej., con el «Modo de bajo consumo»), play() falla con NotAllowedError y el video se
     quedaba negro con el logo cargando hasta «La cámara no mandó video». Ahora sale el ▶ encima de ese video: el
     iPhone sí deja darle play dentro de un toque, y con ese mismo toque arrancan todos los que estaban parados. */
  function reproducir(id, s, v) {
    const p = v.play();
    if (p && p.catch) p.catch((e) => {
      if (vivo.ses[id] !== s || v.srcObject !== s.stream) return;
      if (e && e.name === 'NotAllowedError') bloquearVivo(id, s, e.name);
    });
  }

  function bloquearVivo(id, s, por) {
    if (s.bloqueado) return;
    s.bloqueado = true;
    clearTimeout(s.espera); // el video sí llega: es el celular el que no lo deja arrancar
    anotarVivo(id, 'parado', por);
    render();
  }

  // Un toque: play a todos los videos parados, dentro del mismo toque (si no, el iPhone tampoco lo deja)
  function reanudarVivos() {
    let alguno = false;
    Object.entries(vivo.ses).forEach(([id, s]) => {
      const v = videoDe(id);
      if (!s.bloqueado || !v || !s.stream) return;
      alguno = true;
      s.bloqueado = false;
      s.pausas = [];
      anotarVivo(id, 'toque', s.estado);
      if (s.estado === 'conectando') esperarVideo(id, s);
      reproducir(id, s, v);
    });
    if (alguno) render();
    return alguno;
  }

  /* Cómo le fue al video en vivo en ESTE celular (diag/vivo-<celular>, retenido; uno por celular para que el de la
     abuela no se pise con el de los demás). Solo qué pasó y cuándo: pidió, en vivo (ms), parado por el iPhone,
     pausa, toque, red cortada, falla, reintento. Nada de la familia. */
  const diagVivo = (() => {
    try { const d = JSON.parse(localStorage.getItem('blok-diag-vivo')); return Array.isArray(d) ? d.slice(0, 40) : []; }
    catch (e) { return []; }
  })();
  let diagVivoReloj = 0;
  function idDiag() {
    try {
      let id = localStorage.getItem('blok-diag-id');
      if (!id) { id = Math.random().toString(36).slice(2, 8); localStorage.setItem('blok-diag-id', id); }
      return id;
    } catch (e) { return 'sin-id'; }
  }
  function anotarVivo(cam, ev, det) {
    diagVivo.unshift({ t: Math.round(Date.now() / 1000), cam, ev, ...(det === undefined ? {} : { det }) });
    diagVivo.length = Math.min(diagVivo.length, 40);
    try { localStorage.setItem('blok-diag-vivo', JSON.stringify(diagVivo)); } catch (e) { /* lleno: solo en memoria */ }
    clearTimeout(diagVivoReloj);
    diagVivoReloj = setTimeout(publicarDiagVivo, 3000);
  }
  function publicarDiagVivo() {
    clearTimeout(diagVivoReloj);
    try {
      if (diagVivo.length && cliente && cliente.connected) {
        cliente.publish(base() + 'diag/vivo-' + idDiag(), JSON.stringify({ version: VERSION, ua: navigator.userAgent,
          ancho: window.innerWidth, app: !!navigator.standalone, veces: diagVivo }), { qos: 0, retain: true });
      }
    } catch (e) { /* sin conexión: va con la próxima */ }
  }

  /* Si de verdad llega el video (el usuario, 2026-12-14: en los iPhone de dos personas de la casa «no se ven las
     cámaras en vivo», y su diag decía «en_vivo»: el iPhone da play aunque todavía no llegue ni un cuadro). A los 4 y
     12 s, y en cada pausa: cuadros que se vieron, KB recibidos, cómo va la conexión (ice), por dónde intentó el
     celular (tipo, udp/tcp, IPv4/IPv6; nunca la dirección) y el tamaño del video en la pantalla. */
  function revisarVivo(id, s, cuando) {
    const pc = s.pc;
    if (!pc || typeof pc.getStats !== 'function' || vivo.ses[id] !== s) return;
    pc.getStats().then((st) => {
      if (vivo.ses[id] !== s) return;
      const r = { a: cuando, ice: pc.iceConnectionState, cuadros: 0, kb: 0 };
      const locales = {};
      const pares = {};
      st.forEach((x) => {
        if (x.type === 'inbound-rtp' && (x.kind || x.mediaType) === 'video') {
          r.cuadros = x.framesDecoded || 0;
          r.kb = Math.round((x.bytesReceived || 0) / 1024);
        } else if (x.type === 'local-candidate') {
          const dir = String(x.address || x.ip || '');
          const fam = dir.endsWith('.local') ? 'mdns' : dir.includes(':') ? 'v6' : dir ? 'v4' : '?';
          const k = `${x.candidateType || '?'}-${x.protocol || '?'}-${fam}`;
          locales[k] = (locales[k] || 0) + 1;
        } else if (x.type === 'candidate-pair') {
          pares[x.state || '?'] = (pares[x.state || '?'] || 0) + 1;
          if (x.nominated && x.state === 'succeeded') {
            const l = st.get(x.localCandidateId);
            const rm = st.get(x.remoteCandidateId);
            r.por = `${l ? l.candidateType + '-' + l.protocol : '?'} a ${rm ? rm.protocol : '?'}`;
          }
        }
      });
      r.locales = locales;
      r.pares = pares;
      if (VIVO_LIENZO) r.lienzo = s.dibujados || 0;
      const v = videoDe(id);
      if (v) {
        const caja = v.getBoundingClientRect();
        r.video = `${v.videoWidth}x${v.videoHeight} listo${v.readyState}${v.paused ? ' pausado' : ''}`
          + ` en pantalla ${Math.round(caja.width)}x${Math.round(caja.height)}`;
      } else r.video = 'no está en la pantalla';
      anotarVivo(id, 'revision', r);
    }).catch(() => { /* sin datos: nada */ });
  }

  // Cierra el video de una cámara. estado: '' (se olvida), 'cerrado' o 'error' (queda con su mensaje y ▶ para volver)
  function cerrarVivo(id, estado = '', mensaje = '') {
    const s = sesionDe(id);
    if (!s) return;
    if (vivo.habla && vivo.habla.cam === id) terminarHablar();
    if (vivo.rec && vivo.recCam === id) detenerGrabacion();
    clearTimeout(s.espera);
    if (s.pc) { try { s.pc.close(); } catch (e) { /* nada */ } }
    const v = videoDe(id);
    if (v) v.srcObject = null;
    if (estado) vivo.ses[id] = { sesion: '', estado, mensaje, pc: null, stream: null, espera: 0 };
    else delete vivo.ses[id];
    if (!hayVivo()) { clearTimeout(vivo.limite); vivo.limite = 0; }
  }

  // Todas: al salir de la pantalla o de BloK. Una grabación en curso se termina y queda en «Videos».
  function pararVivo() {
    terminarHablar();
    soltarMicrofonos();
    detenerGrabacion();
    Object.keys(vivo.ses).forEach((id) => cerrarVivo(id));
    clearTimeout(vivo.limite);
    vivo.limite = 0;
  }

  // Un corte pasajero (el servidor de video a veces corta la primera conexión, más con dos cámaras a la vez): en la
  // pantalla de vigilancia se reintenta solo, hasta 2 veces, mostrando «Conectando…»; después queda el error con su ▶.
  // Tomando muestras, igual (mientras tanto, y si no se puede, siguen las fotos)
  function fallarVivo(id, texto) {
    anotarVivo(id, 'falla', texto);
    cerrarVivo(id, 'error', texto);
    const n = vivo.reintentos[id] || 0;
    const s = sesionDe(id);
    const sigue = () => (vivo.auto && st.vista === 'envivo') || (vivoMuestrasActivo() && muestrasCam.camId === id);
    if (s && sigue() && n < 2) {
      vivo.reintentos[id] = n + 1;
      s.reintento = true;
      setTimeout(() => {
        const c = camDe(id);
        if (sesionDe(id) === s && sigue() && puedeVerse(c)) verEnVivo(c);
        else if (sesionDe(id) === s) { s.reintento = false; render(); }
      }, 1500 * (n + 1));
    }
    render();
  }

  // Qué se graba. En el iPhone, el MediaRecorder de Safari no graba bien el video que llega por WebRTC (la grabación
  // quedaba vacía, lo vio el usuario el 2026-12-07): se graba lo que se ve, copiado a un lienzo. En los demás, el
  // video tal cual. Con el sonido de la cámara aunque no esté «Escuchando» (el usuario, 2026-12-11: «no se escucha el
  // audio»): conAudio false = solo el video (si con sonido este celular no pudo grabar, vivo.grabarSinAudio)
  function fuenteGrabacion(id, s, conAudio) {
    const audio = conAudio ? s.stream.getAudioTracks().filter((t) => t.readyState === 'live') : [];
    const v = videoDe(id);
    if (esIOS() && v && HTMLCanvasElement.prototype.captureStream) {
      const lienzo = document.createElement('canvas');
      lienzo.width = v.videoWidth || 640;
      lienzo.height = v.videoHeight || 360;
      const ctx = lienzo.getContext('2d');
      let sigue = true;
      const dibujar = () => {
        if (!sigue) return;
        const actual = videoDe(id);
        if (actual && actual.videoWidth) {
          if (lienzo.width !== actual.videoWidth || lienzo.height !== actual.videoHeight) {
            lienzo.width = actual.videoWidth;
            lienzo.height = actual.videoHeight;
          }
          ctx.drawImage(actual, 0, 0, lienzo.width, lienzo.height);
        }
        requestAnimationFrame(dibujar);
      };
      dibujar();
      const lienzoStream = lienzo.captureStream(15);
      // (el sonido es el del video en vivo: al terminar se apaga solo lo del lienzo, el en vivo sigue sonando)
      return { stream: new MediaStream([...lienzoStream.getVideoTracks(), ...audio]), conAudio: audio.length > 0,
        parar: () => { sigue = false; lienzoStream.getTracks().forEach((t) => t.stop()); } };
    }
    return { stream: new MediaStream([...s.stream.getVideoTracks(), ...audio]), conAudio: audio.length > 0, parar: () => {} };
  }

  // Pantalla completa: el cuadro del video (con «En vivo» y el reloj de la grabación) donde se puede; en el iPhone,
  // el reproductor del sistema (el único que deja), que también gira al acostar el celular.
  function pantallaCompleta() {
    const v = videoDe(vivo.sel);
    const caja = v && v.closest('.vivo');
    if (!caja || !v) return;
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      return;
    }
    const pedir = caja.requestFullscreen || caja.webkitRequestFullscreen;
    if (pedir && (document.fullscreenEnabled || document.webkitFullscreenEnabled)) {
      Promise.resolve(pedir.call(caja))
        .then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* nada */ } })
        .catch(() => { if (v.webkitEnterFullscreen) v.webkitEnterFullscreen(); });
    } else if (v.webkitEnterFullscreen) {
      v.addEventListener('webkitendfullscreen', () => v.play().catch(() => {}), { once: true });
      v.webkitEnterFullscreen();
    }
  }
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) { try { screen.orientation.unlock(); } catch (e) { /* nada */ } }
  });

  /* «Mantener para hablar» (pedido del usuario, 2026-12-07): mientras se mantiene apretado, el micrófono del celular
     va a la bocina de la cámara. hablar-worklet.js lo pasa a A-law de 8 kHz en trozos de 80 ms; van a la PC por MQTT
     ('hablar:{sesion, a}' en cmd) y la PC los toca con la bocina, como la voz de la alarma. Al apretar se manda
     'hablar:{sesion, abrir}' para que la PC abra la bocina mientras el micrófono arranca (abrirla por internet tarda
     ~1.4 s y antes quedaba de atraso; «hay bastante delay», el usuario, 2026-12-09). Se oye ~1 s después.
     El micrófono solo está abierto MIENTRAS se aprieta (el usuario lo vio encendido en la Dynamic Island sin estar
     hablando, 2026-12-08): se apaga en cuanto se suelta, al salir de la pantalla o de BloK, y si el iPhone mostró su
     permiso (ese cuadro se queda con el «soltar» y la app creía que seguía apretado) no se habla hasta apretar de nuevo. */
  const HABLAR_MAX_MS = 60000;
  const HABLAR_COLA_MS = 300;     // el micrófono sigue esto después de soltar (ver terminarHablar)
  // Abrir el micrófono tardó más: el iPhone mostró su permiso y el dedo ya no está. Con 900 ms, en el iPhone con el
  // sonido de la cámara puesto («Escuchar») abrirlo puede tardar más sin preguntar nada, y se cortaba (2026-12-08)
  const PERMISO_MS = 1500;
  // En el iPhone el audio a veces queda «interrumpido» al abrir el micrófono: se ve «Hablando» pero no sale nada y a la
  // PC solo le llegaba el «fin» (el usuario, 2026-12-08: «la cámara no reproduce lo que graba mi micrófono»). Si en
  // este tiempo no salió voz, se rehace el audio una vez; si tampoco, se dice
  const SIN_VOZ_MS = 1200;
  const microfonos = new Set();    // todo micrófono abierto, para apagarlo pase lo que pase

  function soltarMicrofonos() {
    microfonos.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    microfonos.clear();
  }

  async function empezarHablar() {
    if (vivo.habla || !enVivoSel()) return;
    const c = camDe(vivo.sel);
    if (!c || !cliente || !cliente.connected) return;
    const Contexto = window.AudioContext || window.webkitAudioContext;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !Contexto || !window.AudioWorkletNode) {
      nota('Este celular no puede hablar por la cámara.', 'error');
      return;
    }
    const h = { sesion: idSesion(), cam: c.id, suelto: false, ctx: null, mic: null, nodo: null, limite: 0, apretado: performance.now() };
    vivo.habla = h;
    vivo.hablaEstado = 'abriendo';
    // La bocina se abre ya, sin voz: cuando llegue la primera, la PC ya la tiene abierta. Si al final no se habla
    // (soltó enseguida, el permiso del iPhone, un error), cerrarHabla manda el «fin» y la PC la cierra
    cliente.publish(temaDe(c) + 'cmd', 'hablar:' + JSON.stringify({ sesion: h.sesion, abrir: true }), { qos: 1 });
    h.abierto = true;
    // El audio se abre en el mismo toque (el iPhone no deja abrirlo después de esperar el permiso), a la frecuencia
    // del celular: hablar-worklet.js la baja a 8 kHz (abrirlo a 8 kHz falla en algunos navegadores con el micrófono)
    h.ctx = new Contexto();
    render();
    try {
      const desde = performance.now();
      h.mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      microfonos.add(h.mic);
      const huboPermiso = performance.now() - desde > PERMISO_MS;
      if (vivo.habla !== h || h.suelto || huboPermiso) { // soltó, o el permiso se quedó con el «soltar»
        if (vivo.habla === h) { vivo.habla = null; vivo.hablaEstado = ''; }
        cerrarHabla(h);
        nota('Listo. Para hablar, mantén apretado el botón mientras hablas y suéltalo al terminar.');
        render();
        return;
      }
      if (!(await montarAudio(h))) { cerrarHabla(h); return; }
      vivo.hablaEstado = 'hablando';
      h.limite = setTimeout(() => { if (vivo.habla === h) terminarHablar(); }, HABLAR_MAX_MS);
      h.vigia = setTimeout(() => revisarVoz(h), SIN_VOZ_MS);
      render();
    } catch (e) {
      cerrarHabla(h); // pase lo que pase, el micrófono no queda abierto
      if (vivo.habla !== h) return;
      terminarHablar();
      nota(e && e.name === 'NotAllowedError'
        ? 'BloK no tiene permiso para usar el micrófono. Actívalo en Ajustes del teléfono → BloK (o Safari) → Micrófono.'
        : 'No se pudo abrir el micrófono del celular.', 'error');
      render();
    }
  }

  // El micrófono → el procesador de audio (hablar-worklet.js) → mandarVoz. Con el audio del celular andando
  async function montarAudio(h) {
    await h.ctx.audioWorklet.addModule('hablar-worklet.js');
    if (vivo.habla !== h || h.suelto) return false;
    const fuente = h.ctx.createMediaStreamSource(h.mic);
    h.nodo = new AudioWorkletNode(h.ctx, 'blok-hablar');
    h.nodo.port.onmessage = (e) => mandarVoz(h, e.data);
    const mudo = h.ctx.createGain(); // conectado a la salida para que el navegador lo procese, sin oírse uno mismo
    mudo.gain.value = 0;
    fuente.connect(h.nodo).connect(mudo).connect(h.ctx.destination);
    // «suspended», o «interrupted» en el iPhone (al abrir el micrófono): se le pide seguir
    if (h.ctx.state !== 'running') { try { await h.ctx.resume(); } catch (e) { /* revisarVoz lo rehace */ } }
    return true;
  }

  // Apretando y sin voz: el audio se rehace con uno nuevo, abierto ya con el micrófono andando (así sí anda en el
  // iPhone); si tampoco sale nada, se suelta y se avisa
  async function revisarVoz(h) {
    if (vivo.habla !== h || h.cerrado || h.trozos) return;
    if (h.rehecho) {
      terminarHablar();
      nota('El micrófono del celular no está mandando sonido. Cierra BloK por completo y ábrela otra vez.', 'error');
      render();
      return;
    }
    h.rehecho = true;
    if (h.nodo) { try { h.nodo.port.onmessage = null; h.nodo.disconnect(); } catch (e) { /* nada */ } }
    h.nodo = null;
    if (h.ctx) h.ctx.close().catch(() => {});
    try {
      h.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (!(await montarAudio(h))) return;
    } catch (e) { /* revisarVoz avisa */ }
    h.vigia = setTimeout(() => revisarVoz(h), SIN_VOZ_MS);
  }

  function mandarVoz(h, d) {
    const c = camDe(h.cam);
    if (h.cerrado || !c || !cliente || !cliente.connected || !d) return;
    const bytes = d.audio;
    if (bytes && bytes.length) {
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      cliente.publish(temaDe(c) + 'cmd', 'hablar:' + JSON.stringify({ sesion: h.sesion, a: btoa(bin) }), { qos: 0 });
      h.trozos = (h.trozos || 0) + 1;
      // Para diag/hablar: cuánto tardó la primera voz desde que apretó, y si salieron parejas (cada 80 ms) o a saltos
      const ahora = performance.now();
      if (h.primera == null) h.primera = ahora - h.apretado;
      else {
        const entre = ahora - h.ultimoEnvio;
        h.maxEntre = Math.max(h.maxEntre || 0, entre);
        if (entre > 250) h.lentos = (h.lentos || 0) + 1;
      }
      h.ultimoEnvio = ahora;
    }
    if (d.fin) {
      mandarFin(h);
      cerrarHabla(h);
    }
  }

  // El «fin» lleva cuánto se mandó y cómo estaba el audio del celular: la PC lo anota (si no se oye, se sabe por qué)
  function mandarFin(h) {
    const c = camDe(h.cam);
    if (h.finMandado || !c || !cliente || !cliente.connected) return;
    h.finMandado = true;
    cliente.publish(temaDe(c) + 'cmd', 'hablar:' + JSON.stringify({ sesion: h.sesion, fin: true, n: h.trozos || 0,
      audio: h.ctx ? h.ctx.state : '', rehecho: !!h.rehecho }), { qos: 1 });
    anotarHablar(h);
  }

  /* Cómo fue cada vez que habló (diag/hablar, retenido: lo lee BloK, como diag/pantalla). El usuario, 2026-12-11:
     «hay cosas que digo y se corta o sale con mucho delay». La PC ya anota los huecos (la voz le llegó tarde); con
     esto se sabe si fue el celular (tardó en abrir el micrófono, o la mandó a saltos: «lentos», más de 250 ms entre
     dos trozos de 80 ms) o el internet (el celular la mandó pareja y a la PC le llegó a saltos). */
  const diagHablar = [];
  function anotarHablar(h) {
    diagHablar.unshift({ t: Math.round(Date.now() / 1000), cam: h.cam, n: h.trozos || 0,
      abrio_ms: h.primera == null ? null : Math.round(h.primera), apretado_ms: h.soltado ? Math.round(h.soltado - h.apretado) : null,
      max_ms: Math.round(h.maxEntre || 0), lentos: h.lentos || 0, escuchando: !!vivo.sonido,
      audio: h.ctx ? h.ctx.state : '', rehecho: !!h.rehecho });
    diagHablar.length = Math.min(diagHablar.length, 15);
    try {
      if (cliente && cliente.connected) cliente.publish(base() + 'diag/hablar', JSON.stringify({ version: VERSION, ua: navigator.userAgent, veces: diagHablar }),
        { qos: 0, retain: true });
    } catch (e) { /* sin conexión: va con la próxima */ }
  }

  // Soltó el botón: lo que quedaba en el micrófono se manda y la PC termina de tocarlo
  function terminarHablar() {
    const h = vivo.habla;
    if (!h) return;
    const hablaba = vivo.hablaEstado === 'hablando';
    vivo.habla = null;
    vivo.hablaEstado = '';
    h.suelto = true;
    h.soltado = performance.now();
    clearTimeout(h.limite);
    clearTimeout(h.vigia);
    const cerrar = () => {
      if (h.mic) h.mic.getTracks().forEach((t) => t.stop());
      if (h.nodo && !h.cerrado) {
        h.nodo.port.postMessage('fin'); // contesta con el último pedazo y fin (mandarVoz)
        setTimeout(() => { mandarFin(h); cerrarHabla(h); }, 1000); // con el audio trabado no contesta: el fin igual
      } else {
        mandarFin(h);
        cerrarHabla(h);
      }
    };
    // Hablando: el micrófono sigue HABLAR_COLA_MS después de soltar (se suelta al terminar la última palabra y el
    // audio del celular va unos milisegundos atrás: se comía la última sílaba). Si no llegó a hablar, se apaga ya
    if (hablaba && h.nodo && !h.cerrado) setTimeout(cerrar, HABLAR_COLA_MS);
    else cerrar();
  }

  function cerrarHabla(h) {
    if (h.abierto) mandarFin(h); // la bocina que se abrió al apretar no queda abierta (si ya se mandó, no repite)
    if (h.mic) { h.mic.getTracks().forEach((t) => t.stop()); microfonos.delete(h.mic); }
    clearTimeout(h.vigia);
    if (h.cerrado) return;
    h.cerrado = true;
    if (h.nodo) { try { h.nodo.port.onmessage = null; h.nodo.disconnect(); } catch (e) { /* nada */ } }
    if (h.ctx) h.ctx.close().catch(() => {});
  }

  function recibirHabla(c, d) {
    if (!d || typeof d.sesion !== 'string' || d.estado !== 'error') return;
    if (vivo.habla && vivo.habla.sesion === d.sesion) terminarHablar();
    nota(typeof d.error === 'string' && d.error ? d.error : 'No se pudo hablar por la cámara.', 'error');
    render();
  }

  // Apretar y soltar (dedo o ratón): soltar en cualquier parte termina
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest && e.target.closest('[data-accion=vivo-hablar]');
    if (!b || b.disabled) return;
    e.preventDefault();
    empezarHablar();
  });
  ['pointerup', 'pointercancel'].forEach((t) => document.addEventListener(t, () => {
    if (!vivo.habla) return;
    terminarHablar();
    render();
  }));
  window.addEventListener('blur', () => { if (vivo.habla) { terminarHablar(); render(); } });
  window.addEventListener('pagehide', () => { terminarHablar(); soltarMicrofonos(); });
  document.addEventListener('contextmenu', (e) => { if (e.target.closest && e.target.closest('[data-accion=vivo-hablar]')) e.preventDefault(); });

  function grabarVivo() {
    const id = vivo.sel;
    const s = sesionDe(id);
    if (!s || !s.stream || s.estado !== 'en_vivo' || vivo.rec) return;
    if (!window.MediaRecorder) { nota('Este celular no puede grabar el video.', 'error'); return; }
    // Con el sonido de la cámara; si este celular no puede grabarlo (no arranca, o la grabación quedó vacía), sin él
    let rec, fuente, tipo;
    for (const conAudio of vivo.grabarSinAudio ? [false] : [true, false]) {
      fuente = fuenteGrabacion(id, s, conAudio);
      const tipos = fuente.conAudio ? TIPOS_GRABACION_SONIDO : TIPOS_GRABACION;
      tipo = tipos.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      // La cámara manda ~0.25 Mbps (su video ligero): grabarlo a más solo hace el archivo más pesado, no más nítido.
      // 0.5 Mbps: 5 minutos ≈ 19 MB en el celular (con 0.8 eran ~30 MB). El sonido de la cámara es de teléfono (8 kHz):
      // con 48 kbps sobra (+2 MB en 5 minutos)
      const opciones = { videoBitsPerSecond: 500000 };
      if (fuente.conAudio) opciones.audioBitsPerSecond = 48000;
      if (tipo) opciones.mimeType = tipo;
      try {
        rec = new MediaRecorder(fuente.stream, opciones);
        rec.start(1000);
        break;
      } catch (e) {
        rec = null;
        fuente.parar();
        if (!fuente.conAudio) break;
      }
    }
    if (!rec) {
      nota('Este celular no pudo empezar a grabar.', 'error');
      return;
    }
    const trozos = [];
    const c = camDe(id);
    const desde = Date.now();
    // La miniatura de «Videos» (v148): un cuadro del video en vivo a 1 s de empezar (lo mismo que se graba). Sacarla
    // después del archivo no salía en muchos celulares (el WebM de Android ni siquiera dice cuánto dura)
    let portada = null;
    setTimeout(() => {
      const v = videoDe(id);
      if (vivo.rec === rec && v && v.videoWidth) portada = jpegDe(v, v.videoWidth, v.videoHeight).catch(() => null);
    }, 1000);
    // Con 1080p elegido, la PC graba además el video completo de la cámara (grabacion_hd.py) y llega a «Videos» solo
    // a este celular. Lo de aquí sigue igual, por si algo falla. «sigue» cada 10 s: si se sale de la app, la PC para
    let conHd = false;
    if (c && prefs.videosHd && prefs.avisosCamara && hayVideoHd() && miTel && cliente && cliente.connected) {
      const sesion = Math.random().toString(36).slice(2, 12);
      const mandar = (accion) => {
        if (cliente && cliente.connected) cliente.publish(temaDe(c) + 'cmd', 'grabar:' + JSON.stringify({ sesion, accion, tel: miTel }), { qos: 1 });
      };
      mandar('empezar');
      vivo.recHd = { mandar, reloj: setInterval(() => mandar('sigue'), 10000) };
      conHd = true;
    }
    rec.ondataavailable = (e) => { if (e.data && e.data.size) trozos.push(e.data); };
    let fallo = '';
    rec.onerror = (e) => { fallo = (e && e.error && e.error.name) || 'error'; };
    // El último trozo puede llegar después de «stop» (Safari): el archivo se arma un momento después
    // Va sola a «Videos», marcada «Manual» (el usuario, 2026-12-11: «tiene que salir en videos, algún marcador de que
    // es manual», y no quedarse en la pantalla de la cámara sin poder verla). Si este celular no puede guardar videos
    // (modo privado), queda abajo en «Grabaciones sin guardar», como antes
    const conAudio = fuente.conAudio;
    rec.onstop = () => setTimeout(async () => {
      fuente.parar();
      const t = (rec.mimeType || tipo || 'video/webm').split(';')[0];
      const blob = new Blob(trozos, { type: t });
      const ms = Date.now() - desde;
      anotarGrabacion({ tipo: rec.mimeType || tipo, conAudio, bytes: blob.size, ms, fallo });
      if (blob.size) {
        const g = { blob, tipo: t, ms, t: desde, cam: c ? c.id : '', nombre: nombreVideo(c, desde, t), audio: conAudio,
          portada: await portada };
        if (await guardarGrabacionEnVideos(g)) {
          nota(conHd ? 'Grabación guardada en «Videos». La de 1080p llega ahí en un momento.' : 'Grabación guardada en «Videos».');
        } else {
          vivo.grabaciones.unshift(g);
          nota('Grabación lista: guárdala en el celular.');
        }
      } else {
        // Grabó un rato con sonido y no salió nada: la próxima, sin el sonido (cortada enseguida, no es por el sonido)
        if (conAudio && ms > 1500) vivo.grabarSinAudio = true;
        nota(`La grabación quedó vacía${fallo ? ` (${fallo})` : ''}. Inténtalo otra vez.`, 'error');
      }
      render();
    }, 400);
    vivo.rec = rec;
    vivo.recCam = id;
    vivo.recDesde = desde;
    vivo.recReloj = setInterval(() => { const el = $('#vivoReloj'); if (el) el.textContent = mmss(Date.now() - desde); }, 500);
    vivo.recFin = setTimeout(() => {
      if (vivo.rec !== rec) return;
      detenerGrabacion();
      nota('La grabación llegó a 5 minutos: se detuvo sola.');
    }, GRABACION_MAX_MS);
    render();
  }

  function detenerGrabacion() {
    const rec = vivo.rec;
    if (!rec) return;
    vivo.rec = null;
    if (vivo.recHd) {
      clearInterval(vivo.recHd.reloj);
      vivo.recHd.mandar('parar');
      vivo.recHd = null;
    }
    clearInterval(vivo.recReloj);
    clearTimeout(vivo.recFin);
    try { if (rec.state !== 'inactive') rec.stop(); } catch (e) { /* nada */ }
  }

  function nombreVideo(c, t, tipo) {
    const d = new Date(t);
    const dos = (n) => String(n).padStart(2, '0');
    const quien = variasCamaras() && c
      ? '-' + nombreCamara(c).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
      : '';
    return `blok${quien}-${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}-${dos(d.getHours())}${dos(d.getMinutes())}${dos(d.getSeconds())}.${tipo.includes('mp4') ? 'mp4' : 'webm'}`;
  }

  // «Foto»: lo que se ve en el monitor, en la galería del celular (como la captura de la app Tapo). Todo en el mismo
  // toque (sin esperas), para que el iPhone deje abrir «Compartir → Guardar imagen».
  function fotoDelVivo() {
    const v = videoDe(vivo.sel);
    if (!v || !v.videoWidth) { nota('Todavía no llega el video.', 'error'); return; }
    const lienzo = document.createElement('canvas');
    lienzo.width = v.videoWidth;
    lienzo.height = v.videoHeight;
    lienzo.getContext('2d').drawImage(v, 0, 0);
    const bin = atob(lienzo.toDataURL('image/jpeg', 0.92).split(',')[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const m = v.closest('.monitor');
    if (m) { m.classList.remove('monitor--foto'); void m.offsetWidth; m.classList.add('monitor--foto'); }
    const c = camDe(vivo.sel);
    const quien = c && variasCamaras() ? '-' + nombreCamara(c).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : '';
    guardarFoto(new Blob([bytes], { type: 'image/jpeg' }), nombreFoto('blok' + quien, 0));
  }

  // Cómo salió cada grabación (diag/grabar, retenido, como diag/hablar): si el sonido de la cámara no queda en las
  // del iPhone, se sabe por aquí (con sonido y vacía: la próxima va sin él, vivo.grabarSinAudio)
  const diagGrabar = [];
  function anotarGrabacion(d) {
    diagGrabar.unshift({ t: Math.round(Date.now() / 1000), ...d, ms: Math.round(d.ms) });
    diagGrabar.length = Math.min(diagGrabar.length, 10);
    try {
      if (cliente && cliente.connected) {
        cliente.publish(base() + 'diag/grabar', JSON.stringify({ version: VERSION, ua: navigator.userAgent, veces: diagGrabar }),
          { qos: 0, retain: true });
      }
    } catch (e) { /* sin conexión */ }
  }

  // La grabación de «Grabar» a «Videos» (en este celular, como los de la alarma; la PC ni se entera): marcada manual,
  // con su tipo (MP4 en el iPhone, WebM en otros) y si lleva sonido. Ya «vista»: la grabó él, no es un aviso nuevo
  async function guardarGrabacionEnVideos(g) {
    try {
      const datos = await g.blob.arrayBuffer();
      const id = `manual-${g.t.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const meta = { id, cam: g.cam, casa: prefs.codigo, t: g.t / 1000, s: Math.round(g.ms / 100) / 10, bytes: datos.byteLength,
        manual: true, tipo: g.tipo, audio: !!g.audio, fotos: false, visto: true };
      if (g.portada && g.portada.byteLength) meta.portada = g.portada;
      await guardarVideoLocal(meta, datos, null);
      videosLocales.set(id, meta);
      setTimeout(hacerPortadas, 500);
      return true;
    } catch (e) {
      return false;
    }
  }

  function guardarGrabacion(i) {
    const g = vivo.grabaciones[i];
    if (!g) return;
    guardarArchivo(g.blob, g.nombre, g.tipo, 'Video descargado.', () => {
      vivo.grabaciones = vivo.grabaciones.filter((x) => x !== g);
      render();
    });
  }

  function seccionVivo(c) {
    const deAhora = c.instantaneaUrl && c.fotoPedidaEn >= miradaDesde; // pedida en esta visita a la cámara
    const hora = deAhora && c.instantaneaT ? new Date(c.instantaneaT).toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' }) : '';
    return `<section class="grupo">
      <h2 class="rotulo-seccion">Lo que ve ahora</h2>
      ${boton({ accion: 'ir-envivo-camara', tipo: 'fuerte', ic: 'camara', deshabilitado: !puedeVerse(c), texto: 'Ver en vivo' })}
      ${deAhora ? `<div class="foto-marco"><img class="camara-foto" src="${c.instantaneaUrl}" alt="Foto de la cámara${hora ? ` de las ${hora}` : ''}">
        <span class="vivo-insignia vivo-insignia--foto">${icono('imagen', 'ic--16')}Foto${hora ? ` · ${hora}` : ''}</span></div>
        ${boton({ accion: 'guardar-foto-ahora', texto: 'Guardar foto en la galería', tipo: 'suave', ic: 'descargar' })}` : ''}
      ${boton({ accion: 'instantanea', tipo: 'suave', ic: 'imagen',
                texto: c.instantaneaPedida ? 'Pidiendo la foto…' : deAhora ? 'Tomar otra foto' : 'Ver foto de ahora',
                deshabilitado: !enLinea(c) || !!c.instantaneaPedida })}
    </section>`;
  }

  /* ---------- Pantalla de vigilancia (#envivo) ----------
     Pedido del usuario (2026-12-08): en Inicio un solo botón, y que el video se abra en una pantalla aparte «con diseño
     de vigilancia», sin tarjetas. A oscuras y sin las barras de la app. Todas las cámaras a la vez en una grilla (las 2
     del paquete, una debajo de la otra en el celular; lado a lado en pantallas anchas), cada una con su nombre DEBAJO:
     encima del video no va ningún texto (la cámara ya pone su hora). La elegida lleva las esquinas verdes: Hablar,
     Escuchar, Foto y Grabar van a ella. Al entrar se piden todas; al salir (o salir de BloK) se cierran; a los 10
     minutos, también.
     Desde la pantalla de UNA cámara, «Ver en vivo» abre solo esa, como antes de la grilla (pedido del usuario,
     2026-12-08): la misma pantalla, con un solo video y su nombre debajo. El botón de Inicio sigue abriendo todas. */
  const puedeVerse = (c) => !!c && enLinea(c) && conSenal(c); // sin señal de la cámara, el video tampoco llegaría
  const camaraParaVer = () => (puedeVerse(camVista()) ? camVista() : camaras().find(puedeVerse) || null);
  const camarasVivo = () => { const c = vivo.sola && camDe(vivo.sola); return c ? [c] : camaras(); }; // las de la pantalla
  const dos2 = (n) => String(n).padStart(2, '0');
  function horaMonitor() {
    const d = new Date();
    return `${dos2(d.getDate())}/${dos2(d.getMonth() + 1)}/${d.getFullYear()} ${dos2(d.getHours())}:${dos2(d.getMinutes())}:${dos2(d.getSeconds())}`;
  }
  setInterval(() => {
    if (st.vista !== 'envivo') return;
    const h = horaMonitor();
    document.querySelectorAll('[data-hora]').forEach((el) => { el.textContent = el.dataset.hora === 'corta' ? h.slice(11) : h; });
  }, 1000);

  // Abre las cámaras que se pueden ver y todavía no tienen video (las que quedaron con error o cerradas esperan su ▶)
  function iniciarVigilancia(entrando) {
    if (st.vista !== 'envivo') return;
    if (entrando) {
      vivo.auto = true;
      vivo.reintentos = {};
      const c = (vivo.sola && camDe(vivo.sola)) || camaraParaVer();
      vivo.sel = (c || camVista()).id;
    }
    if (!vivo.auto) return;
    camarasVivo().filter((c) => puedeVerse(c) && !sesionDe(c.id)).forEach((c) => verEnVivo(c));
  }

  function recuadroVivo(c, elegida, varias) {
    const s = sesionDe(c.id);
    const activo = abierta(s);
    const enVivo = activo && s.estado === 'en_vivo';
    const nombre = variasCamaras() ? nombreCamara(c) : 'Cámara';
    const grabandoAqui = !!vivo.rec && vivo.recCam === c.id;
    const hablandoAqui = !!vivo.hablaEstado && !!vivo.habla && vivo.habla.cam === c.id;
    const tono = !conectadoAlServidor() || !c.conexion ? '' : conSenal(c) ? ' monitor-pie--en-linea' : ' monitor-pie--fuera';
    const parado = activo && !!s.bloqueado; // el iPhone no lo dejó arrancar solo: ▶ encima, con un toque arranca
    const estado = hablandoAqui ? (vivo.hablaEstado === 'abriendo' ? 'Abriendo tu micrófono…' : 'Hablando por la cámara')
      : parado ? 'Toca ▶ para ver' : enVivo ? 'En vivo' : activo ? 'Conectando…' : !puedeVerse(c) ? textoCamara(c)
        : !s ? '' : s.estado === 'error' ? 'Sin video' : 'Cerrada';
    const esquinas = elegida && varias ? '<span class="monitor-esquina monitor-esquina--1"></span><span class="monitor-esquina monitor-esquina--2"></span><span class="monitor-esquina monitor-esquina--3"></span><span class="monitor-esquina monitor-esquina--4"></span>' : '';
    const elegir = varias ? ` role="button" tabindex="0" aria-pressed="${elegida}" aria-label="Elegir ${esc(nombre)}" data-accion="vivo-elegir" data-camara="${esc(c.id)}"` : '';
    // La misma estructura conectando y en vivo (solo hidden): así el <video> es el mismo y no se corta
    const dentro = activo
      ? `<video data-vivo="${esc(c.id)}" class="vivo-video" playsinline autoplay muted></video>${VIVO_LIENZO
           ? `<canvas data-lienzo="${esc(c.id)}" class="vivo-lienzo" width="640" height="360" aria-hidden="true"></canvas>` : ''}
         <div class="vivo-capa${parado ? ' vivo-capa--parado' : ''}"${enVivo && !parado ? ' hidden' : ''}>${parado
          ? `<button type="button" class="monitor-play" data-accion="vivo-reanudar" aria-label="Ver ${esc(nombre)} en vivo">${icono('play')}</button>`
          : escudoCargando()}</div>`
      : `<div class="monitor-centro">${puedeVerse(c)
          ? `<button type="button" class="monitor-play" data-accion="vivo-ver" data-camara="${esc(c.id)}" aria-label="Ver ${esc(nombre)} en vivo">${icono('play')}</button>
             ${s && s.mensaje ? `<p class="monitor-texto${s.estado === 'error' ? ' monitor-texto--error' : ''}">${esc(s.mensaje)}</p>` : ''}`
          : `<span class="monitor-apagado">${icono('videoApagado')}</span>`}</div>`;
    return `<div class="monitor-caja${elegida ? ' monitor-caja--elegida' : ''}">
      <div class="vivo monitor${activo ? '' : ' monitor--quieto'}"${elegir}>
        ${dentro}${esquinas}
        ${elegida && enVivo && !parado ? `<button type="button" class="vivo-completa" data-accion="vivo-completa" aria-label="Ver ${esc(nombre)} en pantalla completa">${icono('maximizar', 'ic--20')}</button>` : ''}
      </div>
      <div class="monitor-pie${tono}">
        <span class="monitor-pie-punto"></span><span class="monitor-pie-nombre">${esc(nombre)}</span>
        <span class="monitor-pie-estado">${esc(estado)}</span>
        ${grabandoAqui ? `<span class="monitor-pie-rec"><span class="vivo-punto"></span>REC <span id="vivoReloj">${mmss(Date.now() - vivo.recDesde)}</span></span>` : ''}
      </div>
    </div>`;
  }

  function vistaEnVivo() {
    const lista = camarasVivo();
    const varias = lista.length > 1;
    if (!lista.some((c) => c.id === vivo.sel)) vivo.sel = ((lista.length === 1 ? lista[0] : camaraParaVer()) || camVista()).id;
    const sel = camDe(vivo.sel);
    const enVivo = enVivoSel();
    const grabando = !!vivo.rec;
    const hablando = !!vivo.hablaEstado;
    const micApagado = vivo.sonido && sel.dispositivo && sel.dispositivo.microfono === false;
    return `<div class="vigilancia">
      <header class="vigilancia-barra">
        <a class="vigilancia-salir" href="#${st.envivoDesde || 'inicio'}" aria-label="Salir de la vigilancia en vivo">${icono('derecha')}</a>
        <h1 class="vigilancia-titulo">Vigilancia en vivo</h1>
        <span class="vigilancia-hora" data-hora="corta">${horaMonitor().slice(11)}</span>
      </header>
      <div class="monitores${lista.length > 2 ? ' monitores--varias' : lista.length === 1 ? ' monitores--una' : ''}">${lista.map((c) => recuadroVivo(c, c.id === sel.id, varias)).join('')}</div>
      ${seccionGrabaciones()}
      <div class="vigilancia-controles">
      ${varias ? `<p class="vigilancia-pista">Los botones de abajo son para <strong>${esc(nombreCamara(sel))}</strong>. Toca ${lista.length > 2 ? 'otra cámara' : 'la otra cámara'} para cambiar.</p>` : ''}
      <div class="vivo-acciones">
        <button type="button" class="accion accion--vivo${hablando ? ' accion--hablando' : ''}" data-accion="vivo-hablar" aria-pressed="${hablando}"${enVivo ? '' : ' disabled'}>
          <span class="accion-circulo">${icono('microfono')}</span><span>${hablando ? 'Suelta para terminar' : 'Mantén para hablar'}</span></button>
        <button type="button" class="accion accion--vivo${vivo.sonido ? ' accion--activa' : ''}" data-accion="vivo-sonido" aria-pressed="${vivo.sonido}">
          <span class="accion-circulo">${icono(vivo.sonido ? 'volumen' : 'volumenX')}</span><span>${vivo.sonido ? 'Escuchando' : 'Escuchar'}</span></button>
        <button type="button" class="accion accion--vivo" data-accion="vivo-foto"${enVivo ? '' : ' disabled'}><span class="accion-circulo">${icono('imagen')}</span><span>Foto</span></button>
        ${grabando
          ? `<button type="button" class="accion accion--vivo accion--grabando" data-accion="vivo-detener"><span class="accion-circulo">${icono('detener')}</span><span>Detener</span></button>`
          : `<button type="button" class="accion accion--vivo" data-accion="vivo-grabar"${enVivo ? '' : ' disabled'}><span class="accion-circulo">${icono('grabar')}</span><span>Grabar</span></button>`}
      </div>
      <p class="vivo-nota">${micApagado
        ? 'No se oye nada: el micrófono de la cámara está apagado. Actívalo en Ajustes de la cámara → Micrófono.'
        : 'Tu micrófono solo se abre mientras aprietas «Hablar». Fotos y videos quedan solo en este celular.'}</p>
      </div>
    </div>`;
  }

  function seccionGrabaciones() {
    if (!vivo.grabaciones.length) return '';
    return `<section class="grupo">
      <h2 class="rotulo-seccion">Grabaciones sin guardar</h2>
      <div class="lista">${vivo.grabaciones.map((g, i) => {
        const c = camDe(g.cam);
        const hora = new Date(g.t).toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' });
        return `<div class="fila">
          <span class="fila-icono">${icono('camara')}</span>
          <span class="fila-texto"><span class="fila-titulo">Video de ${mmss(g.ms)}</span><span class="fila-sub">${variasCamaras() && c ? esc(nombreCamara(c)) + ' · ' : ''}${esc(hora)} · ${(g.blob.size / 1e6).toFixed(1)} MB</span></span>
          <button type="button" class="vivo-guardar" data-accion="vivo-guardar" data-i="${i}">Guardar</button>
          <button type="button" class="vivo-redondo" data-accion="vivo-borrar" data-i="${i}" aria-label="Borrar esta grabación">${icono('basura', 'ic--20')}</button>
        </div>`;
      }).join('')}</div>
      <p class="vivo-nota">Se pierden si cierras BloK sin guardarlas. En el iPhone: Guardar → «Guardar video» (queda en Fotos).</p>
    </section>`;
  }

  /* ---------- Videos de la alarma (grabacion.py en la PC) ----------
     Cuando suena la sirena, la PC graba el video ligero de esa cámara desde unos segundos antes del pitido (lo que lo
     activó) hasta que ya no se mueve nada. Si la cámara reconoce a alguien de la familia, lo borra sin mandarlo
     (pedido del usuario, 2026-12-10). Ningún video queda en la PC ni en el servidor: la PC lo tiene cifrado en su
     memoria (la clave sale de la contraseña de la casa, como los perfiles) y lo anuncia en «videos»; la app lo pide
     ('video:{id}'), lo recibe en trozos por <cámara>/video/<id>, lo descifra y lo guarda en este celular (IndexedDB:
     los datos en «meta», el video en «mp4»). Ya guardado, 'video-ok:{id, tel}': la PC lo borra de su memoria cuando lo
     tienen todos los teléfonos con avisos (o a las 24 h). Se ve en el Historial.
     Si la PC anuncia un hub (v.hub, Oracle: hub/videos.py en la PC), se baja de ahí: este celular inventa un pase, se lo
     manda a la PC ('video:{id, pase}') y lo baja de v.hub/v/<pase> por HTTPS; el hub lo pasa de la PC sin guardarlo y
     no puede verlo (va cifrado). Si falla, ese video otra vez por MQTT. Por qué: el plan gratis del servidor MQTT trae
     1 GB al mes para todas las casas y, pasado eso, se detiene todo BloK (2026-12-10). */
  const VIDEO_ESPERA_MS = 30000;   // sin trozos nuevos en este tiempo: se vuelve a intentar en un minuto
  const videosLocales = new Map(); // id → {id, cam, casa, t, s, bytes}: los que ya están en este celular (sin el video)
  const videosBajando = new Map(); // id → {id, cam, t, s, tema, partes, total, llegaron, timer}
  const videosFallidos = new Map(); // id → cuándo falló
  const hubFallos = new Map();      // id → cuántas veces falló por el hub (con una, ese video va por MQTT)
  const HUB_ESPERA_MS = 60000;      // sin datos nuevos del hub (que espera a la PC hasta 45 s): se corta
  let miTel = '';                   // cómo se llama este teléfono para la PC (idTelefono): los de «Grabar» son solo suyos
  let miTelDe = null;               // de qué suscripción a los avisos se sacó

  /* Videos en 1080p (grabacion_hd.py en la PC; pedido del usuario, 2026-12-10: «que la familia pueda elegir si recibe
     640p o 1080p»). Cada teléfono elige en Ajustes (prefs.videosHd, se lo dice a la PC con su suscripción a los avisos).
     El normal llega siempre y primero (tiene los 5 s de antes del pitido); el de 1080p (v.hd, se llama como el normal +
     «-hd», v.de) llega después, solo por el hub (pesa ~10 veces más) y va en la misma ventana de la galería. Los de
     «Grabar» en el video en vivo (v.para) son solo del teléfono que grabó. */
  const hayVideoHd = () => !!(casa().avisos && casa().avisos.video_hd); // la PC lo ofrece
  function quiereVideo(v) {
    if (v.para) return !!miTel && v.para.includes(miTel);
    if (v.hd) return !!prefs.videosHd && !!v.hub;
    return true;
  }
  const hdDe = (id) => videosLocales.get(id + '-hd') || null;
  const esParteDe = (m) => !!(m.hd && m.de && videosLocales.has(m.de)); // va en la ventana de su video normal
  let videosCargados = false;
  let videosDb = null;
  let videoAbierto = null;         // {id, blob, url} el que se está viendo
  // Elegir varios (v106, el usuario: «que en video esté la opción de seleccionar, así puedo borrar o guardar varios
  // videos de una vez»): null = como siempre (tocar abre el video); un Set = los elegidos (tocar elige o quita)
  let seleccion = null;
  let guardandoVarios = null;      // {ids, archivos}: ya leídos, para compartirlos en el mismo toque
  // La foto de muestra de cada video en la galería (portada): un cuadro de un poco después del pitido (el video empieza
  // 5 s antes: ahí ya se ve lo que lo activó). Desde la v148 viene hecha de la PC dentro del video (separarFotos); la de
  // «Grabar» se toma del video en vivo. Se guarda con el video (meta.portada, JPEG)
  const PORTADA_S = 5.8;
  const PORTADA_ANCHO = 480;
  const portadas = new Map();      // id → URL (blob:) de la portada, para la galería y el reproductor
  // id → veces que este celular no pudo sacarla (v148: una segunda vez con más tiempo, para los celulares lentos; si
  // tampoco, se queda la ventana oscura con el ▶ hasta que se vuelva a abrir la app)
  const portadasFallidas = new Map();
  let portadaEnCurso = false;

  function baseVideos() {
    if (!videosDb) {
      videosDb = new Promise((ok, mal) => {
        const r = indexedDB.open('blok-videos', 2);
        r.onupgradeneeded = () => {
          const db = r.result;
          if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('mp4')) db.createObjectStore('mp4');
          // v105: la foto del intruso de cada video ({foto, cara}), aparte de «meta» (que se carga entera al abrir)
          if (!db.objectStoreNames.contains('fotos')) db.createObjectStore('fotos');
        };
        r.onsuccess = () => {
          r.result.onversionchange = () => { r.result.close(); videosDb = null; }; // que una versión nueva pueda abrirla
          ok(r.result);
        };
        r.onerror = () => mal(r.error);
      });
      videosDb.catch(() => { videosDb = null; });
    }
    return videosDb;
  }

  const hechoIdb = (r) => new Promise((ok, mal) => { r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
  const finIdb = (tx) => new Promise((ok, mal) => { tx.oncomplete = ok; tx.onerror = () => mal(tx.error); tx.onabort = () => mal(tx.error); });

  async function cargarVideosLocales() {
    try {
      const db = await baseVideos();
      const todos = await hechoIdb(db.transaction('meta').objectStore('meta').getAll());
      todos.forEach((m) => videosLocales.set(m.id, m));
    } catch (e) { /* sin IndexedDB (modo privado): los videos no se pueden guardar en este celular */ }
    videosCargados = true;
    render();
    bajarVideos();
    setTimeout(hacerPortadas, 1500);
  }

  async function guardarVideoLocal(meta, mp4, fotos) {
    const db = await baseVideos();
    const tx = db.transaction(['meta', 'mp4', 'fotos'], 'readwrite');
    tx.objectStore('mp4').put(mp4, meta.id);
    if (fotos) tx.objectStore('fotos').put(fotos, meta.id);
    tx.objectStore('meta').put(meta);
    await finIdb(tx);
    // Que el teléfono no lo borre solo cuando le falta espacio (si lo permite)
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  }

  async function leerVideoLocal(id) {
    const db = await baseVideos();
    return hechoIdb(db.transaction('mp4').objectStore('mp4').get(id));
  }

  async function leerFotosVideo(id) {
    const db = await baseVideos();
    return hechoIdb(db.transaction('fotos').objectStore('fotos').get(id));
  }

  /* La foto del intruso viene DENTRO del video (grabacion.con_fotos en la PC): una caja «uuid» al final del MP4 que los
     reproductores saltan. Aquí se separa: el video queda como siempre y la foto (y su cara de cerca) se guarda con él.
     Pedido del usuario (2026-12-11): «que cuando presione el video se abra el video y abajo la foto del sujeto, así se
     pueden guardar ambas cosas de un solo y así el video y la foto se guardan en un mismo lugar». */
  const FOTOS_UUID = 'BloK-fotos-v1\0\0\0';
  // v148: también la miniatura de «Videos», hecha en la PC (grabacion.con_portada: la caja «BloK-portada-v1» con un
  // JPEG). Hasta la v147 la sacaba cada celular abriendo el video escondido, y en muchos no salía (el usuario,
  // 2026-12-18: «en diferentes celulares, y también en el mío, los videos no tienen miniatura»)
  const PORTADA_UUID = 'BloK-portada-v1\0';
  function separarFotos(buf) {
    const u8 = new Uint8Array(buf);
    const dv = new DataView(buf);
    const quitar = [];
    let foto = null;
    let cara = null;
    let portada = null;
    let i = 0;
    while (i + 8 <= u8.length) {
      let tam = dv.getUint32(i);
      if (tam === 1 && i + 16 <= u8.length) tam = dv.getUint32(i + 8) * 4294967296 + dv.getUint32(i + 12);
      else if (tam === 0) tam = u8.length - i;
      if (tam < 8 || i + tam > u8.length) break;
      const tipo = String.fromCharCode(u8[i + 4], u8[i + 5], u8[i + 6], u8[i + 7]);
      const marca = tipo === 'uuid' && tam >= 24 ? String.fromCharCode(...u8.subarray(i + 8, i + 24)) : '';
      if (marca === FOTOS_UUID && tam >= 32) {
        const j = i + 24;
        const n = dv.getUint32(j);
        const m = j + 8 + n <= i + tam ? dv.getUint32(j + 4 + n) : -1;
        if (m >= 0 && j + 8 + n + m <= i + tam) {
          foto = n ? buf.slice(j + 4, j + 4 + n) : null;
          cara = m ? buf.slice(j + 8 + n, j + 8 + n + m) : null;
          quitar.push([i, i + tam]);
        }
      } else if (marca === PORTADA_UUID && tam > 24) {
        portada = buf.slice(i + 24, i + tam);
        quitar.push([i, i + tam]);
      }
      i += tam;
    }
    if (!quitar.length) return { mp4: buf, foto: null, cara: null, portada: null };
    const mp4 = new Uint8Array(u8.length - quitar.reduce((s, [a, b]) => s + b - a, 0));
    let o = 0;
    let desde = 0;
    for (const [a, b] of quitar) {
      mp4.set(u8.subarray(desde, a), o);
      o += a - desde;
      desde = b;
    }
    mp4.set(u8.subarray(desde), o);
    return { mp4: mp4.buffer, foto, cara, portada };
  }

  async function borrarVideoLocal(id) {
    const db = await baseVideos();
    const tx = db.transaction(['meta', 'mp4', 'fotos'], 'readwrite');
    tx.objectStore('fotos').delete(id);
    tx.objectStore('mp4').delete(id);
    tx.objectStore('meta').delete(id);
    await finIdb(tx);
  }

  const videosBorrados = () => (Array.isArray(prefs.videosBorrados) ? prefs.videosBorrados : []);
  const largoVideo = (s) => { const n = Math.max(0, Math.round(s || 0)); return n < 60 ? `${n} s` : `${Math.floor(n / 60)} min ${String(n % 60).padStart(2, '0')} s`; };
  const videoEnLaPc = (id) => camaras().some((c) => (c.videos || []).some((v) => v.id === id));

  // De a uno (cuida los datos del celular): el primero que falte de cualquier cámara
  function bajarVideos() {
    if (!videosCargados || !cliente || !cliente.connected || videosBajando.size) return;
    if (miTelDe !== (prefs.camSuscripcion || '')) { // (una vez por suscripción)
      const de = prefs.camSuscripcion || '';
      idTelefono().then((t) => { miTel = t; miTelDe = de; bajarVideos(); });
      return;
    }
    const borrados = videosBorrados();
    for (const hd of [false, true]) { // primero los normales (rápidos, con lo de antes del pitido), después los 1080p
      for (const c of camaras()) {
        for (const v of c.videos || []) {
          if (!!v.hd !== hd || !quiereVideo(v)) continue;
          if (videosLocales.has(v.id) || borrados.includes(v.id) || Date.now() - (videosFallidos.get(v.id) || 0) < 60000) continue;
          pedirVideo(c, v);
          return;
        }
      }
    }
  }

  function pedirVideo(c, v) {
    if (v.hub && (v.hd || !hubFallos.get(v.id))) {
      pedirPorHub(c, v);
      return;
    }
    if (v.hd) return; // el de 1080p nunca por MQTT
    const tema = temaDe(c) + 'video/' + v.id;
    const b = { id: v.id, cam: c.id, t: v.t, s: v.s, tema, partes: [], total: v.partes, llegaron: 0, timer: 0,
      familia: v.familia || '' };
    videosBajando.set(v.id, b);
    const cli = cliente;
    cli.subscribe(tema, { qos: 1 }, (err) => {
      if (err) falloVideo(v.id);
      else cli.publish(temaDe(c) + 'cmd', 'video:' + JSON.stringify({ id: v.id }), { qos: 1 });
    });
    esperarTrozo(b);
    render();
  }

  function pedirPorHub(c, v) {
    const pase = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join('');
    const ctrl = new AbortController();
    const b = { id: v.id, cam: c.id, t: v.t, s: v.s, total: v.n, llegaron: 0, hub: true, timer: 0,
      hd: !!v.hd, de: v.de || '', manual: !!v.manual, familia: v.familia || '' };
    const vigilar = () => {
      clearTimeout(b.timer);
      b.timer = setTimeout(() => ctrl.abort(), HUB_ESPERA_MS);
    };
    videosBajando.set(v.id, b);
    vigilar();
    cliente.publish(temaDe(c) + 'cmd', 'video:' + JSON.stringify({ id: v.id, pase }), { qos: 1 });
    render();
    (async () => {
      const r = await fetch(v.hub + '/v/' + pase, { signal: ctrl.signal, cache: 'no-store', credentials: 'omit' });
      if (!r.ok || !r.body) throw new Error('hub ' + r.status);
      const todo = new Uint8Array(v.n);
      const lector = r.body.getReader();
      for (;;) {
        const { done, value } = await lector.read();
        if (done) break;
        if (b.llegaron + value.length > v.n) throw new Error('más largo de lo anunciado');
        todo.set(value, b.llegaron);
        b.llegaron += value.length;
        vigilar();
        pintarProgreso(b);
      }
      if (b.llegaron !== v.n) throw new Error('incompleto');
      clearTimeout(b.timer);
      await guardarVideoCifrado(b, todo);
    })().catch(() => {
      clearTimeout(b.timer);
      if (videosBajando.get(v.id) !== b) return;
      videosBajando.delete(v.id);
      if (v.hd) videosFallidos.set(v.id, Date.now()); // el de 1080p: otra vez por el hub en un minuto
      else hubFallos.set(v.id, (hubFallos.get(v.id) || 0) + 1); // el normal: ahora por MQTT
      render();
      setTimeout(bajarVideos, v.hd ? 61000 : 0);
    });
  }

  function esperarTrozo(b) {
    clearTimeout(b.timer);
    b.timer = setTimeout(() => falloVideo(b.id), VIDEO_ESPERA_MS);
  }

  function falloVideo(id) {
    const b = videosBajando.get(id);
    if (!b) return;
    clearTimeout(b.timer);
    try { if (cliente) cliente.unsubscribe(b.tema); } catch (e) { /* ya no estaba */ }
    videosBajando.delete(id);
    videosFallidos.set(id, Date.now());
    render();
    setTimeout(bajarVideos, 61000);
  }

  // Un trozo: «BKV1» + n.º (u32) + total (u32) + datos
  function trozoVideo(id, datos) {
    const b = videosBajando.get(id);
    if (!b || !datos || datos.length < 12) return;
    const u8 = new Uint8Array(datos.buffer, datos.byteOffset, datos.byteLength);
    if (u8[0] !== 66 || u8[1] !== 75 || u8[2] !== 86 || u8[3] !== 49) return;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const k = dv.getUint32(4);
    const total = dv.getUint32(8);
    if (!total || k >= total) return;
    b.total = total;
    if (!b.partes[k]) {
      b.partes[k] = u8.slice(12);
      b.llegaron += 1;
      pintarProgreso(b);
    }
    esperarTrozo(b);
    if (b.llegaron === b.total) terminarVideo(b);
  }

  async function claveVideos() {
    const tx = new TextEncoder();
    const material = await crypto.subtle.importKey('raw', tx.encode('blok:' + (prefs.clave || '')), 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: tx.encode('blok-videos:' + prefs.codigo), info: tx.encode('v1') },
      material, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  }

  // Cómo se llama este teléfono para la PC: los primeros 8 bytes del SHA-256 de su suscripción a los avisos (la PC
  // borra el video cuando lo tienen todos los teléfonos con avisos). Sin avisos, '' (no cuenta).
  async function idTelefono() {
    try {
      const ep = prefs.camSuscripcion ? JSON.parse(prefs.camSuscripcion).endpoint : '';
      if (!ep) return '';
      const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ep)));
      return Array.from(h.slice(0, 8), (x) => x.toString(16).padStart(2, '0')).join('');
    } catch (e) {
      return '';
    }
  }

  async function terminarVideo(b) {
    clearTimeout(b.timer);
    try { if (cliente) cliente.unsubscribe(b.tema); } catch (e) { /* nada */ }
    const todo = new Uint8Array(b.partes.reduce((n, p) => n + p.length, 0));
    let o = 0;
    b.partes.forEach((p) => { todo.set(p, o); o += p.length; });
    await guardarVideoCifrado(b, todo);
  }

  // Ya llegó entero (por MQTT o por el hub): se descifra, se guarda en este celular y se le avisa a la PC
  async function guardarVideoCifrado(b, todo) {
    try {
      const descifrado = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: todo.slice(0, 12), additionalData: new TextEncoder().encode(b.id) },
        await claveVideos(), todo.slice(12));
      const { mp4, foto, cara, portada } = b.hd ? { mp4: descifrado } : separarFotos(descifrado);
      const meta = { id: b.id, cam: b.cam, casa: prefs.codigo, t: b.t, s: b.s, bytes: mp4.byteLength };
      if (portada && portada.byteLength) meta.portada = portada; // hecha en la PC: ya no hay que abrir el video
      if (b.familia) meta.familia = String(b.familia).slice(0, 60);  // «Guardar los videos de la familia»
      if (b.hd) Object.assign(meta, { hd: true, de: b.de || '', manual: !!b.manual });
      else Object.assign(meta, { fotos: !!foto, cara: !!cara });
      await guardarVideoLocal(meta, mp4, foto ? { foto, cara } : null);
      videosLocales.set(b.id, meta);
      videosBajando.delete(b.id);
      const c = camDe(b.cam);
      if (c && cliente && cliente.connected) {
        cliente.publish(temaDe(c) + 'cmd', 'video-ok:' + JSON.stringify({ id: b.id, tel: await idTelefono() }), { qos: 1 });
      }
    } catch (e) {
      videosBajando.delete(b.id);
      videosFallidos.set(b.id, Date.now());
      setTimeout(bajarVideos, 61000);
    }
    render();
    setTimeout(bajarVideos, 0);
    setTimeout(hacerPortadas, 0);
  }

  // Sin dibujar toda la pantalla por cada trozo: solo la barra y el texto de ese video en «En camino»
  function pintarProgreso(b) {
    const pct = b.total ? Math.round((100 * b.llegaron) / b.total) : 0;
    const barra = document.querySelector(`[data-progreso="${CSS.escape(b.id)}"]`);
    if (barra) barra.style.width = pct + '%';
    const texto = document.querySelector(`[data-progreso-texto="${CSS.escape(b.id)}"]`);
    if (texto) texto.textContent = `${b.hd ? '1080p: llegando' : 'Llegando'}… ${pct} %`;
  }

  const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
  function evento(el, nombre, ms) {
    return new Promise((ok, mal) => {
      const t = setTimeout(() => mal(new Error(nombre)), ms);
      el.addEventListener(nombre, () => { clearTimeout(t); ok(); }, { once: true });
    });
  }

  // Un cuadro (de un video, una foto o el video en vivo) como JPEG de PORTADA_ANCHO de ancho (ArrayBuffer), o null si
  // sale todo negro (el celular todavía no lo dibujó)
  async function jpegDe(fuente, ancho, alto) {
    if (!ancho || !alto) return null;
    const w = Math.min(PORTADA_ANCHO, ancho);
    const h = Math.max(2, Math.round((w * alto) / ancho));
    const lienzo = document.createElement('canvas');
    lienzo.width = w;
    lienzo.height = h;
    const g = lienzo.getContext('2d');
    g.drawImage(fuente, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    let suma = 0;
    let n = 0;
    for (let i = 0; i < px.length; i += 4 * 97) { suma += px[i] + px[i + 1] + px[i + 2]; n += 1; }
    if (!n || suma / n < 6) return null;
    const jpg = await new Promise((ok) => lienzo.toBlob(ok, 'image/jpeg', 0.75));
    return jpg ? jpg.arrayBuffer() : null;
  }

  // La foto del intruso guardada con el video, como miniatura (si sacarla del video no se pudo: los videos que llegaron
  // antes de la v148, en un celular lento o que no dibuja el video escondido)
  async function portadaDeFoto(id) {
    const f = await leerFotosVideo(id);
    if (!f || !f.foto) return null;
    const blob = new Blob([f.foto], { type: 'image/jpeg' });
    if (window.createImageBitmap) {
      const bmp = await createImageBitmap(blob);
      try { return await jpegDe(bmp, bmp.width, bmp.height); } finally { if (bmp.close) bmp.close(); }
    }
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return await jpegDe(img, img.naturalWidth, img.naturalHeight);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Un cuadro del video como JPEG (ArrayBuffer): para los videos que llegaron sin la miniatura de la PC (antes de la
  // v148). El <video> va sin sonido, de 2 px y casi transparente, pero DENTRO de la pantalla (fuera de ella, el iPhone
  // no lo dibuja); en iPhone a veces no dibuja nada sin haber reproducido antes: se reproduce y se pausa. Si sale todo
  // negro, no hay portada. lento: la segunda vez, con el triple de tiempo para cada paso (celulares lentos)
  async function sacarPortada(id, lento) {
    const x = lento ? 3 : 1;
    const datos = await leerVideoLocal(id);
    if (!datos) throw new Error('sin video');
    const m = videosLocales.get(id) || {};
    const url = URL.createObjectURL(new Blob([datos], { type: m.tipo || 'video/mp4' }));
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.setAttribute('aria-hidden', 'true');
    v.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:0.01;pointer-events:none';
    document.body.appendChild(v);
    try {
      const meta = evento(v, 'loadedmetadata', 8000 * x);
      v.src = url;
      await meta;
      await Promise.race([v.play().then(() => v.pause()), esperar(1500 * x)]).catch(() => {});
      v.pause();
      if (v.readyState < 2) await evento(v, 'loadeddata', 4000 * x).catch(() => {});
      const d = Number.isFinite(v.duration) ? v.duration : 0;
      const buscado = evento(v, 'seeked', 6000 * x);
      // (la grabación manual no tiene los 5 s de antes del pitido: su primer segundo)
      v.currentTime = Math.max(0, Math.min(m.manual && !m.hd ? 1 : PORTADA_S, d - 0.3));
      await buscado;
      await esperar(60 * x);
      const jpg = await jpegDe(v, v.videoWidth || 16, v.videoHeight || 9);
      if (!jpg) throw new Error('negra');
      return jpg;
    } finally {
      v.pause();
      v.removeAttribute('src');
      v.load();
      v.remove();
      URL.revokeObjectURL(url);
    }
  }

  // De a una, sin apuro: la primera que falte de esta casa (desde la v148 casi todas llegan hechas de la PC: estas son
  // las de antes y las de «Grabar» que no la tomaron). Primero las que nunca se intentaron; después, las que fallaron,
  // otra vez con más tiempo. Si del video no sale, la foto del intruso
  async function hacerPortadas() {
    if (portadaEnCurso || !videosCargados) return;
    const faltan = videosDeLaCasa().filter((x) => !x.portada && (portadasFallidas.get(x.id) || 0) < 2);
    const m = faltan.find((x) => !portadasFallidas.has(x.id)) || faltan[0];
    if (!m) return;
    portadaEnCurso = true;
    const veces = portadasFallidas.get(m.id) || 0;
    try {
      let jpg = await sacarPortada(m.id, veces > 0).catch(() => null);
      if (!jpg && m.fotos) jpg = await portadaDeFoto(m.id).catch(() => null);
      if (!jpg) throw new Error('sin portada');
      m.portada = jpg;
      const db = await baseVideos();
      const tx = db.transaction('meta', 'readwrite');
      tx.objectStore('meta').put(m);
      await finIdb(tx);
    } catch (e) {
      if (!m.portada || !m.portada.byteLength) delete m.portada;
      if (!m.portada) portadasFallidas.set(m.id, veces + 1);
    }
    portadaEnCurso = false;
    if (st.vista === 'videos') render();
    setTimeout(hacerPortadas, 0);
  }

  function urlPortada(m) {
    if (m && m.portada && !portadas.has(m.id)) {
      portadas.set(m.id, URL.createObjectURL(new Blob([m.portada], { type: 'image/jpeg' })));
    }
    return (m && portadas.get(m.id)) || '';
  }

  // «Guardar en la galería» terminó (el celular lo guardó o lo descargó): la ventana dice «Ya lo guardaste»
  function marcarGaleria(id) {
    const m = videosLocales.get(id);
    if (!m || m.galeria) return;
    m.galeria = true;
    baseVideos().then((db) => db.transaction('meta', 'readwrite').objectStore('meta').put(m)).catch(() => {});
    render();
  }

  function infoVideo(ev) {
    const estado = videosLocales.has(ev.v) ? 'Toca para verlo'
      : videosBajando.has(ev.v) ? 'Llegando a este celular…'
        : videosBorrados().includes(ev.v) ? 'Lo borraste de este celular'
          : videoEnLaPc(ev.v) ? 'Llega solo cuando BloK tenga internet'
            : 'No llegó a este celular';
    if (ev.familia) return { titulo: `Video: era ${ev.familia}`, sub: `${largoVideo(ev.s)} · ${estado}`, icono: 'camara', tono: 'ok' };
    return { titulo: 'Video de la alarma', sub: `${largoVideo(ev.s)} · ${estado}`, icono: 'camara', tono: 'peligro' };
  }

  async function abrirVideo(id, version) {
    const meta = videosLocales.get(id);
    if (!meta) return;
    const hd = meta.hd ? null : hdDe(id);           // su 1080p, si ya llegó: se ve ese (el normal, con un toque)
    const verHd = !!hd && version !== '640';
    const mostrar = verHd ? hd : meta;
    let datos = null;
    try { datos = await leerVideoLocal(mostrar.id); } catch (e) { /* abajo */ }
    if (!datos) {
      nota('No se pudo abrir el video.', 'error');
      return;
    }
    if (!meta.hd && meta.fotos === undefined && mostrar === meta) { // bajado por una app de antes de la v105: la foto puede venir adentro
      const sep = separarFotos(datos instanceof ArrayBuffer ? datos : await new Blob([datos]).arrayBuffer());
      Object.assign(meta, { fotos: !!sep.foto, cara: !!sep.cara });
      if (sep.foto) {
        datos = sep.mp4;
        meta.bytes = sep.mp4.byteLength;
        await guardarVideoLocal(meta, sep.mp4, { foto: sep.foto, cara: sep.cara }).catch(() => {});
      } else {
        baseVideos().then((db) => db.transaction('meta', 'readwrite').objectStore('meta').put(meta)).catch(() => {});
      }
    }
    if (!meta.visto) { // ya no es «nuevo»: se quita de la cuenta de la pestaña Videos
      meta.visto = true;
      baseVideos().then((db) => db.transaction('meta', 'readwrite').objectStore('meta').put(meta)).catch(() => {});
      render();
    }
    let fotos = null;
    if (meta.fotos) {
      try { fotos = await leerFotosVideo(id); } catch (e) { /* sin foto: solo el video */ }
    }
    soltarVideoAbierto();
    const blob = new Blob([datos], { type: mostrar.tipo || 'video/mp4' });
    videoAbierto = { id, blob, url: URL.createObjectURL(blob), hd: !!(verHd || meta.hd) };
    if (fotos && fotos.foto) {
      videoAbierto.fotoBlob = new Blob([fotos.foto], { type: 'image/jpeg' });
      videoAbierto.fotoUrl = URL.createObjectURL(videoAbierto.fotoBlob);
      if (fotos.cara) {
        videoAbierto.caraBlob = new Blob([fotos.cara], { type: 'image/jpeg' });
        videoAbierto.caraUrl = URL.createObjectURL(videoAbierto.caraBlob);
        ({ n: videoAbierto.caraN, cuerpos: videoAbierto.caraCuerpos } = marcaDeCaras(fotos.cara));
      }
    }
    const conFotos = !!videoAbierto.fotoUrl;
    const c = camaras().find((x) => x.id === meta.cam);
    const donde = variasCamaras() && c ? nombreCamara(c) + ' · ' : '';
    const portada = urlPortada(meta);
    const selectorVersion = hd ? segmentos('versionVideo', [{ valor: '1080', texto: '1080p' }, { valor: '640', texto: 'Desde antes del pitido' }],
      verHd ? '1080' : '640', '', 'Qué versión ver') : '';
    const sobre = hd ? (verHd ? ' En 1080p, más nítido: empieza unos segundos después del pitido.' : ' Normal: empieza 5 segundos antes del pitido.')
      : meta.manual ? (meta.hd ? ' La grabaste tú, en 1080p.' : ' La grabaste tú en «Ver en vivo».') : meta.hd ? ' En 1080p.' : '';
    // Empieza solo al abrirlo (sin sonido: el video de la alarma no tiene audio, y así el celular deja que arranque).
    // La grabación manual lleva el sonido de la cámara: con sonido (si el celular no deja que arranque solo, con ▶)
    abrirHoja(meta.manual ? 'Tu grabación' : 'Video de la alarma', `<div class="formulario">
      <video class="camara-foto" src="${videoAbierto.url}"${portada ? ` poster="${portada}"` : ''} controls playsinline autoplay${mostrar.audio ? '' : ' muted'} preload="auto"></video>
      ${selectorVersion}
      ${conFotos ? `<section class="grupo">
        <h2 class="rotulo-seccion">La foto del intruso</h2>
        <img class="camara-foto" src="${videoAbierto.fotoUrl}" alt="La foto del intruso, con la persona marcada en rojo">
      </section>` : ''}
      ${videoAbierto.caraUrl ? `<section class="grupo">
        <h2 class="rotulo-seccion">${tituloCaras(videoAbierto.caraN, videoAbierto.caraCuerpos)}</h2>
        <img class="cara-de-cerca${videoAbierto.caraN > 1 ? ' cara-de-cerca--varias' : ''}" src="${videoAbierto.caraUrl}" alt="${altCaras(videoAbierto.caraN, videoAbierto.caraCuerpos)}">
      </section>` : ''}
      <p class="hoja-texto">${esc(donde + cuando(meta.t) + ' · ' + largoVideo(mostrar.s))}.${sobre}${meta.galeria ? (conFotos ? ' Ya lo guardaste en la galería, con las fotos.' : ' Ya lo guardaste en la galería.') : ''} ${conFotos ? 'Están solo en este celular: la PC y el servidor no los guardan.' : 'Está solo en este celular: la PC y el servidor no lo guardan.'}</p>
      <div class="formulario-botones">
        ${boton({ accion: 'guardar-video', texto: conFotos ? 'Guardar video y fotos en la galería' : 'Guardar en la galería', tipo: 'fuerte', ic: 'descargar' })}
        <button type="button" class="boton boton--suave" data-accion="borrar-video">${icono('basura', 'ic--20')}<span>Borrar de este celular</span></button>
      </div>
    </div>`);
  }

  // El que se estaba viendo ya no: se sueltan sus URL (video y fotos)
  function soltarVideoAbierto() {
    if (!videoAbierto) return;
    ['url', 'fotoUrl', 'caraUrl'].forEach((k) => { if (videoAbierto[k]) URL.revokeObjectURL(videoAbierto[k]); });
    videoAbierto = null;
  }

  // Los de esta casa (un teléfono puede estar en varias), del más nuevo al más viejo
  const videosDeLaCasa = () => [...videosLocales.values()].filter((m) => (!m.casa || m.casa === prefs.codigo) && !esParteDe(m))
    .sort((a, b) => (b.t || 0) - (a.t || 0));
  const megas = (n) => `${Math.max(0.1, (n || 0) / 1e6).toFixed(1)} MB`;

  /* Pestaña «Videos» (pedido del usuario, 2026-12-10: «una carpeta dentro de la app para que ahí queden
     automáticamente, y que él decida si lo pasa a galería o lo borra; en el menú la opción de galería»). Los videos
     de la alarma que ya están en este celular, por día; arriba, los que todavía vienen en camino. No depende del
     Historial: ese solo guarda los últimos 30 eventos de cada cámara y un video viejo quedaría sin acceso.
     Como una galería (v102, el usuario: «que se viera como una ventana que va a mostrar video y cuando apreto ahí que
     se abra, así se ven como videos de una galería y no solo notificaciones»): cada video es una ventana 16:9 con su
     portada y el ▶ de la pantalla de vigilancia; debajo (encima del video, ningún texto) la hora, «Nuevo», la
     cámara, cuánto dura y si ya se guardó en la galería. Los que vienen en camino: el escudo de BloK y cuánto falta. */
  function ventanaVideo(m) {
    const c = camaras().find((x) => x.id === m.cam);
    const nombre = variasCamaras() && c ? nombreCamara(c) : '';
    const hora = m.t ? fmtHora.format(m.t * 1000) : '';
    const url = urlPortada(m);
    const hd = hdDe(m.id);
    const hdBajando = !hd && videosBajando.get(m.id + '-hd');
    const enHd = !!(hd || m.hd);
    const dice = ['Ver el video', m.manual && 'que grabaste', m.familia && `de cuando era ${m.familia}`, nombre && `de ${nombre}`, hora && `de las ${hora}`, largoVideo(m.s),
      enHd && 'también en 1080p', m.fotos && 'con la foto del intruso', m.visto ? '' : 'nuevo', m.galeria ? 'ya lo guardaste' : ''].filter(Boolean).join(', ');
    if (seleccion) {
      const elegido = seleccion.has(m.id);
      return `<button type="button" class="video-tarjeta${elegido ? ' video-tarjeta--elegida' : ''}" data-accion="elegir-video" data-video="${esc(m.id)}" aria-pressed="${elegido}" aria-label="${esc(dice.replace(/^Ver el video/, 'Elegir el video'))}">
      <span class="video-ventana${url ? '' : ' video-ventana--sin-portada'}">${url ? `<img class="video-portada" src="${url}" alt="">` : ''}<span class="video-check">${icono('check')}</span></span>
      <span class="video-pie">
        <span class="video-titulo">${esc(hora || 'Video')}${m.visto ? '' : '<span class="video-nuevo">Nuevo</span>'}${enHd ? '<span class="video-hd">1080p</span>' : ''}${m.manual ? '<span class="video-manual">Manual</span>' : ''}${m.familia ? `<span class="video-manual video-familia">${esc('Era ' + m.familia)}</span>` : ''}</span>
        <span class="video-sub">${esc((nombre ? nombre + ' · ' : '') + largoVideo(m.s))}</span>
        ${m.galeria ? `<span class="video-guardado">${icono('check')}Ya lo guardaste</span>` : ''}
      </span>
    </button>`;
    }
    return `<button type="button" class="video-tarjeta" data-accion="ver-video" data-video="${esc(m.id)}" aria-label="${esc(dice)}">
      <span class="video-ventana${url ? '' : ' video-ventana--sin-portada'}">${url ? `<img class="video-portada" src="${url}" alt="">` : ''}<span class="video-play">${icono('play')}</span></span>
      <span class="video-pie">
        <span class="video-titulo">${esc(hora || 'Video')}${m.visto ? '' : '<span class="video-nuevo">Nuevo</span>'}${enHd ? '<span class="video-hd">1080p</span>' : ''}${m.manual ? '<span class="video-manual">Manual</span>' : ''}${m.familia ? `<span class="video-manual video-familia">${esc('Era ' + m.familia)}</span>` : ''}</span>
        <span class="video-sub">${esc((nombre ? nombre + ' · ' : '') + largoVideo(m.s))}</span>
        ${hdBajando ? `<span class="video-sub" data-progreso-texto="${esc(m.id + '-hd')}">1080p: llegando… ${hdBajando.total ? Math.round((100 * hdBajando.llegaron) / hdBajando.total) : 0} %</span>` : ''}
        ${m.galeria ? `<span class="video-guardado">${icono('check')}Ya lo guardaste</span>` : ''}
      </span>
    </button>`;
  }

  function ventanaEnCamino(v, c) {
    const b = videosBajando.get(v.id);
    const pct = b && b.total ? Math.round((100 * b.llegaron) / b.total) : 0;
    const nombre = variasCamaras() ? nombreCamara(c) : '';
    return `<div class="video-tarjeta video-tarjeta--camino">
      <span class="video-ventana video-ventana--camino">${escudoCargando()}${b ? `<span class="video-barra"><span class="progreso-barra" data-progreso="${esc(v.id)}" style="width: ${pct}%"></span></span>` : ''}</span>
      <span class="video-pie">
        <span class="video-titulo">${esc(v.t ? fmtHora.format(v.t * 1000) : 'Video')}</span>
        <span class="video-sub" data-progreso-texto="${esc(v.id)}">${esc((nombre ? nombre + ' · ' : '') + (v.hd ? '1080p: ' : '') + (b ? `llegando… ${pct} %` : 'llega en un momento').replace(/^./, (x) => (v.hd || nombre ? x : x.toUpperCase())))}</span>
      </span>
    </div>`;
  }

  function vistaVideos() {
    const locales = videosDeLaCasa();
    if (seleccion) seleccion = new Set([...seleccion].filter((id) => locales.some((m) => m.id === id)));
    if (seleccion && !locales.length) seleccion = null;
    const n = seleccion ? seleccion.size : 0;
    const cabeza = titular('Videos', !seleccion ? 'Los videos de la alarma y los que grabas tú. Están solo en este celular.'
      : !n ? 'Toca los videos que quieras guardar o borrar.' : `${n} ${n === 1 ? 'video elegido' : 'videos elegidos'}.`);
    const borrados = videosBorrados();
    // (un 1080p cuyo normal ya está aquí o también viene en camino va en esa misma ventana)
    const enCamino = camaras().flatMap((c) => (c.videos || []).filter((v) => !videosLocales.has(v.id) && !borrados.includes(v.id)
      && quiereVideo(v) && !(v.hd && v.de && (videosLocales.has(v.de) || (c.videos || []).some((x) => x.id === v.de))))
      .map((v) => ({ v, c })));
    if (!locales.length && !enCamino.length) {
      return cabeza + vacio('pelicula', 'Todavía no hay videos',
        'Cuando suene la sirena, el video de lo que pasó llega aquí solo. Se guarda solo en este celular.');
    }
    setTimeout(hacerPortadas, 0);
    const partes = [cabeza];
    if (locales.length) { // «Seleccionar»: para guardar o borrar varios de una vez
      const todos = n === locales.length;
      partes.push(`<div class="videos-acciones">${seleccion
        ? `<button type="button" class="videos-boton" data-accion="elegir-todos">${todos ? 'Quitar todos' : 'Elegir todos'}</button>
          <button type="button" class="videos-boton" data-accion="videos-cancelar">Cancelar</button>`
        : `<button type="button" class="videos-boton" data-accion="videos-seleccionar">${icono('check', 'ic--20')}<span>Seleccionar</span></button>`}</div>`);
    }
    if (enCamino.length) {
      partes.push(`<section class="grupo">
        <h2 class="rotulo-seccion">En camino</h2>
        <div class="videos-grilla">${enCamino.map(({ v, c }) => ventanaEnCamino(v, c)).join('')}</div>
      </section>`);
    }
    const grupos = [];
    locales.forEach((m) => {
      const dia = m.t ? etiquetaDia(m.t * 1000) : 'Sin fecha';
      if (!grupos.length || grupos[grupos.length - 1].dia !== dia) grupos.push({ dia, videos: [] });
      grupos[grupos.length - 1].videos.push(m);
    });
    grupos.forEach((g) => partes.push(`<section class="grupo">
        <h2 class="rotulo-seccion">${esc(g.dia)}</h2>
        <div class="videos-grilla">${g.videos.map(ventanaVideo).join('')}</div>
      </section>`));
    if (locales.length) {
      const todos = [...videosLocales.values()].filter((m) => !m.casa || m.casa === prefs.codigo); // (con los 1080p)
      partes.push(`<p class="pie">Ocupan ${megas(todos.reduce((s, m) => s + (m.bytes || 0), 0))} de este celular. Toca uno para verlo, guardarlo en la galería o borrarlo. Para varios a la vez, toca «Seleccionar».</p>`);
    }
    if (seleccion) { // abajo, en lugar de las pestañas: qué hacer con los elegidos
      partes.push(`<div class="videos-barra"><div class="videos-barra-dentro">
        <button type="button" class="boton boton--fuerte" data-accion="videos-guardar-varios"${n ? '' : ' disabled'}>${icono('descargar', 'ic--20')}<span>Guardar${n ? ` (${n})` : ''}</span></button>
        <button type="button" class="boton boton--peligro" data-accion="videos-borrar-varios"${n ? '' : ' disabled'}>${icono('basura', 'ic--20')}<span>Borrar${n ? ` (${n})` : ''}</span></button>
      </div></div>`);
    }
    return partes.join('');
  }

  // Borra videos de este celular, con su 1080p (si llegó, o para que no llegue después) y sus fotos
  function borrarVideos(ids) {
    const todos = ids.flatMap((id) => [id, id + '-hd']);
    todos.forEach((x) => {
      if (videosLocales.has(x)) borrarVideoLocal(x).catch(() => {});
      videosLocales.delete(x);
      if (portadas.has(x)) { URL.revokeObjectURL(portadas.get(x)); portadas.delete(x); }
    });
    prefs.videosBorrados = todos.concat(videosBorrados()).slice(0, Math.max(200, todos.length)); // que no se vuelvan a bajar
    guardarPrefs();
  }

  // Guardar varios: primero se leen (el celular solo deja compartir en el mismo toque, sin esperas antes), después
  // un botón los manda todos juntos a la hoja de Compartir, cada video con la foto del intruso y su cara de cerca
  async function prepararGuardarVarios() {
    const ids = [...(seleccion || [])].filter((id) => videosLocales.has(id));
    if (!ids.length) return;
    const cuantos = ids.length === 1 ? 'el video' : `${ids.length} videos`;
    const marca = {};
    guardandoVarios = marca;
    abrirHoja(`Guardar ${cuantos}`, `<div class="formulario">
      <div class="videos-preparando">${escudoCargando()}<p class="hoja-texto">Preparando ${cuantos}…</p></div>
    </div>`);
    const archivos = [];
    const usados = new Set();
    const unico = (nombre) => {
      let x = nombre;
      for (let k = 2; usados.has(x); k += 1) x = nombre.replace(/(\.\w+)$/, `-${k}$1`);
      usados.add(x);
      return x;
    };
    let fotos = 0;
    for (const id of ids) {
      const meta = videosLocales.get(id);
      const hd = hdDe(id);
      let datos = null;
      try { datos = await leerVideoLocal((hd || meta).id); } catch (e) { /* ese no */ }
      if (!datos) continue;
      const tipo = (hd ? hd.tipo : meta.tipo) || 'video/mp4';
      const archivo = unico(nombreVideo(camaras().find((x) => x.id === meta.cam), (meta.t || 0) * 1000, tipo));
      archivos.push(new File([datos], hd ? archivo.replace(/\.mp4$/, '-1080p.mp4') : archivo, { type: tipo }));
      if (meta.fotos) {
        let f = null;
        try { f = await leerFotosVideo(id); } catch (e) { /* sin foto */ }
        if (f && f.foto) { archivos.push(new File([f.foto], archivo.replace(/\.mp4$/, '-foto.jpg'), { type: 'image/jpeg' })); fotos += 1; }
        if (f && f.cara) { archivos.push(new File([f.cara], archivo.replace(/\.mp4$/, '-cara.jpg'), { type: 'image/jpeg' })); fotos += 1; }
      }
    }
    if (guardandoVarios !== marca) return; // cerró la hoja o empezó otra cosa
    if (!archivos.length) { cerrarHoja(); nota('No se pudieron leer los videos.', 'error'); return; }
    guardandoVarios = { ids, archivos };
    const videos = archivos.length - fotos;
    const mb = archivos.reduce((s, f) => s + f.size, 0);
    abrirHoja(`Guardar ${cuantos}`, `<div class="formulario">
      <p class="hoja-texto">Listo: ${videos === 1 ? '1 video' : `${videos} videos`}${fotos ? ` y ${fotos === 1 ? '1 foto' : `${fotos} fotos`}` : ''} (${megas(mb)}). En el iPhone, toca «Guardar» y quedan en Fotos.</p>
      <div class="formulario-botones">
        ${boton({ accion: 'confirmar-guardar-varios', texto: 'Guardar en la galería', tipo: 'fuerte', ic: 'descargar' })}
        <button type="button" class="boton boton--suave" data-accion="cerrar-hoja">No, volver</button>
      </div>
    </div>`);
  }

  function hojaBorrarVarios() {
    const n = seleccion ? seleccion.size : 0;
    if (!n) return;
    abrirHoja(n === 1 ? '¿Borrar este video?' : `¿Borrar ${n} videos?`, `<div class="formulario">
      <p class="hoja-texto">Se ${n === 1 ? 'borra' : 'borran'} de este celular y no se ${n === 1 ? 'puede' : 'pueden'} recuperar, con ${n === 1 ? 'su foto' : 'sus fotos'}. Lo que guardaste en la galería ahí sigue.</p>
      <div class="formulario-botones">
        <button type="button" class="boton boton--peligro" data-accion="confirmar-borrar-varios"><span>${n === 1 ? 'Borrar el video' : `Borrar ${n} videos`}</span><span class="boton-circulo">${icono('basura', 'ic--20')}</span></button>
        <button type="button" class="boton boton--suave" data-accion="cerrar-hoja">No, dejarlos</button>
      </div>
    </div>`);
  }

  function hojaBorrarVideo() {
    if (!videoAbierto) return;
    abrirHoja('¿Borrar este video?', `<div class="formulario">
      <p class="hoja-texto">Se borra de este celular y no se puede recuperar. Si lo guardaste en la galería, ahí sigue.</p>
      <div class="formulario-botones">
        <button type="button" class="boton boton--peligro" data-accion="confirmar-borrar-video"><span>Borrar el video</span><span class="boton-circulo">${icono('basura', 'ic--20')}</span></button>
        <button type="button" class="boton boton--suave" data-accion="ver-video" data-video="${esc(videoAbierto.id)}">No, dejarlo</button>
      </div>
    </div>`);
  }

  function pedirFoto() {
    const cam = camVista();
    if (!enLinea(cam) || cam.instantaneaPedida) return;
    cliente.publish(temaDe(cam) + 'cmd', 'instantanea', { qos: 1 });
    cam.instantaneaPedida = Date.now();
    cam.fotoPedidaEn = cam.instantaneaPedida;
    setTimeout(() => {
      if (cam.instantaneaPedida && Date.now() - cam.instantaneaPedida >= 8000) {
        cam.instantaneaPedida = 0;
        nota('La cámara no mandó la foto. Inténtalo otra vez.', 'error');
        render();
      }
    }, 8000);
    render();
  }

  // Mientras suena la sirena de la Tapo: un botón rojo arriba de todo para callarla
  function botonApagarSirena() {
    if (!sirenaSonando()) return '';
    const cuales = camaras().filter((c) => sirenaCamara(c) === 'alarma');
    const texto = casa().ajustes.sirena_prueba ? 'Estás probando sin sonar: la sirena habría sonado, pero no suena.'
      : variasCamaras() ? `La sirena de «${esc(cuales.map(nombreCamara).join('» y «'))}» está sonando.` : 'La sirena de la cámara está sonando.';
    return `<div class="acciones">${boton({ accion: 'apagar-sirena', texto: 'Apagar sirena', tipo: 'peligro', ic: 'volumenX', deshabilitado: !cuales.some(enLinea) })}
      <p class="ayuda">${texto}</p></div>`;
  }

  /*
    Lo urgente (la sirena sonando o un desconocido) en UN recuadro rojo: qué pasa y qué se puede hacer, con el latido
    de BloK. Antes eran botones de colores uno encima del otro (rojo, blanco, naranja, rojo), cada uno con su nota:
    «es un solo relajo» (el usuario, 2026-12-11). Inicio: «Apagar sirena» y «Ver la foto y llamar» (las llamadas van
    en Alerta, debajo de la foto: se mira antes de llamar). Alerta: «Apagar sirena» y Face ID.
  */
  function panelUrgente(donde, cam = null) {
    const suena = sirenaSonando();
    // Sonando: las que suenan. Si no: en Alerta, la de esa alerta; en Inicio, las que tienen a un desconocido
    const cuales = suena ? camaras().filter((c) => sirenaCamara(c) === 'alarma')
      : donde === 'alerta' ? (cam && alertaDe(cam) ? [cam] : []) : camaras().filter(alertaDe);
    if (!cuales.length) return '';
    const prueba = suena && !!casa().ajustes.sirena_prueba;
    const conFaceId = donde === 'alerta' && faceIdPosible();
    // En qué cámaras, si hay varias: la sirena puede sonar en otra que la de esta alerta (que ya lo dice el título)
    const enCuales = variasCamaras() && (donde === 'inicio' || (suena && !(cuales.length === 1 && cuales[0] === cam)))
      ? `En «${cuales.map((c) => esc(nombreCamara(c))).join('» y «')}». ` : '';
    let titulo;
    let sub;
    if (suena) {
      titulo = prueba ? 'La sirena habría sonado' : '¡Sirena sonando!';
      sub = prueba ? 'Estás probando sin sonar: no suena.' : 'No reconoció a nadie de la familia.';
    } else {
      titulo = donde === 'alerta' ? 'No la reconoce' : cuales.length > 1 ? 'Personas desconocidas' : tituloAlerta(cuales[0].alerta);
      sub = 'La cámara no la reconoce como de la familia.';
    }
    if (conFaceId) sub += ' Si eres tú, usa Face ID.'; // sin cortar «Face ID» en dos renglones (letra grande)
    const botones = [];
    if (suena) {
      botones.push(`<button type="button" class="boton boton--blanco" data-accion="apagar-sirena"${cuales.some(enLinea) ? '' : ' disabled'}>
        <span>Apagar sirena</span><span class="boton-circulo">${icono('volumenX', 'ic--20')}</span></button>`);
    }
    if (conFaceId) {
      botones.push(`<button type="button" class="boton boton--vidrio" data-accion="faceid">
        <span>Soy yo: desactivar con Face&nbsp;ID</span><span class="boton-circulo">${icono('escanear', 'ic--20')}</span></button>`);
    }
    if (donde === 'inicio') {
      botones.push(`<a class="boton boton--vidrio boton--vidrio-blanco" href="#alerta" data-camara="${esc(cuales[0].id)}">
        <span>Ver la foto y llamar</span><span class="boton-circulo">${icono('adelante', 'ic--20')}</span></a>`);
    }
    return `<section class="panel-urgente" aria-labelledby="panelUrgenteTitulo">
      <div class="panel-urgente-cabeza">
        <span class="panel-urgente-latido" aria-hidden="true"><span class="panel-urgente-onda"></span><span class="panel-urgente-onda"></span>${icono(suena ? 'volumen' : 'escudoAlerta')}</span>
        <div class="panel-urgente-texto">
          <h2 class="panel-urgente-titulo" id="panelUrgenteTitulo">${esc(titulo)}</h2>
          <p class="panel-urgente-sub">${enCuales}${esc(sub)}</p>
        </div>
      </div>
      ${botones.length ? `<div class="panel-urgente-botones">${botones.join('')}</div>` : ''}
    </section>`;
  }

  // La cámara de la pantalla Alerta: la que se está viendo, si tiene algo urgente; si no, la urgente más nueva
  function camAlerta() {
    const urgente = (c) => alertaDe(c) || ['alarma', 'aviso'].includes(sirenaCamara(c));
    const vista = camVista();
    if (urgente(vista)) return vista;
    const urgentes = camaras().filter(urgente).sort((a, b) => ((b.alerta && b.alerta.t) || 0) - ((a.alerta && a.alerta.t) || 0));
    if (urgentes[0]) return urgentes[0];
    // Abierta desde el aviso de una cámara (#alerta=<id>): esa
    const delAviso = st.alertaCam && camDe(st.alertaCam);
    if (delAviso) return delAviso;
    // Sin nada urgente: la de la alerta más reciente. Antes, la que se estaba viendo: la C100 (cámara 1, sin señal)
    // con una alerta de hace días, «ya revisada», en vez de la de la C310 de ese momento (2026-12-06)
    const recientes = camaras().filter((c) => c.alerta).sort((a, b) => (b.alerta.t || 0) - (a.alerta.t || 0));
    return recientes[0] || vista;
  }

  function vistaAlerta() {
    const cam = camAlerta();
    // Una alerta ya cerrada de hace más de 6 horas no es «la alerta de ahora»: está en el historial
    const a = cam.alerta && (cam.alerta.estado === 'activa' || !cam.alerta.t || Date.now() / 1000 - cam.alerta.t < 6 * 3600)
      ? cam.alerta : null;
    const cual = variasCamaras() ? nombreCamara(cam) : '';
    const partes = [volverInicio()];
    // La alerta de ahora: el recuadro rojo (qué pasa, apagar y Face ID), la foto y las llamadas, cada cosa en su grupo
    if (a && (a.estado === 'activa' || sirenaSonando())) return partes.concat(partesAlerta(cam, a, cual)).join('');
    partes.push(botonApagarSirena());
    // Reconoció a la familia o se desactivó con Face ID: en pausa hasta que no quede nadie a la vista. También si
    // queda guardada una alerta ya cerrada: antes, al reconocerte, la pantalla mostraba esa alerta vieja
    if (!(a && a.estado === 'activa') && (sirenaCamara(cam) === 'familia' || sirenaCamara(cam) === 'silenciada')) {
      const quien = cam.estado && typeof cam.estado.quien === 'string' ? cam.estado.quien : '';
      partes.push(titular(quien ? `Te reconoció: ${esc(quien)}` : 'En pausa', sirenaCamara(cam) === 'familia'
        ? `Las alertas vuelven tras ${textoTiempo(casa().ajustes.pausa_s)} sin nadie a la vista`
        : 'Las alertas vuelven cuando no quede nadie a la vista'));
      partes.push(`<div class="principal">${heroeCamara('#camara', cam)}</div>`);
      return partes.join('');
    }
    // Vio a alguien y espera una cara de la familia (todavía sin alerta): cuenta regresiva y Face ID
    if (sirenaCamara(cam) === 'aviso' && !alertaDe(cam)) {
      // El botón va arriba, antes del radar: hay pocos segundos y tiene que verse sin bajar
      partes.push(titular('¿Eres tú?', cual ? `«${esc(cual)}» vio a alguien` : 'La cámara vio a alguien'));
      partes.push(`<div class="principal">${botonFaceID()}${heroeCamara('#camara', cam)}</div>`);
      partes.push(botonesEmergencia());
      return partes.join('');
    }
    // Recién abierta desde el aviso: mientras conecta todavía no se sabe la alerta; no decir «Todo tranquilo»
    if (!a && prefs.modo === 'real' && cam.conexion === null) {
      partes.push(titular('Alerta de la cámara', 'Conectando…'));
      partes.push(vacio('reloj', 'Cargando la alerta…', 'Un momento: la foto y los detalles llegan en unos segundos.'));
      partes.push(botonesEmergencia());
      return partes.join('');
    }
    if (!a) {
      partes.push(titular('Alertas de la cámara', 'Sin alertas'));
      partes.push(vacio('escudoCheck', 'Todo tranquilo',
        'Si la cámara ve a alguien que no es de la familia, aquí vas a ver su foto y a quién llamar.'));
      partes.push(botonesEmergencia());
      return partes.join('');
    }
    // Una alerta de antes (ya revisada o de la familia) sin nada sonando: lo mismo, con su franja en vez del recuadro
    return partes.concat(partesAlerta(cam, a, cual)).join('');
  }

  /*
    La pantalla de una alerta, en orden y por grupos (v107, «que no sea un relajo»): el título; el recuadro rojo con
    lo que pasa, «Apagar sirena» y Face ID; «¿Quién es?» con la foto y su cara de cerca al lado (se toca y se ve
    grande); «¿No es de la familia?» con las dos llamadas; y al final «Ya lo revisé». Cada nota, una sola vez.
  */
  function partesAlerta(cam, a, cual) {
    const partes = [titular(tituloAlerta(a), (cual ? esc(cual) + ' · ' : '') + cuando(a.t))];
    const panel = panelUrgente('alerta', cam);
    if (panel) partes.push(panel);
    if (!panel || a.estado !== 'activa') { // la de esta cámara ya se revisó o era de la familia (o suena otra)
      const textos = {
        activa: 'La cámara no la reconoce como de la familia. Puede equivocarse: mira la foto antes de llamar.',
        vista: 'Alguien de la familia ya revisó esta alerta.',
        familia: `La cámara lo reconoció${a.via === 'ropa' ? ' por la ropa' : ''}: no hay peligro.`,
      };
      partes.push(`<section class="alerta-cabeza alerta-cabeza--${esc(a.estado)}">
        <span class="alerta-icono">${icono(a.estado === 'familia' ? 'escudoCheck' : 'escudoAlerta', 'ic--20')}</span>
        <p class="alerta-texto">${textos[a.estado] || textos.activa}</p>
      </section>`);
      if (!panel) partes.push(botonFaceID());
    }
    if (cam.fotoUrl) {
      // La foto del intruso: la PC se queda con la foto donde mejor se vio su cara y la recorta de la imagen original
      const cara = caraDeCerca(cam);
      partes.push(`<section class="grupo">
        <h2 class="rotulo-seccion">${a.estado === 'familia' ? 'Lo que vio la cámara' : '¿Quién es?'}</h2>
        <img class="camara-foto" src="${cam.fotoUrl}" alt="Foto de la cámara en el momento de la alerta, con la persona marcada en rojo">
        ${cara ? `<div class="cara-fila${cam.caraN > 1 ? ' cara-fila--varias' : ''}">
          <button type="button" class="cara-fila-foto" data-accion="ver-cara" aria-label="${cam.caraN > 1 ? (cam.caraCuerpos ? 'Verlas más grandes' : 'Ver sus caras más grandes') : (cam.caraCuerpos ? 'Verla más grande' : 'Ver su cara más grande')}">
            <img class="cara-de-cerca${cam.caraN > 1 ? ' cara-de-cerca--varias' : ''}" src="${cam.caraUrl}" alt="${altCaras(cam.caraN, cam.caraCuerpos)}">
          </button>
          <div class="cara-fila-texto">
            <p class="cara-fila-titulo">${tituloCaras(cam.caraN, cam.caraCuerpos)}</p>
            <p class="cara-fila-sub">${cam.caraN > 1 ? `${cam.caraCuerpos ? 'Cada una' : 'La de cada una'} de las ${cam.caraN} personas. Tócalas para verlas más grandes.` : `${cam.caraCuerpos ? 'No se le vio la cara. ' : ''}Tócala para verla más grande.`}</p>
          </div>
        </div>` : ''}
        <button type="button" class="enlace" data-accion="guardar-foto-alerta">${icono('descargar', 'ic--20')}<span>${cara ? 'Guardar las fotos en la galería' : 'Guardar la foto en la galería'}</span></button>
      </section>`);
    }
    if (a.estado !== 'familia') {
      partes.push(`<section class="grupo">
        <h2 class="rotulo-seccion">¿No es de la familia?</h2>
        ${botonesEmergencia()}
        ${a.estado === 'activa' && panel ? '<p class="ayuda">La cámara puede equivocarse: mira la foto antes de llamar.</p>' : ''}
      </section>`);
    }
    const mas = [];
    if (a.estado === 'activa') mas.push(boton({ accion: 'alerta-vista', texto: 'Ya lo revisé, todo bien', tipo: 'suave', ic: 'check' }));
    mas.push(`<a class="enlace" href="#camara" data-camara="${esc(cam.id)}">Ver la cámara ${icono('derecha', 'ic--20')}</a>`);
    partes.push(`<section class="grupo">${mas.join('')}</section>`);
    return partes;
  }

  // Con varias personas (v108), la imagen trae la cara de cada una, una al lado de la otra: se nombra en plural. Si
  // a alguien no se le vio la cara (de espaldas, lejos, tapada), va la persona entera (v118): «de cerca», sin «cara»
  const tituloCaras = (n, cuerpos = 0) => (cuerpos ? (n > 1 ? 'Cada persona, de cerca' : 'La persona, de cerca')
    : (n > 1 ? 'Sus caras, de cerca' : 'Su cara, de cerca'));
  const altCaras = (n, cuerpos = 0) => (n > 1
    ? (cuerpos ? `Las ${n} personas, de cerca, una al lado de la otra` : `Las caras de las ${n} personas, de cerca, una al lado de la otra`)
    : (cuerpos ? 'La persona entera, de cerca, de la foto donde mejor se vio' : 'La cara de la persona, de cerca, de la foto donde mejor se vio'));

  // Su cara, de cerca, grande (desde la alerta): con el botón para guardar las fotos
  function hojaCara() {
    const c = camAlerta();
    if (!caraDeCerca(c)) return;
    abrirHoja(tituloCaras(c.caraN, c.caraCuerpos), `<div class="formulario">
      <img class="cara-grande${c.caraN > 1 ? ' cara-grande--varias' : ''}" src="${c.caraUrl}" alt="${altCaras(c.caraN, c.caraCuerpos)}">
      <div class="formulario-botones">
        ${boton({ accion: 'guardar-foto-alerta', texto: 'Guardar las fotos en la galería', tipo: 'fuerte', ic: 'descargar' })}
      </div>
    </div>`);
  }

  /* ---------- Fotos de la familia ----------
     Cada persona puede tener una foto (256 px, recortada a la cara). Sale sola del escaneo con este celular (el
     cuadro donde su cara se vio más grande) o se toma / elige en su perfil. Se guarda en este teléfono; si se
     comparte, va retenida a camara/perfil-<id> cifrada con AES-GCM y una clave sacada de la contraseña de BloK
     (HKDF): la ven los celulares de la familia, el servidor no. */

  const CLAVE_FOTOS = 'mi-alarma:fotos';
  const fotosLocales = (() => {
    try { return JSON.parse(localStorage.getItem(CLAVE_FOTOS)) || {}; } catch (e) { return {}; }
  })();

  function guardarFotos() {
    try { localStorage.setItem(CLAVE_FOTOS, JSON.stringify(fotosLocales)); } catch (e) {
      nota('No queda espacio en este teléfono para guardar la foto.', 'error');
    }
  }

  // La de este teléfono manda; si no hay, la que compartió alguien de la familia
  const fotoDe = (id) => fotosLocales[id] || cam.perfiles[id] || null;

  function avatar(p, clase) {
    const f = fotoDe(p.id);
    const extra = clase ? ' ' + clase : '';
    return f ? `<img class="avatar${extra}" src="${f}" alt="">`
      : `<span class="avatar avatar--letra${extra}" aria-hidden="true">${esc((p.nombre || '?').trim().charAt(0).toUpperCase())}</span>`;
  }

  // Foto cuadrada de 256 px; con «cara» ([x, y, ancho, alto] de 0 a 1) se centra en la cara, con algo de margen
  function fotoCuadrada(fuente, cara) {
    return new Promise((ok, mal) => {
      const url = URL.createObjectURL(fuente);
      const img = new Image();
      img.onload = () => {
        const W = img.naturalWidth;
        const H = img.naturalHeight;
        let cx = W / 2;
        let cy = H / 2;
        let lado = Math.min(W, H);
        if (cara) {
          const [x, y, w, h] = cara;
          cx = (x + w / 2) * W;
          cy = (y + h / 2) * H;
          lado = Math.min(Math.max(w * W, h * H) * 1.9, W, H);
        }
        const sx = Math.min(Math.max(cx - lado / 2, 0), W - lado);
        const sy = Math.min(Math.max(cy - lado / 2, 0), H - lado);
        const lienzo = document.createElement('canvas');
        lienzo.width = lienzo.height = 256;
        lienzo.getContext('2d').drawImage(img, sx, sy, lado, lado, 0, 0, 256, 256);
        URL.revokeObjectURL(url);
        ok(lienzo.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => { URL.revokeObjectURL(url); mal(new Error('No se pudo leer la foto')); };
      img.src = url;
    });
  }

  async function clavePerfiles() {
    if (!prefs.clave || !window.crypto || !crypto.subtle) return null;
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(prefs.clave), 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode('blok-perfiles:' + prefs.codigo), info: new TextEncoder().encode('v1') },
      material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  async function compartirFoto(id) {
    const url = fotosLocales[id];
    const clave = await clavePerfiles();
    if (!url || !clave || !cliente || !cliente.connected) {
      nota('No se pudo compartir la foto ahora. Inténtalo con conexión.', 'error');
      return false;
    }
    const plano = new Uint8Array(await (await fetch(url)).arrayBuffer());
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, clave, plano));
    const paquete = new Uint8Array(12 + cifrado.length);
    paquete.set(iv, 0);
    paquete.set(cifrado, 12);
    cliente.publish(base() + 'camara/perfil-' + id, paquete, { qos: 1, retain: true });
    return true;
  }

  function dejarDeCompartir(id) {
    if (cliente && cliente.connected) cliente.publish(base() + 'camara/perfil-' + id, '', { qos: 1, retain: true });
  }

  async function recibirPerfil(id, datos) {
    if (cam.perfiles[id]) {
      URL.revokeObjectURL(cam.perfiles[id]);
      delete cam.perfiles[id];
    }
    if (datos && datos.length > 28) {
      try {
        const clave = await clavePerfiles();
        const plano = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: datos.slice(0, 12) }, clave, datos.slice(12));
        cam.perfiles[id] = URL.createObjectURL(new Blob([plano], { type: 'image/jpeg' }));
      } catch (e) { /* cifrada con otra contraseña o dañada: no se muestra */ }
    }
    render();
  }

  async function ponerFoto(id, archivo) {
    try {
      fotosLocales[id] = await fotoCuadrada(archivo);
      guardarFotos();
      if (cam.perfiles[id]) await compartirFoto(id); // si ya se compartía, la familia ve la nueva
      nota('Foto guardada.');
    } catch (e) {
      nota('No se pudo usar esa foto. Prueba con otra.', 'error');
    }
    render();
    golpeFoto();
  }

  function filaFamiliar(p) {
    const n = (p.color || 0) + (p.nocturna || 0) + (p.otras || 0);
    const detalle = `${n} ${n === 1 ? 'muestra' : 'muestras'}${p.nocturna ? ` · ${p.nocturna} de noche` : ''}`;
    return `<a class="fila" href="#perfil=${encodeURIComponent(p.id)}">
      ${avatar(p)}
      <span class="fila-texto"><span class="fila-titulo">${esc(p.nombre)}</span><span class="fila-sub">${detalle}</span></span>
      ${icono('derecha', 'ic--20 fila-flecha')}
    </a>`;
  }

  // Mini perfil de alguien de la familia: su foto (y quién la ve), sus muestras, cuándo llegó, escanear y borrar
  function vistaPerfil() {
    const volver = `<a class="volver" href="#familia">${icono('derecha')}<span>Familia</span></a>`;
    const p = (cam.familia || []).find((x) => x.id === st.perfilId);
    if (!p) {
      return volver + (cam.familia ? vacio('usuarios', 'Ya no está en la familia', 'Puede que lo hayan borrado desde otro teléfono.')
        : vacio('reloj', 'Cargando…', 'Conectando con la PC de la cámara.'));
    }
    const n = (p.color || 0) + (p.nocturna || 0) + (p.otras || 0);
    const llego = cam.historial.find((ev) => ev.e === 'familia' && ev.nombre === p.nombre && ev.t);
    const local = !!fotosLocales[p.id];
    const compartida = !!cam.perfiles[p.id];
    const deshabilitado = camaraEnLinea() ? '' : ' disabled';
    const puedeCompartir = (local || compartida) && !!prefs.clave && conectadoAlServidor();
    // La tarjeta negra con el radar (como la de la cámara): su foto al centro y los anillos latiendo despacio
    return [volver,
      `<section class="heroe heroe--perfil">
        <div class="heroe-arriba">
          <span class="pastilla-vidrio">${icono('usuarios')}<span class="pastilla-texto">Familia</span></span>
          <a class="circulo circulo--blanco" href="#historial" aria-label="Ver el historial">${icono('diagonal', 'ic--20')}</a>
        </div>
        <div class="radar" aria-hidden="true">
          <span class="radar-anillo"></span><span class="radar-anillo"></span><span class="radar-anillo"></span>
          <span class="radar-centro">${avatar(p, 'avatar--radar')}</span>
        </div>
        <div class="heroe-texto">
          <h1 class="heroe-titulo">${esc(p.nombre)}</h1>
          <p class="heroe-sub">${n} ${n === 1 ? 'muestra' : 'muestras'} de su cara · ${p.nocturna ? `${p.nocturna} de noche` : 'ninguna de noche'}<br>
            ${llego ? 'La cámara lo vio por última vez: ' + cuando(llego.t) : 'La cámara todavía no lo ha visto'}</p>
        </div>
        <div class="heroe-acciones">
          <label class="accion" for="inFotoCamara">
            <input type="file" accept="image/*" capture="user" class="sr" id="inFotoCamara" data-id="${esc(p.id)}">
            <span class="accion-circulo">${icono('camara')}</span><span>Tomar foto</span>
          </label>
          <label class="accion" for="inFotoGaleria">
            <input type="file" accept="image/*" class="sr" id="inFotoGaleria" data-id="${esc(p.id)}">
            <span class="accion-circulo">${icono('imagen')}</span><span>Galería</span>
          </label>
        </div>
      </section>`,
      seccionReconocimiento(p, deshabilitado),
      `<section class="grupo">
        <h2 class="rotulo-seccion">Su foto</h2>
        <div class="lista">
          <label class="fila" for="swFotoFamilia">
            <span class="fila-texto"><span class="fila-titulo">Que la vea toda la familia</span><span class="fila-sub">${compartida
              ? 'Se ve en los celulares de la familia. Va cifrada con la contraseña de BloK: el servidor no la puede ver.'
              : 'Ahora solo se ve en este teléfono.'}</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swFotoFamilia" data-id="${esc(p.id)}"${compartida ? ' checked' : ''}${puedeCompartir ? '' : ' disabled'}>
          </label>
          ${local ? `<button type="button" class="fila" data-accion="quitar-foto" data-id="${esc(p.id)}">
            <span class="fila-texto"><span class="fila-titulo">Quitar la foto de este teléfono</span></span>
            ${icono('x', 'ic--20 fila-flecha')}
          </button>` : ''}
        </div>
        <p class="ayuda-lista">${local || compartida ? '' : 'Todavía no tiene foto: tómale una o elígela de la galería. '}Cuando le tomas muestras con la cámara, la foto sale sola de ahí.</p>
      </section>`,
      `<div class="acciones">
        <button type="button" class="boton boton--suave boton--borrar" data-accion="borrar-familiar" data-id="${esc(p.id)}" data-nombre="${esc(p.nombre)}"${deshabilitado}>${icono('basura', 'ic--20')}<span>Borrar de la familia</span></button>
      </div>`,
    ].join('');
  }

  /*
    Perfil → «Cómo lo reconoce la cámara»: muestras de día y de noche, y por qué escanear otra vez (la gente se
    pregunta para qué, si ya lo hizo una vez). Las muestras «sin modo» (registros viejos) cuentan como de día.
  */
  function seccionReconocimiento(p, deshabilitado) {
    const dia = (p.color || 0) + (p.otras || 0);
    const noche = p.nocturna || 0;
    const textoDia = dia >= 30 ? `${dia} muestras · lo reconoce bien con luz`
      : dia >= 10 ? `${dia} muestras · pocas: tómale más con la cámara`
      : `${dia} ${dia === 1 ? 'muestra' : 'muestras'} · muy pocas: tómale muestras con la cámara`;
    const textoNoche = noche
      ? `${noche} ${noche === 1 ? 'muestra' : 'muestras'} · lo puede reconocer a oscuras`
      : 'Ninguna: a oscuras la cámara ve en blanco y negro y no lo va a reconocer';
    return `<section class="grupo">
        <h2 class="rotulo-seccion">Cómo lo reconoce la cámara</h2>
        <div class="lista">
          <div class="fila">
            <span class="fila-icono${dia >= 30 ? ' fila-icono--ok' : ''}">${icono(dia >= 30 ? 'check' : 'info')}</span>
            <span class="fila-texto"><span class="fila-titulo">De día</span><span class="fila-sub">${textoDia}</span></span>
          </div>
          <div class="fila">
            <span class="fila-icono${noche ? ' fila-icono--ok' : ' fila-icono--peligro'}">${icono(noche ? 'check' : 'info')}</span>
            <span class="fila-texto"><span class="fila-titulo">De noche</span><span class="fila-sub">${textoNoche}</span></span>
          </div>
        </div>
        <div class="explica">
          <span class="explica-icono">${icono('info', 'ic--20')}</span>
          <div class="explica-cuerpo">
            <p class="explica-titulo">Mejor con la cámara</p>
            <p class="explica-texto">Las muestras tomadas con <strong>la misma cámara</strong> se parecen a lo que ella ve todos los días (su lente, su luz, su distancia): así lo reconoce mejor y no lo confunde con otra persona. Hazlo también de noche, para que lo reconozca con la luz infrarroja: se suman a las de día.${p.camara !== undefined && (p.color || 0) + (p.nocturna || 0) + (p.otras || 0) > p.camara ? ' <strong>Las que tiene del celular se borran</strong> al guardar las de la cámara: confundían a la familia.' : ''}</p>
          </div>
        </div>
        <button type="button" class="boton boton--fuerte boton--centrado" data-accion="muestras-camara" data-id="${esc(p.id)}" data-nombre="${esc(p.nombre)}"${deshabilitado}>${icono('camara', 'ic--20')}<span>Tomar muestras con la cámara</span></button>

      </section>`;
  }

  // La foto nueva entra con el mismo golpe que el centro del radar (golpeAlarma)
  function golpeFoto() {
    const centro = document.querySelector('.heroe--perfil .radar-centro, .avatar--aparece');
    if (!centro || menosMovimiento.matches || !centro.animate) return;
    centro.animate([{ transform: 'scale(0.86)', opacity: 0.6 }, { transform: 'scale(1)', opacity: 1 }],
      { duration: 320, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  }

  function vistaFamilia() {
    const partes = [volverInicio(), titular('Familia', 'Por ellos la cámara no avisa')];
    if (prefs.modo !== 'real') {
      partes.push(vacio('usuarios', 'Conecta BloK', 'La familia se guarda en la PC que mira la cámara. Primero conéctate en Ajustes → Conexión.'));
      return partes.join('');
    }
    if (!camaraEnLinea()) {
      partes.push(aviso('wifiOff', 'La PC de la cámara no está conectada', 'Para agregar o borrar a alguien, la PC de la casa tiene que estar encendida y vigilando.'));
    }
    const f = cam.familia;
    if (f && f.length) {
      partes.push(`<section class="grupo">
        <div class="lista lista--familia">${f.map(filaFamiliar).join('')}</div>
        <p class="ayuda-lista">Si la cámara no reconoce a alguien, tómale más muestras con la cámara: con lentes, con gorra, de día y de noche. De noche la cámara ve en blanco y negro y reconoce peor.</p>
      </section>`);
    } else if (f) {
      partes.push(vacio('usuarios', 'Todavía no hay nadie',
        'Agrega a cada persona de la casa: la cámara de seguridad toma las muestras de su cara. Así sabe quién es de la familia y solo avisa por desconocidos.'));
    }
    partes.push(`<div class="acciones">${boton({ accion: 'agregar-familiar', texto: 'Agregar a un familiar', tipo: 'fuerte', ic: 'camara', deshabilitado: !camaraEnLinea() })}</div>`);
    partes.push('<p class="pie">Las muestras las toma la PC de tu casa con la cámara: no se guardan fotos, solo los rasgos de la cara.</p>');
    return partes.join('');
  }

  /* ---------- Escanear una cara con la cámara del celular ----------
     La app manda cuadros (JPEG) cifrados de punta a punta a la PC de la casa; la PC busca la cara, decide si sirve
     como muestra y contesta cada cuadro con el avance. Cifrado: ECDH P-256 con la clave de la PC (camara/clave),
     HKDF-SHA256 con la sesión como sal, y AES-GCM. Paquete: [8 sesión][4 n.º de cuadro][12 IV][cifrado]. */

  const MUESTRAS_ESCANEO = 30;
  const escaner = {
    sesion: '', nombre: '', reemplazar: false,
    estado: '',          // preparando · esperando_pc · capturando · guardando · listo · cancelado · error
    codigo: '', n: 0, total: MUESTRAS_ESCANEO, error: '',
    stream: null, frente: true, aes: null, seq: 0, esperando: 0, timer: null,
  };
  const lienzoEscaner = document.createElement('canvas');

  const TEXTOS_ESCANER = {
    empezo: 'Mira a la cámara del celular.',
    sin_cara: 'No se ve ninguna cara. Pon la cara dentro del óvalo.',
    varias: 'Hay más de una cara: que solo salga la persona que estás escaneando.',
    lejos: 'Acerca un poco más el celular a la cara.',
    gira: 'Gira la cabeza despacio: a un lado, al otro, arriba y abajo.',
    muestra: 'Gira la cabeza despacio: a un lado, al otro, arriba y abajo.',
    otra_persona: 'Esa cara no coincide con las anteriores. Escanea a una sola persona.',
  };

  const escaneando = () => ['preparando', 'esperando_pc', 'capturando', 'guardando'].includes(escaner.estado);

  function idSesion() {
    const letras = 'abcdefghijklmnopqrstuvwxyz0123456789';
    return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => letras[b % 36]).join('');
  }

  function porQueNoSePuedeEscanear() {
    if (!window.isSecureContext || !window.crypto || !crypto.subtle) return 'Abre BloK desde la app instalada para escanear.';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return 'Este navegador no deja usar la cámara.';
    if (!camaraEnLinea()) return 'La PC de la cámara no está conectada.';
    if (!cam.clave) return 'La PC de la cámara todavía no está lista. Espera unos segundos.';
    return '';
  }

  function cerrarCamaraCelular() {
    if (escaner.stream) escaner.stream.getTracks().forEach((t) => t.stop());
    escaner.stream = null;
    const v = $('#escanerVideo');
    if (v) v.srcObject = null;
  }

  async function abrirCamaraCelular() {
    cerrarCamaraCelular();
    escaner.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: escaner.frente ? 'user' : 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    montarEscaner();
  }

  function montarEscaner() {
    const v = $('#escanerVideo');
    if (v && escaner.stream && v.srcObject !== escaner.stream) {
      v.srcObject = escaner.stream;
      v.play().catch(() => {});
    }
  }

  function fallarEscaneo(texto) {
    clearTimeout(escaner.timer);
    escaner.estado = 'error';
    escaner.error = texto;
    cerrarCamaraCelular();
    render();
  }

  async function empezarEscaneo(nombre, reemplazar) {
    const motivo = porQueNoSePuedeEscanear();
    if (motivo) { nota(motivo, 'error'); return; }
    cancelarEscaneo();
    Object.assign(escaner, { sesion: idSesion(), nombre, reemplazar: !!reemplazar, estado: 'preparando', codigo: '',
      n: 0, total: MUESTRAS_ESCANEO, error: '', aes: null, seq: 0, esperando: 0,
      cuadros: new Map(), mejorCara: 0, fotoPerfil: null, id: '' });
    const sesion = escaner.sesion;
    if (location.hash !== '#escanear') location.hash = '#escanear';
    else render();
    try {
      // La clave de esta sesión: solo la PC de la casa puede calcular la misma
      const par = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
      const pc = await crypto.subtle.importKey('raw', claveABytes(cam.clave), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
      const secreto = await crypto.subtle.deriveBits({ name: 'ECDH', public: pc }, par.privateKey, 256);
      const hkdf = await crypto.subtle.importKey('raw', secreto, 'HKDF', false, ['deriveKey']);
      const aes = await crypto.subtle.deriveKey(
        { name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode(sesion), info: new TextEncoder().encode('blok-registro-v1') },
        hkdf, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
      const publica = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
      await abrirCamaraCelular();
      if (escaner.sesion !== sesion || escaner.estado !== 'preparando') { cerrarCamaraCelular(); return; } // canceló
      escaner.aes = aes;
      escaner.estado = 'esperando_pc';
      cliente.publish(base() + 'camara/registro/cmd', JSON.stringify({
        accion: 'empezar', sesion, nombre, clave: bytesAClave(publica), reemplazar: escaner.reemplazar,
      }), { qos: 1 });
      escaner.timer = setTimeout(() => {
        if (escaner.sesion === sesion && escaner.estado === 'esperando_pc') {
          fallarEscaneo('La PC de la cámara no respondió. Revisa que esté encendida y vigilando.');
        }
      }, 12000);
      render();
    } catch (e) {
      if (escaner.sesion !== sesion) return;
      fallarEscaneo(e && e.name === 'NotAllowedError'
        ? 'No diste permiso para usar la cámara. Actívalo en los ajustes del teléfono, en BloK o en Safari.'
        : 'No se pudo abrir la cámara del celular.');
    }
  }

  async function enviarCuadro() {
    if (escaner.estado !== 'capturando' || escaner.esperando || !escaner.aes) return;
    const v = $('#escanerVideo');
    if (!v || v.readyState < 2 || !v.videoWidth || !cliente || !cliente.connected) {
      setTimeout(enviarCuadro, 300);
      return;
    }
    escaner.esperando = Date.now();
    const sesion = escaner.sesion;
    const escala = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
    lienzoEscaner.width = Math.round(v.videoWidth * escala);
    lienzoEscaner.height = Math.round(v.videoHeight * escala);
    lienzoEscaner.getContext('2d').drawImage(v, 0, 0, lienzoEscaner.width, lienzoEscaner.height);
    const foto = await new Promise((ok) => lienzoEscaner.toBlob(ok, 'image/jpeg', 0.8));
    if (!foto || escaner.sesion !== sesion || escaner.estado !== 'capturando') { escaner.esperando = 0; return; }
    const seq = ++escaner.seq;
    // Los últimos cuadros quedan a mano para sacar la foto de perfil del que la PC acepte como muestra
    escaner.cuadros.set(seq, foto);
    for (const k of escaner.cuadros.keys()) if (k < seq - 4) escaner.cuadros.delete(k);
    const cabeza = new Uint8Array(12);
    cabeza.set(new TextEncoder().encode(sesion), 0);
    new DataView(cabeza.buffer).setUint32(8, seq);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cifrado = new Uint8Array(await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: cabeza }, escaner.aes, await foto.arrayBuffer()));
    const paquete = new Uint8Array(24 + cifrado.length);
    paquete.set(cabeza, 0);
    paquete.set(iv, 12);
    paquete.set(cifrado, 24);
    cliente.publish(base() + 'camara/registro/foto', paquete, { qos: 0 });
    // Si la respuesta se pierde, a los 3 s se manda otro cuadro
    setTimeout(() => {
      if (escaner.sesion === sesion && escaner.seq === seq && escaner.esperando) {
        escaner.esperando = 0;
        enviarCuadro();
      }
    }, 3000);
  }

  function recibirRegistro(r) {
    if (r && r.fuente === 'camara') { recibirMuestras(r); return; }
    if (!r || r.sesion !== escaner.sesion || !escaneando()) return;
    clearTimeout(escaner.timer);
    escaner.n = r.n || 0;
    escaner.total = r.total || escaner.total;
    if (r.estado === 'listo') {
      escaner.estado = 'listo';
      escaner.id = r.id || '';
      cerrarCamaraCelular();
      try { if (navigator.vibrate) navigator.vibrate([60, 80, 60]); } catch (e) { /* sin vibración */ }
      // Su foto de perfil sale del escaneo (si no tenía ya una en este teléfono)
      if (escaner.fotoPerfil && escaner.id && !fotosLocales[escaner.id]) {
        const id = escaner.id;
        escaner.fotoPerfil.then((url) => {
          if (!url) return;
          fotosLocales[id] = url;
          guardarFotos();
          render();
          golpeFoto();
        });
      }
    } else if (r.estado === 'cancelado') {
      escaner.estado = 'cancelado';
      cerrarCamaraCelular();
    } else if (r.estado === 'error') {
      fallarEscaneo(r.codigo === 'nombre' ? 'Ese nombre no sirve: escribe un nombre con letras.' : 'La PC no pudo hacer el escaneo.');
      return;
    } else if (escaner.estado === 'esperando_pc') {
      escaner.estado = 'capturando';
      enviarCuadro();
    } else if (r.seq && r.seq === escaner.seq) {
      escaner.esperando = 0;
      escaner.codigo = r.codigo || '';
      // La foto de perfil: la del cuadro aceptado donde la cara se vio más grande (de frente y cerca)
      const cara = Array.isArray(r.cara) && r.cara.length === 4 ? r.cara.map(Number) : null;
      if (r.codigo === 'muestra' && cara && cara[2] > escaner.mejorCara && escaner.cuadros.has(r.seq)) {
        escaner.mejorCara = cara[2];
        escaner.fotoPerfil = fotoCuadrada(escaner.cuadros.get(r.seq), cara).catch(() => null);
      }
      if (r.codigo === 'muestra') { try { if (navigator.vibrate) navigator.vibrate(15); } catch (e) { /* nada */ } }
      setTimeout(enviarCuadro, 120);
    }
    render();
  }

  function cancelarEscaneo() {
    clearTimeout(escaner.timer);
    if (escaneando() && escaner.sesion && cliente && cliente.connected) {
      cliente.publish(base() + 'camara/registro/cmd', JSON.stringify({ accion: 'cancelar', sesion: escaner.sesion }), { qos: 1 });
    }
    if (escaneando()) escaner.estado = 'cancelado';
    cerrarCamaraCelular();
  }

  /* ---------- Muestras de una cara con la cámara de seguridad ----------
     Pedido del usuario (2026-12-06): las del celular se parecen poco a lo que ve la cámara y la confundía con otras
     personas. La PC de la casa toma las muestras del video de la cámara elegida (camara.CapturaCamara), manda el
     avance por «registro» (como el escaneo) y al final la cara que tomó: se guarda solo si aquí se confirma. */
  const muestrasCam = { sesion: '', camId: 'tapo', id: '', nombre: '', estado: '', codigo: '', n: 0, total: 30,
    cara: null, foto: '', error: '', timer: null, fotos: null };
  const TEXTOS_MUESTRAS = {
    empezo: 'Párate frente a la cámara, a 1 o 2 metros, y mírala.',
    sin_cara: 'La cámara no ve una cara: párate de frente, a 1 o 2 metros, con la cara despejada.',
    varias: 'Hay más de una persona cerca de la cámara: que solo esté quien se registra.',
    lejos: 'Acércate más a la cámara: a 1 o 2 metros.',
    // La cara es grande pero no se ve clara (de lado, a contraluz o con el sol de frente): antes la PC decía «lejos»
    // y la persona se acercaba más, quedando debajo de la cámara (el usuario, 2026-12-18)
    mira: 'La cámara te ve, pero no clara la cara: mírala de frente. Si te da el sol en la cara, ponte en la sombra.',
    gira: 'Bien. Mueve la cabeza despacio: a un lado, al otro, arriba y abajo.',
    muestra: 'Bien. Mueve la cabeza despacio: a un lado, al otro, arriba y abajo.',
    otra_persona: 'Esa cara no se parece a las anteriores: que solo se registre una persona.',
  };
  const tomandoMuestras = () => ['esperando_pc', 'capturando', 'revisar', 'guardando'].includes(muestrasCam.estado);

  function elegirCamaraMuestras(id, nombre) {
    if (!variasCamaras()) { empezarMuestras(id, nombre, 'tapo'); return; }
    abrirHoja('¿Con qué cámara?', `<div class="formulario">
      <p class="hoja-texto">Elige la que ve a ${esc(nombre)} de frente y de cerca, por donde entra a la casa.</p>
      <div class="lista">${camaras().map((c) => `<button type="button" class="fila" data-accion="muestras-elegir" data-camara="${esc(c.id)}" data-id="${esc(id || '')}" data-nombre="${esc(nombre)}"${enLinea(c) ? '' : ' disabled'}>
          <span class="fila-icono">${icono('camara')}</span>
          <span class="fila-texto"><span class="fila-titulo">${esc(nombreCamara(c))}</span><span class="fila-sub">${enLinea(c) ? 'En línea' : 'Sin conexión'}</span></span>
          ${icono('derecha', 'ic--20 fila-flecha')}
        </button>`).join('')}</div>
    </div>`);
  }

  function ordenMuestras(accion) {
    const c = camDe(muestrasCam.camId) || cam;
    cliente.publish(temaDe(c) + 'cmd', 'caras:' + JSON.stringify({ accion, sesion: muestrasCam.sesion, id: muestrasCam.id, nombre: muestrasCam.nombre, nuevo: !muestrasCam.id }), { qos: 1 });
  }

  function empezarMuestras(id, nombre, camId) {
    const c = camDe(camId);
    if (!cliente || !cliente.connected || !c || !enLinea(c)) {
      nota('Sin conexión con la PC de la cámara. Inténtalo otra vez.', 'error');
      return;
    }
    cerrarHoja(true);
    Object.assign(muestrasCam, { sesion: idSesion(), camId, id: id || '', nombre, estado: 'esperando_pc', codigo: 'empezo', n: 0,
      total: 30, cara: null, foto: '', error: '' });
    ordenMuestras('empezar');
    esperarMuestras(15000, 'La cámara no respondió. Revisa que la PC esté vigilando e inténtalo otra vez.');
    // La foto de la cámara, a cada rato, mientras llega el video en vivo (o si este celular no puede verlo): con el
    // video ya no se piden (cada foto pasa por el servidor MQTT, que tiene su límite al mes)
    clearInterval(muestrasCam.fotos);
    muestrasCam.fotos = setInterval(() => {
      const cc = camDe(muestrasCam.camId);
      if (!['esperando_pc', 'capturando'].includes(muestrasCam.estado)) { clearInterval(muestrasCam.fotos); return; }
      if (cc && vivoMuestrasViendo(cc)) return;
      if (cc && !cc.instantaneaPedida && cliente && cliente.connected) {
        cliente.publish(temaDe(cc) + 'cmd', 'instantanea', { qos: 1 });
        cc.instantaneaPedida = Date.now();
        setTimeout(() => { if (cc.instantaneaPedida && Date.now() - cc.instantaneaPedida >= 5000) cc.instantaneaPedida = 0; }, 5000);
      }
    }, 1200);
    vivo.reintentos = {};
    if (location.hash !== '#muestras') location.hash = '#muestras'; // el video se pide al entrar (hashchange)
    else { render(); abrirVivoMuestras(); }
  }

  /* El video EN VIVO de la cámara mientras se toman las muestras (el usuario, 2026-12-18: «el video de añadir es
     demasiado retraso»). Antes eran fotos pedidas por el servidor MQTT cada 1.2 s: medido ese día en la Entrada, cada
     foto tardaba 0.3-1.4 s en llegar y ya venía 2-3 s vieja (la hora de la cámara impresa en ella), así que lo que se
     veía iba 2-5 s atrasado y cambiaba cada 2-3 s. Ahora es el mismo video de «Ver en vivo» (go2rtc en Oracle, sin
     pasar por la PC). Las muestras no cambian: la PC las toma del video grande de la cámara, no de lo que ve el
     celular. Si el video no llega (o el celular no puede), siguen las fotos como antes. */
  const vivoMuestrasActivo = () => st.vista === 'muestras' && ['esperando_pc', 'capturando'].includes(muestrasCam.estado);
  function vivoMuestrasViendo(c) {
    const s = sesionDe(c.id);
    return !!s && s.estado === 'en_vivo' && !s.bloqueado && !!s.pc;
  }
  function abrirVivoMuestras() {
    const c = camDe(muestrasCam.camId);
    if (!vivoMuestrasActivo() || !c || !window.RTCPeerConnection || !cliente || !cliente.connected || !puedeVerse(c)) return;
    if (abierta(sesionDe(c.id))) return;
    verEnVivo(c);
  }

  function esperarMuestras(ms, error) {
    clearTimeout(muestrasCam.timer);
    muestrasCam.timer = setTimeout(() => {
      if (!tomandoMuestras()) return;
      muestrasCam.estado = 'error';
      muestrasCam.error = error;
      clearInterval(muestrasCam.fotos);
      render();
    }, ms);
  }

  function recibirMuestras(r) {
    if (!r || r.sesion !== muestrasCam.sesion || !tomandoMuestras()) return;
    clearTimeout(muestrasCam.timer);
    muestrasCam.n = r.n || 0;
    muestrasCam.total = r.total || muestrasCam.total;
    if (r.estado === 'capturando') {
      muestrasCam.estado = 'capturando';
      muestrasCam.codigo = r.codigo || muestrasCam.codigo;
      muestrasCam.cara = Array.isArray(r.cara) && r.cara.length === 4 ? r.cara.map(Number) : null;
      if (r.codigo === 'muestra') { try { if (navigator.vibrate) navigator.vibrate(15); } catch (e) { /* nada */ } }
      esperarMuestras(20000, 'Se perdió la conexión con la cámara mientras tomaba las muestras.');
    } else if (r.estado === 'revisar') {
      muestrasCam.estado = 'revisar';
      muestrasCam.foto = typeof r.foto === 'string' && /^[A-Za-z0-9+/=]+$/.test(r.foto) ? r.foto : '';
      clearInterval(muestrasCam.fotos);
    } else if (r.estado === 'listo') {
      muestrasCam.estado = 'listo';
      if (r.id) muestrasCam.id = String(r.id);
      // Su foto de perfil: la cara que tomó la cámara (si no tenía una en este teléfono)
      if (muestrasCam.id && muestrasCam.foto && !fotosLocales[muestrasCam.id]) {
        fotosLocales[muestrasCam.id] = 'data:image/jpeg;base64,' + muestrasCam.foto;
        guardarFotos();
      }
      try { if (navigator.vibrate) navigator.vibrate([60, 80, 60]); } catch (e) { /* sin vibración */ }
    } else if (r.estado === 'cancelado' || r.estado === 'error') {
      muestrasCam.estado = 'cancelado';
      muestrasCam.error = r.codigo === 'tiempo' ? 'En 2 minutos no se juntaron suficientes muestras. Acércate más a la cámara, de frente, y que no haya nadie más cerca.'
        : r.codigo === 'sin_respuesta' ? 'No se confirmó a tiempo: no se guardó nada.'
        : r.codigo === 'persona' ? 'La PC no encontró a esa persona en la familia.'
        : r.codigo === 'nombre' ? 'Ese nombre no sirve: escribe un nombre con letras.'
        : 'No se guardó nada.';
      clearInterval(muestrasCam.fotos);
    }
    render();
  }

  function cancelarMuestras() {
    if (tomandoMuestras() && cliente && cliente.connected) ordenMuestras('cancelar');
    if (tomandoMuestras()) { muestrasCam.estado = 'cancelado'; muestrasCam.error = 'No se guardó nada.'; }
    clearTimeout(muestrasCam.timer);
    clearInterval(muestrasCam.fotos);
  }

  function vistaMuestras() {
    const m = muestrasCam;
    const c = camDe(m.camId) || cam;
    const partes = [`<a class="volver" href="${m.id ? `#perfil=${encodeURIComponent(m.id)}` : '#familia'}">${icono('derecha')}<span>${m.id ? esc(m.nombre) : 'Familia'}</span></a>`];
    if (m.estado === 'listo') {
      partes.push(titular('Listo', `${m.n} muestras de la cámara para ${esc(m.nombre)}`));
      partes.push(vacio('escudoCheck', 'Ahora lo reconoce mejor',
        'Las muestras son de la misma cámara que vigila. Hazlo también de noche, cuando esté oscuro, para que lo reconozca con la luz infrarroja.'));
      partes.push(`<div class="acciones"><a class="enlace" href="#perfil=${encodeURIComponent(m.id)}">Volver a su perfil ${icono('derecha', 'ic--20')}</a></div>`);
      return partes.join('');
    }
    if (m.estado === 'revisar' || m.estado === 'guardando') {
      partes.push(titular(`¿Es ${m.nombre}?`, `La cámara juntó ${m.n} muestras de esta cara`)); // (titular escapa el título)
      partes.push(`<section class="escaner">
        ${m.foto ? `<img class="muestras-foto" src="data:image/jpeg;base64,${m.foto}" alt="La cara que tomó la cámara">` : ''}
        <p class="hoja-texto">Guárdalas solo si es ${esc(m.nombre)}: desde ahora la cámara la va a tratar como de la familia.</p>
        <div class="escaner-botones">
          ${boton({ accion: 'muestras-guardar', texto: m.estado === 'guardando' ? 'Guardando…' : `Sí, es ${esc(m.nombre)}: guardar`, tipo: 'fuerte', ic: 'check', deshabilitado: m.estado === 'guardando' })}
          <button type="button" class="enlace" data-accion="muestras-descartar">No es: descartar</button>
        </div>
      </section>`);
      return partes.join('');
    }
    if (!tomandoMuestras()) {
      partes.push(titular('Muestras con la cámara', ''));
      partes.push(vacio('camara', 'No se tomaron las muestras', esc(m.error || 'No se guardó nada.')));
      if (m.id) {
        partes.push(`<div class="acciones"><button type="button" class="boton boton--fuerte" data-accion="muestras-camara" data-id="${esc(m.id)}" data-nombre="${esc(m.nombre)}"><span>Intentar otra vez</span><span class="boton-circulo">${icono('camara', 'ic--20')}</span></button></div>`);
      }
      return partes.join('');
    }
    const texto = m.estado === 'esperando_pc' ? 'Conectando con la cámara…' : TEXTOS_MUESTRAS[m.codigo] || TEXTOS_MUESTRAS.empezo;
    // El video en vivo encima de la foto: la foto se ve hasta que llega el video (y si no llega, sigue la foto)
    const sv = sesionDe(c.id);
    const conVivo = abierta(sv);
    const viendo = conVivo && vivoMuestrasViendo(c);
    const parado = conVivo && !!sv.bloqueado; // el iPhone no lo dejó arrancar solo: ▶ encima (mientras, la foto)
    const caja = m.cara ? `<span class="muestras-cara${m.codigo === 'muestra' || m.codigo === 'gira' ? ' muestras-cara--bien' : ''}" style="left:${(m.cara[0] * 100).toFixed(1)}%;top:${(m.cara[1] * 100).toFixed(1)}%;width:${(m.cara[2] * 100).toFixed(1)}%;height:${(m.cara[3] * 100).toFixed(1)}%" aria-hidden="true"></span>` : '';
    partes.push(titular(`Muestras de ${m.nombre}`, `${variasCamaras() ? `Con «${esc(nombreCamara(c))}». ` : ''}A 1 o 2 metros, de frente, solo esa persona cerca`));
    partes.push(`<section class="escaner">
      <p class="escaner-texto" role="status">${esc(texto)}<span class="escaner-cuenta">${m.n} de ${m.total}</span></p>
      <div class="progreso" role="progressbar" aria-label="Muestras de la cara" aria-valuemin="0" aria-valuemax="${m.total}" aria-valuenow="${m.n}">
        <span class="progreso-barra" style="width: ${Math.round((100 * m.n) / m.total)}%"></span>
      </div>
      <div class="muestras-marco">
        ${conVivo ? `<video data-vivo="${esc(c.id)}" class="vivo-video muestras-video" playsinline autoplay muted></video>${VIVO_LIENZO
          ? `<canvas data-lienzo="${esc(c.id)}" class="vivo-lienzo" width="640" height="360" aria-hidden="true"></canvas>` : ''}` : ''}
        ${viendo ? '' : c.instantaneaUrl ? `<img class="muestras-imagen" src="${c.instantaneaUrl}" alt="Lo que ve la cámara ahora">` : '<span class="muestras-espera">Pidiendo la imagen de la cámara…</span>'}
        ${parado ? `<button type="button" class="monitor-play muestras-play" data-accion="vivo-reanudar" aria-label="Ver la cámara en vivo">${icono('play')}</button>` : ''}
        ${caja}
      </div>
      <p class="ayuda-lista">${viendo ? 'Es la cámara en vivo: muévete despacio.' : 'La imagen llega con un poco de atraso: muévete despacio.'} Mejor en la sombra: con el sol de frente, a la cámara le cuesta ver la cara. La alarma queda en pausa mientras tanto.</p>
      <div class="escaner-botones">
        <button type="button" class="enlace" data-accion="muestras-cancelar">Cancelar</button>
      </div>
    </section>`);
    return partes.join('');
  }

  function vistaEscanear() {
    const e = escaner;
    const partes = [`<a class="volver" href="#familia">${icono('derecha')}<span>Familia</span></a>`];
    if (e.estado === 'listo') {
      partes.push(titular(`${e.nombre} ya está en la familia`, `${e.n} muestras de su cara`));
      const persona = { id: e.id, nombre: e.nombre };
      partes.push(e.id && fotoDe(e.id)
        ? `<section class="perfil-listo">${avatar(persona, 'avatar--grande avatar--aparece')}
            <p class="vacio-texto">Desde ahora la cámara lo reconoce y no avisa por él. Su foto salió del escaneo: la puedes cambiar en su perfil.</p>
          </section>`
        : vacio('escudoCheck', 'Listo',
          'Desde ahora la cámara lo reconoce y no avisa por él. Si alguna vez no lo reconoce, escanéalo otra vez con otra luz.'));
      partes.push(`<div class="acciones">${boton({ accion: 'agregar-familiar', texto: 'Escanear a otra persona', tipo: 'fuerte', ic: 'escanear' })}
        ${e.id ? `<a class="enlace" href="#perfil=${encodeURIComponent(e.id)}">Ver su perfil ${icono('derecha', 'ic--20')}</a>` : ''}</div>`);
      return partes.join('');
    }
    if (!escaneando()) {
      partes.push(titular('Escanear', ''));
      partes.push(vacio('escanear', e.estado === 'error' ? 'No se pudo escanear' : 'Escaneo cancelado',
        esc(e.error || 'No se guardó nada.')));
      partes.push(`<div class="acciones">${boton({ accion: 'agregar-familiar', texto: 'Escanear a un familiar', tipo: 'fuerte', ic: 'escanear', deshabilitado: !camaraEnLinea() })}</div>`);
      return partes.join('');
    }
    const texto = e.estado === 'preparando' ? 'Abriendo la cámara…'
      : e.estado === 'esperando_pc' ? 'Conectando con la PC de la casa…'
      : e.estado === 'guardando' ? 'Guardando…'
      : TEXTOS_ESCANER[e.codigo] || TEXTOS_ESCANER.empezo;
    const bien = e.codigo === 'muestra' || e.codigo === 'gira';
    partes.push(titular(`Escaneando a ${e.nombre}`, 'El celular frente a su cara, a unos 40 cm, con buena luz'));
    // La instrucción va arriba del video: así se lee sin tener que bajar mientras se sostiene el celular
    partes.push(`<section class="escaner">
      <p class="escaner-texto" role="status">${esc(texto)}<span class="escaner-cuenta">${e.n} de ${e.total}</span></p>
      <div class="progreso" role="progressbar" aria-label="Muestras de la cara" aria-valuemin="0" aria-valuemax="${e.total}" aria-valuenow="${e.n}">
        <span class="progreso-barra" style="width: ${Math.round((100 * e.n) / e.total)}%"></span>
      </div>
      <div class="escaner-marco${e.frente ? ' escaner-marco--espejo' : ''}">
        <video id="escanerVideo" class="escaner-video" muted playsinline autoplay></video>
        <span class="escaner-ovalo${bien ? ' escaner-ovalo--bien' : ''}" aria-hidden="true"></span>
      </div>
      <div class="escaner-botones">
        ${e.n >= 10 ? boton({ accion: 'escaner-terminar', texto: 'Guardar ya', tipo: 'fuerte', ic: 'check', deshabilitado: e.estado === 'guardando' }) : ''}
        ${boton({ accion: 'escaner-girar', texto: e.frente ? 'Usar la cámara de atrás' : 'Usar la cámara de adelante', tipo: 'suave', ic: 'reiniciar' })}
        <button type="button" class="enlace" data-accion="escaner-cancelar">Cancelar</button>
      </div>
    </section>`);
    return partes.join('');
  }

  /* ---------- Avisos push de la cámara ----------
     Los firma la PC de la casa con su propia clave. Llegan a su propio service worker (sw-camara.js, alcance
     ./camara/) con su propia suscripción: la del service worker de la app (sw.js) era la de la alarma. */

  async function registroCamara() {
    const reg = await navigator.serviceWorker.register('sw-camara.js', { scope: './camara/' });
    if (reg.active) return reg;
    const w = reg.installing || reg.waiting;
    await new Promise((ok) => {
      if (!w) { ok(); return; }
      w.addEventListener('statechange', () => { if (w.state === 'activated') ok(); });
      setTimeout(ok, 5000);
    });
    return reg;
  }

  async function suscribirAvisosCamara() {
    if (!cam.vapid) throw new Error('La PC de la cámara todavía no mandó su clave.');
    const reg = await registroCamara();
    let sub = await reg.pushManager.getSubscription();
    if (sub && prefs.camVapidUsada && prefs.camVapidUsada !== cam.vapid) {
      if (cliente && cliente.connected) cliente.publish(base() + 'camara/push/baja', sub.endpoint, { qos: 1 });
      await sub.unsubscribe();
      sub = null;
    }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveABytes(cam.vapid) });
    prefs.camVapidUsada = cam.vapid;
    prefs.camSuscripcion = JSON.stringify(sub.toJSON());
    guardarPrefs();
    registrarTelefonoCamara(cliente);
  }

  async function desactivarAvisosCamara() {
    try {
      const reg = await navigator.serviceWorker.getRegistration('./camara/');
      const sub = reg && await reg.pushManager.getSubscription();
      if (sub) {
        if (cliente && cliente.connected) cliente.publish(base() + 'camara/push/baja', sub.endpoint, { qos: 1 });
        await sub.unsubscribe();
      }
    } catch (e) { /* ya no estaba suscrito */ }
    prefs.camSuscripcion = '';
  }

  /* Activar los avisos en ESTE teléfono (el interruptor de Ajustes o la tarjeta de Inicio). Cada app web tiene su
     propia suscripción: los avisos que se activaron en la app de GitHub Pages no llegan a la de Firebase (pasó el
     2026-12-03: la PC mandaba los avisos, Apple los aceptaba, pero la app nueva nunca los había activado). */
  const avisosPosibles = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const avisosActivos = () => !!prefs.avisosCamara && avisosPosibles() && Notification.permission === 'granted';

  async function activarAvisosCamara() {
    if (!avisosPosibles()) {
      nota(esIOS()
        ? 'En iPhone, primero agrega la app a la pantalla de inicio. Después activa los avisos desde ahí.'
        : 'Este navegador no permite avisos.', 'error');
      return false;
    }
    let permiso = Notification.permission;
    if (permiso === 'default') {
      try { permiso = await Notification.requestPermission(); } catch (err) { permiso = 'denied'; }
    }
    if (permiso !== 'granted') {
      nota('El teléfono no dio permiso para avisos. Actívalo en Ajustes del teléfono → Notificaciones → BloK.', 'error');
      render();
      return false;
    }
    let ok = true;
    try {
      prefs.avisosCamara = true;
      await suscribirAvisosCamara();
      nota('Listo: la cámara te va a avisar aunque la app esté cerrada.');
    } catch (err) {
      prefs.avisosCamara = false;
      ok = false;
      nota('No se pudieron activar los avisos de la cámara en este teléfono. Inténtalo otra vez.', 'error');
    }
    guardarPrefs();
    render();
    return ok;
  }

  // «Mandarme un aviso de prueba»: la PC lo manda solo a este teléfono y contesta en avisos.prueba
  let pruebaAviso = null; // {desde, timer} mientras se espera la respuesta de la PC
  async function probarAvisoCamara() {
    if (cliente && cliente.connected) await revisarSuscripcionCamara(cliente); // la prueba va a la de verdad
    if (!avisosActivos()) {
      nota('Este teléfono no tiene los avisos activados. Enciende «Avisos de la cámara» otra vez.', 'error');
      render();
      return;
    }
    if (!prefs.camSuscripcion || !cliente || !cliente.connected || !camaraEnLinea()) {
      nota('Sin conexión con la PC de la cámara. Inténtalo otra vez.', 'error');
      return;
    }
    clearTimeout(pruebaAviso && pruebaAviso.timer);
    pruebaAviso = {
      desde: Date.now(),
      timer: setTimeout(() => {
        pruebaAviso = null;
        nota('La PC no contestó. Revisa que esté vigilando e inténtalo otra vez.', 'error');
        render();
      }, 20000),
    };
    cliente.publish(base() + 'camara/cmd', 'aviso-prueba:' + suscripcionParaPc(), { qos: 1 });
    nota('Pedido enviado. Si cierras la app, el aviso te llega en unos segundos.');
    render();
  }

  function resultadoPruebaAviso() {
    const r = cam.avisos && cam.avisos.prueba;
    if (!pruebaAviso || !r || !(r.t * 1000 >= pruebaAviso.desde - 2000)) return;
    clearTimeout(pruebaAviso.timer);
    pruebaAviso = null;
    if (r.codigo === 201) nota('Apple o Google recibió el aviso: ya debería aparecerte. Si no lo ves, revisa en Ajustes del teléfono que las notificaciones de BloK estén permitidas.');
    else nota(`El aviso no se entregó (código ${r.codigo}${r.motivo ? ' · ' + r.motivo : ''}). Apaga y vuelve a encender «Avisos de la cámara».`, 'error');
  }

  // La suscripción a los avisos tal como la anota la PC: con «hd» si este teléfono eligió los videos en 1080p (la PC
  // graba el 1080p solo si algún teléfono de la casa lo eligió, y lo borra de su memoria cuando lo bajan ellos) y con
  // «pitido» si pidió el aviso del pitido
  function suscripcionParaPc() {
    try {
      const s = JSON.parse(prefs.camSuscripcion);
      if (prefs.videosHd) s.hd = true;
      if (prefs.avisoPitido) s.pitido = true; // «Avisarme cuando pite»: el aviso del pitido solo a este celular
      return JSON.stringify(s);
    } catch (e) {
      return prefs.camSuscripcion;
    }
  }

  /* La suscripción de verdad del teléfono, no la guardada. El 2026-12-11 el iPhone la cambió solo y la app seguía
     mandando la del 12-03: la PC enviaba y Apple aceptaba, pero a una suscripción que ya no era la del teléfono (ni el
     aviso de prueba llegaba; apagar y encender «Avisos de la cámara» lo arregló). En cada conexión (al abrir la app y
     al volver a ella) y antes del aviso de prueba: si cambió, la vieja se da de baja en la PC y se anota la nueva; si
     ya no hay ninguna, se vuelve a suscribir, y si eso no se puede, Inicio dice que este teléfono no recibe avisos. */
  const firmaSuscripcion = (j) => {
    try {
      const s = JSON.parse(j);
      return `${s.endpoint}|${s.keys && s.keys.p256dh}|${s.keys && s.keys.auth}`;
    } catch (e) {
      return '';
    }
  };
  let suscripcionPerdida = false; // no había ninguna y la clave de la PC todavía no llegaba (se resuelve en 'vapid')

  async function revisarSuscripcionCamara(c) {
    if (prefs.modo === 'real' && avisosActivos()) {
      try {
        const reg = await navigator.serviceWorker.getRegistration('./camara/');
        const sub = reg && await reg.pushManager.getSubscription();
        if (!sub) {
          if (!cam.vapid) { suscripcionPerdida = true; return; }
          suscripcionPerdida = false;
          try {
            await suscribirAvisosCamara(); // (ya la anota en la PC)
          } catch (err) {
            prefs.avisosCamara = false; // sin suscripción no le llega nada: que Inicio lo diga, con «Activar avisos»
            guardarPrefs();
            render();
          }
          return;
        }
        const viva = JSON.stringify(sub.toJSON());
        if (firmaSuscripcion(viva) !== firmaSuscripcion(prefs.camSuscripcion || '')) {
          let vieja = '';
          try { vieja = JSON.parse(prefs.camSuscripcion).endpoint || ''; } catch (e) { /* no había */ }
          if (vieja && vieja !== sub.endpoint && c && c.connected) {
            c.publish(base() + 'camara/push/baja', vieja, { qos: 1 });
          }
          prefs.camSuscripcion = viva;
          guardarPrefs();
        }
      } catch (e) { /* se queda con la guardada */ }
    }
    registrarTelefonoCamara(c);
  }

  // En cada conexión (y al cambiar la calidad de los videos): si la PC lo olvidó (o es otra PC), lo vuelve a anotar
  function registrarTelefonoCamara(c) {
    if (prefs.modo !== 'real' || !prefs.avisosCamara || !prefs.camSuscripcion || !c || !c.connected) return;
    c.publish(base() + 'camara/push/alta', suscripcionParaPc(), { qos: 1 });
  }

  function publicarAjustesCamara() {
    if (cliente && cliente.connected) {
      cliente.publish(base() + 'camara/ajustes', JSON.stringify(cam.ajustes), { qos: 1, retain: true });
      return true;
    }
    return false;
  }

  // La zona es de cada cámara: la de la 1 va en camara/ajustes (con lo de la casa), las demás en lo suyo
  function publicarZona(c) {
    if (c.id === 'tapo') return publicarAjustesCamara();
    if (!cliente || !cliente.connected) return false;
    cliente.publish(temaDe(c) + 'ajustes', JSON.stringify({ zona: c.ajustes.zona }), { qos: 1, retain: true });
    return true;
  }

  function seccionEmergencias() {
    const c = prefs.contactos;
    return `<section class="grupo">
        <h2 class="rotulo-seccion">Emergencias</h2>
        <div class="lista">
          <button type="button" class="fila" data-accion="contactos">
            <span class="fila-icono">${icono('telefono')}</span>
            <span class="fila-texto"><span class="fila-titulo">${esc(c.casetaNombre || 'Caseta de seguridad')}</span><span class="fila-sub">${c.caseta ? esc(c.caseta) : 'Sin agregar'}</span></span>
            ${icono('derecha', 'ic--20 fila-flecha')}
          </button>
          <button type="button" class="fila" data-accion="contactos">
            <span class="fila-icono fila-icono--peligro">${icono('telefono')}</span>
            <span class="fila-texto"><span class="fila-titulo">Emergencias</span><span class="fila-sub">${esc(c.emergencias || '911')}</span></span>
            ${icono('derecha', 'ic--20 fila-flecha')}
          </button>
        </div>
        <p class="ayuda-lista">Cuando la cámara ve a un desconocido, la app te muestra un botón para llamar a cada uno con un toque.${prefs.modo === 'real' ? ' Se comparten con tu familia.' : ''}</p>
      </section>`;
  }

  function textoSirena() {
    if (!cam.ajustes.sirena) return 'Apagada: la cámara solo te avisa al celular.';
    const tapo = (cam.estado && cam.estado.tapo) || '';
    if (tapo === 'contraseña incorrecta') return 'La PC no pudo entrar a la Tapo: revisa la contraseña de la app Tapo en Menu.bat → Configurar cámaras.';
    if (tapo.startsWith('bloqueada')) return 'La Tapo bloqueó el acceso un rato por intentos fallidos. La PC vuelve a intentar sola.';
    if (tapo !== 'conectada') return 'Conectando con la Tapo…';
    if (sirenaSonando()) return cam.ajustes.sirena_prueba ? 'Habría sonado, pero estás probando sin sonar.'
      : '¡Está sonando! Se calla si reconoce a alguien de la familia o con «Apagar sirena».';
    if (cam.ajustes.sirena_prueba) return 'Pita 1 s al ver a alguien. Mientras pruebas, no suena como alarma.';
    if (sirenaCamara() === 'familia') return 'En pausa: hay alguien de la familia a la vista.';
    return `Pita 1 s al ver a alguien. Si en ${graciaSirena()} s no reconoce una cara de la familia, suena como alarma.`;
  }

  // «Pausar juntas» (el usuario, 2026-12-13): encendido, las cámaras miran el mismo lugar (una reconoce y todas en
  // pausa; un solo pitido); apagado, están en lugares distintos, una adelante y otra atrás (cada una reconoce)
  function textoPausaJuntas() {
    const dos = camaras().length === 2;
    return casa().ajustes.pausa_juntas
      ? `Para cámaras que miran el mismo lugar: si una te reconoce, ${dos ? 'las dos quedan' : 'todas quedan'} en pausa, y pitan una sola vez.`
      : 'Apagado, para cámaras en lugares distintos (adelante y atrás): cada una tiene que reconocer tu cara.';
  }

  // «Guardar los videos de la familia» (el usuario, 2026-12-15): encendido, si la cámara reconoce a alguien de la familia
  // o alguien usa Face ID, el video no se borra: llega a «Videos» de todos los celulares de la casa, con quién era
  // (sin aviso: no pasó nada). Es de la casa: lo cambia para todos
  function textoGuardarFamilia() {
    return casa().ajustes.guardar_familia
      ? 'Activado para toda la casa: aunque la cámara te reconozca o uses Face ID, el video llega a «Videos» de todos, con quién era.'
      : 'Apagado: si la cámara reconoce a alguien de la familia o usan Face ID, el video se borra. Es para toda la casa.';
  }

  function seccionCamara() {
    if (prefs.modo !== 'real') return '';
    const deshabilitado = camaraEnLinea() ? '' : ' disabled';
    const av = cam.avisos;
    let ayuda = 'La cámara solo avisa por personas que no reconoce como de la familia.';
    if (!camaraEnLinea()) ayuda = 'La PC que mira la cámara no está conectada: estos ajustes se pueden cambiar cuando lo esté.';
    else if (prefs.avisosCamara && av) {
      ayuda = `La cámara avisa a ${av.telefonos} ${av.telefonos === 1 ? 'teléfono' : 'teléfonos'}.`
        + (av.ultimo === 201 ? ' El último aviso se entregó bien.'
          : av.ultimo ? ` El último aviso no se entregó (código ${av.ultimo}).` : '');
    }
    return `<section class="grupo">
        <h2 class="rotulo-seccion">Cámara</h2>
        <div class="lista">
          <a class="fila" href="#familia">
            <span class="fila-icono">${icono('usuarios')}</span>
            <span class="fila-texto"><span class="fila-titulo">Familia</span><span class="fila-sub">${textoFamilia()}</span></span>
            ${icono('derecha', 'ic--20 fila-flecha')}
          </a>
          <label class="fila" for="swAvisosCamara">
            <span class="fila-icono">${icono('campana')}</span>
            <span class="fila-texto"><span class="fila-titulo">Avisos de la cámara</span><span class="fila-sub">${prefs.avisosCamara ? 'Te llegan aunque la app esté cerrada' : 'Para enterarte si ve a un desconocido'}</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swAvisosCamara"${prefs.avisosCamara ? ' checked' : ''}${deshabilitado}>
          </label>
          ${haySirena() ? `<label class="fila" for="swSirenaCamara">
            <span class="fila-icono${sirenaSonando() ? ' fila-icono--peligro' : ''}">${icono('volumen')}</span>
            <span class="fila-texto"><span class="fila-titulo">Sirena de la cámara</span><span class="fila-sub">${textoSirena()}</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swSirenaCamara"${cam.ajustes.sirena ? ' checked' : ''}${deshabilitado}>
          </label>
          ${cam.ajustes.sirena ? `<label class="fila" for="swSinSonar">
            <span class="fila-icono">${icono('volumenX')}</span>
            <span class="fila-texto"><span class="fila-titulo">Probar sin sonar</span><span class="fila-sub">${cam.ajustes.sirena_prueba
              ? 'Activado: pita y te avisa igual, pero la sirena no suena. Apágalo cuando termines.'
              : 'Para probar de noche sin despertar a nadie: todo funciona igual, pero la sirena no suena.'}</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swSinSonar"${cam.ajustes.sirena_prueba ? ' checked' : ''}${deshabilitado}>
          </label>` : ''}
          <label class="fila" for="swSaludoCamara">
            <span class="fila-icono">${icono('casa')}</span>
            <span class="fila-texto"><span class="fila-titulo">Saludo al reconocer</span><span class="fila-sub">${cam.ajustes.saludo ? 'La bocina dice «Te he reconocido. Bienvenido.»' : 'Apagado: la cámara reconoce en silencio.'}</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swSaludoCamara"${cam.ajustes.saludo ? ' checked' : ''}${deshabilitado}>
          </label>
          ${variasCamaras() && casa().ajustes.sirena ? `<label class="fila" for="swPausaJuntas">
            <span class="fila-icono">${icono('camara')}</span>
            <span class="fila-texto"><span class="fila-titulo">Pausar juntas</span><span class="fila-sub">${textoPausaJuntas()}</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swPausaJuntas"${casa().ajustes.pausa_juntas ? ' checked' : ''}${deshabilitado}>
          </label>` : ''}
          <label class="fila" for="swGuardarFamilia">
            <span class="fila-icono">${icono('pelicula')}</span>
            <span class="fila-texto"><span class="fila-titulo">Guardar los videos de la familia</span><span class="fila-sub">${textoGuardarFamilia()}</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swGuardarFamilia"${casa().ajustes.guardar_familia ? ' checked' : ''}${deshabilitado}>
          </label>
          <button type="button" class="fila" data-accion="quien-soy">
            <span class="fila-icono">${icono('escanear')}</span>
            <span class="fila-texto"><span class="fila-titulo">Face ID en este teléfono</span><span class="fila-sub">${prefs.quienSoy ? 'De ' + esc(prefs.quienSoy) + ': así sale en el historial' : 'Todavía no se ha usado'}</span></span>
            ${icono('derecha', 'ic--20 fila-flecha')}
          </button>` : ''}
        </div>
        <div class="lista">
          ${haySirena() ? `<label class="fila" for="swAvisoPitido">
            <span class="fila-texto"><span class="fila-titulo">Avisarme cuando pite</span><span class="fila-sub">${textoAvisoPitido()}</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swAvisoPitido"${prefs.avisoPitido && prefs.avisosCamara ? ' checked' : ''}${prefs.avisosCamara ? '' : ' disabled'}>
          </label>` : ''}
          <label class="fila" for="swFamiliares">
            <span class="fila-texto"><span class="fila-titulo">Avisar cuando la cámara ve a alguien de la familia</span><span class="fila-sub">Por ejemplo: «La cámara vio a Faby».</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swFamiliares"${cam.ajustes.familiares ? ' checked' : ''}${deshabilitado}>
          </label>
        </div>
        ${prefs.avisosCamara ? boton({ accion: 'aviso-prueba-camara', texto: pruebaAviso ? 'Mandando el aviso de prueba…' : 'Mandarme un aviso de prueba', tipo: 'suave', ic: 'campana', deshabilitado: !camaraEnLinea() || !!pruebaAviso }) : ''}
        <p class="ayuda-lista">${ayuda}</p>
      </section>${haySirena() ? seccionTiempos(deshabilitado) : ''}${seccionVideos()}`;
  }

  // «Avisarme cuando pite»: en ESTE celular (no en la cámara), apagado al empezar
  function textoAvisoPitido() {
    if (!prefs.avisosCamara) return 'Primero activa «Avisos de la cámara».';
    if (!prefs.avisoPitido) return 'Apagado: te avisa solo si suena la sirena. Así no te llega un aviso cada vez que alguien de la casa sale.';
    return `Te avisa apenas ${variasCamaras() ? 'una cámara' : 'la cámara'} ve a alguien, antes de la sirena. Si era de la familia, el aviso cambia a «Era …». Solo en este celular.`;
  }

  // Calidad de los videos de la alarma en ESTE celular (solo si la PC lo ofrece): ver hayVideoHd
  function seccionVideos() {
    if (prefs.modo !== 'real' || !hayVideoHd()) return '';
    const sinAvisos = !prefs.avisosCamara;
    return `<section class="grupo">
        <h2 class="rotulo-seccion">Videos de la alarma</h2>
        <div class="lista">
          <div class="fila fila--columna">
            <span class="fila-texto"><span class="fila-titulo">Calidad en este celular</span><span class="fila-sub">Con 1080p te llega también el mismo video, más nítido. Gasta unas 10 veces más datos: un video de 30 segundos son unos 7 MB.</span></span>
            ${segmentos('calidadVideos', [{ valor: '640', texto: 'Normal' }, { valor: '1080', texto: '1080p' }], prefs.videosHd && !sinAvisos ? '1080' : '640', sinAvisos ? ' disabled' : '', 'Calidad de los videos')}
          </div>
        </div>
        <p class="ayuda-lista">${sinAvisos ? 'Para elegir 1080p, prende los avisos de la cámara.' : 'El normal siempre llega primero, con lo que pasó antes del pitido. Con 1080p, «Grabar» en el video en vivo también graba en 1080p.'}</p>
      </section>`;
  }

  // Pocas opciones en una fila, como el selector de iOS: la elegida lleva una pastilla que se desliza hasta ella
  // opciones: [{valor, texto}]
  function segmentos(nombre, opciones, actual, deshabilitado, etiqueta) {
    return `<div class="segmentos" role="radiogroup" aria-label="${etiqueta}" style="--n: ${opciones.length}">${opciones.map((o) => `
              <label class="segmento"><input type="radio" name="${nombre}" value="${o.valor}"${o.valor === actual ? ' checked' : ''}${deshabilitado}><span>${esc(o.texto)}</span></label>`).join('')}
            </div>`;
  }
  const opcionesTiempo = (valores) => valores.map((v) => ({ valor: v, texto: textoTiempo(v) }));

  // Los tiempos de la sirena (pedido del usuario, 2026-12-03): cuánto espera a reconocer y cuánto dura la pausa
  function seccionTiempos(deshabilitado) {
    return `<section class="grupo">
        <h2 class="rotulo-seccion">Tiempos de la sirena</h2>
        <div class="lista">
          <div class="fila fila--columna">
            <span class="fila-texto"><span class="fila-titulo">Para reconocerte</span><span class="fila-sub">Después del pitido, cuánto espera tu cara o tu Face ID antes de sonar.</span></span>
            ${segmentos('gracia', opcionesTiempo(GRACIAS), cam.ajustes.gracia_s, deshabilitado, 'Tiempo para reconocerte')}
          </div>
          <div class="fila fila--columna">
            <span class="fila-texto"><span class="fila-titulo">Cuánto suena la sirena</span><span class="fila-sub">Si nadie la apaga. Con «Sin límite», suena hasta que reconozca tu cara o toques «Apagar sirena».</span></span>
            ${segmentos('duracion', DURACIONES.map((v) => ({ valor: v, texto: textoDuracion(v) })), cam.ajustes.sirena_s, deshabilitado, 'Cuánto suena la sirena')}
          </div>
          <div class="fila fila--columna">
            <span class="fila-texto"><span class="fila-titulo">Pausa al reconocerte</span><span class="fila-sub">Después de reconocerte, no pita ni avisa hasta que pase este tiempo sin ver a nadie.</span></span>
            ${segmentos('pausa', opcionesTiempo(PAUSAS), cam.ajustes.pausa_s, deshabilitado, 'Pausa al reconocerte')}
          </div>
        </div>
        <p class="ayuda-lista">Para reconocerte y pausa: más tiempo es más cómodo para la familia; menos tiempo es más seguro.</p>
      </section>`;
  }

  function hojaContactos() {
    const c = prefs.contactos;
    abrirHoja('Teléfonos de emergencia', `<form class="formulario" id="formContactos" novalidate>
      <p class="hoja-texto">Aparecen como botones para llamar cuando la cámara ve a un desconocido.${prefs.modo === 'real' ? ' Toda tu familia los va a ver.' : ''}</p>
      <div class="campo">
        <label for="inCasetaNombre">Nombre</label>
        <input id="inCasetaNombre" name="casetaNombre" maxlength="40" autocomplete="off" value="${esc(c.casetaNombre || 'Caseta de seguridad')}">
      </div>
      <div class="campo">
        <label for="inCaseta">Teléfono de la caseta</label>
        <input id="inCaseta" name="caseta" type="tel" inputmode="tel" autocomplete="off" placeholder="2222-3333"
               value="${esc(c.caseta || '')}" aria-describedby="errCaseta">
        <p class="campo-error" id="errCaseta" hidden></p>
      </div>
      <div class="campo">
        <label for="inEmergencias">Número de emergencias</label>
        <input id="inEmergencias" name="emergencias" type="tel" inputmode="tel" autocomplete="off"
               value="${esc(c.emergencias || '911')}" aria-describedby="ayEmergencias errEmergencias">
        <p class="campo-ayuda" id="ayEmergencias">En Honduras es el 911.</p>
        <p class="campo-error" id="errEmergencias" hidden></p>
      </div>
      <div class="formulario-botones">
        <button type="submit" class="boton boton--fuerte"><span>Guardar teléfonos</span><span class="boton-circulo">${icono('adelante', 'ic--20')}</span></button>
      </div>
    </form>`);
  }

  function hojaFamiliar() {
    abrirHoja('Agregar a un familiar', `<form class="formulario" id="formFamiliar" novalidate>
      <p class="hoja-texto">Con la cámara de seguridad. Tarda como un minuto: la persona se para frente a la cámara, a 1 o 2 metros, y mueve la cabeza despacio.</p>
      <div class="campo">
        <label for="inFamiliar">Nombre</label>
        <input id="inFamiliar" name="nombre" maxlength="30" autocomplete="off" autocapitalize="words" aria-describedby="ayFamiliar errFamiliar">
        <p class="campo-ayuda" id="ayFamiliar">Así va a aparecer en los avisos: «Era Faby».</p>
        <p class="campo-error" id="errFamiliar" hidden></p>
      </div>
      <div class="formulario-botones">
        <button type="submit" class="boton boton--fuerte"><span>Seguir</span><span class="boton-circulo">${icono('camara', 'ic--20')}</span></button>
      </div>
    </form>`);
  }

  function hojaBorrarFamiliar(id, nombre) {
    abrirHoja(`¿Borrar a ${esc(nombre)}?`, `<div class="formulario">
      <p class="hoja-texto">La cámara ya no lo va a reconocer y va a avisar si lo ve, como con cualquier desconocido. Se puede volver a agregar cuando quieras.</p>
      <div class="formulario-botones">
        <button type="button" class="boton boton--peligro" data-accion="confirmar-borrar" data-id="${esc(id)}" data-nombre="${esc(nombre)}"><span>Borrar a ${esc(nombre)}</span><span class="boton-circulo">${icono('basura', 'ic--20')}</span></button>
        <button type="button" class="boton boton--suave" data-accion="cerrar-hoja">No, dejarlo</button>
      </div>
    </div>`);
  }

  /* ---------- Ayuda: «¿Qué puede hacer BloK?» ----------
     Pedido del usuario (2026-12-08): un botón de ayuda arriba a la derecha, con una página interactiva y muy fácil de
     usar para personas de la tercera edad. Cada tema va paso a paso: una idea por pantalla, letra grande, un dibujo
     que se traza en el recuadro de la marca, «Escuchar» (lo lee en voz alta) y, al final, «Probar» lleva al lugar de
     la app donde se hace. Los textos con función usan lo de esta casa (el tiempo elegido, cuántas cámaras). */
  const AYUDA = [
    { id: 'vigila', ic: 'escudoCheck', titulo: 'Cuida tu casa', sub: 'Lo que BloK hace solo, todo el día', pasos: [
      { ic: 'camara', texto: 'BloK mira tu casa con la cámara <strong>de día y de noche</strong>, sin parar.' },
      { ic: 'escudoCheck', texto: 'Si todo está bien, en <strong>Inicio</strong> tu cámara dice <strong>«Vigilando»</strong>.' },
      { ic: 'check', texto: 'No tienes que hacer nada: <strong>BloK trabaja solo</strong>.' },
      { ic: 'campana', texto: 'Si algún día BloK <strong>deja de vigilar</strong>, te llega un <strong>aviso al celular</strong>. Nosotros lo arreglamos y te avisamos cuando vuelva.' },
    ], probar: { texto: 'Ver Inicio', href: '#inicio', ic: 'casa' } },
    { id: 'llega', ic: 'persona', titulo: 'Si llega alguien', sub: 'El pitido, la sirena y el aviso', pasos: [
      { ic: 'volumen', texto: 'Cuando la cámara ve a una persona, se oye <strong>un pitido corto</strong>.' },
      { ic: 'campana', texto: () => (prefs.avisoPitido && prefs.avisosCamara
        ? 'En este celular tienes <strong>«Avisarme cuando pite»</strong>: te llega un <strong>aviso</strong> apenas pita. Si era alguien de tu familia, el aviso cambia a <strong>«Era …»</strong>.'
        : 'Si quieres un <strong>aviso al celular</strong> apenas pite, activa <strong>«Avisarme cuando pite»</strong> en <strong>Ajustes</strong>. Viene <strong>apagado</strong>, para que no te llegue un aviso cada vez que alguien de la casa sale. Es solo para tu celular.') },
      { ic: 'huella', texto: 'Si pasa <strong>tu perro</strong> o <strong>un carro</strong>, BloK revisa que de verdad sea una persona y <strong>no suena</strong>. Aunque alguien pase corriendo, BloK lo ve.' },
      { ic: 'escanear', texto: () => `Si eres tú o alguien de tu familia, <strong>mira a la cámara</strong>. BloK te reconoce y no pasa nada más.${!variasCamaras() ? ''
        : casa().ajustes.pausa_juntas
          ? ' Tus cámaras miran <strong>el mismo lugar</strong>: basta con que <strong>una</strong> te reconozca y <strong>todas</strong> quedan en pausa. Puedes mirar a <strong>cualquiera</strong>, aunque no haya pitado.'
          : ' <strong>Cada cámara</strong> tiene que verte la cara: si pasas por otra, mírala también. Si tus cámaras miran <strong>el mismo lugar</strong>, activa <strong>«Pausar juntas»</strong> en <strong>Ajustes</strong> y bastará con una.'}` },
      { ic: 'campana', texto: () => `Si en <strong>${graciaSirena()} segundos</strong> no reconoce a nadie, suena la <strong>sirena</strong>${variasCamaras() ? ' <strong>en todas las cámaras</strong>' : ''} y te llega un <strong>aviso al celular</strong>.` },
      { ic: 'escudoAlerta', texto: 'Aunque la persona salga corriendo, la sirena <strong>suena igual</strong>. La calla reconocer tu cara o tocar <strong>«Apagar sirena»</strong> en BloK.' },
    ], probar: { texto: 'Ver el Historial', href: '#historial', ic: 'historial' } },
    { id: 'cara', ic: 'imagen', titulo: 'La foto del intruso', sub: 'Su cara, lo más clara posible', pasos: [
      { ic: 'camara', texto: 'Si la cámara ve a alguien que <strong>no es de tu familia</strong>, mira su cara en <strong>muchas fotos</strong> y se queda con la foto donde <strong>mejor se ve</strong>: la más grande, de frente y <strong>sin estar movida</strong>.' },
      { ic: 'imagen', texto: 'En la alerta, en <strong>«¿Quién es?»</strong>, vas a ver esa foto y, abajo, <strong>«Su cara, de cerca»</strong>. <strong>Tócala</strong> para verla grande.' },
      { ic: 'usuarios', texto: 'Si entran <strong>varias personas</strong>, juntas o <strong>una después de la otra</strong>, vas a ver <strong>la cara de cada una</strong>, una al lado de la otra (hasta 3).' },
      { ic: 'persona', texto: 'Si a alguien <strong>no se le vio la cara</strong> (de espaldas o tapada), vas a ver a <strong>la persona entera, de cerca</strong>, en la foto donde mejor se vio.' },
      { ic: 'reloj', texto: 'Si después la cámara <strong>ve mejor su cara</strong>, las fotos <strong>se cambian solas</strong> por las mejores.' },
      { ic: 'descargar', texto: 'Toca <strong>«Guardar las fotos en la galería»</strong> y quedan en tu celular. Te sirven si tienes que mostrarlas, por ejemplo a la <strong>policía</strong>.' },
      { ic: 'pelicula', texto: 'Si sonó la sirena, las fotos también quedan en <strong>Videos</strong>, debajo del video de lo que pasó. Se guardan juntos.' },
      { ic: 'escanear', texto: 'BloK solo busca la cara de quien <strong>no reconoce</strong>. Si al final era alguien de tu familia, su cara de cerca no se muestra.' },
    ] },
    { id: 'sirena', ic: 'volumenX', titulo: 'Apagar la sirena', sub: 'Si suena y no hay peligro', pasos: [
      { ic: 'volumen', texto: 'Si la sirena suena y no hay peligro, <strong>abre BloK</strong>.' },
      { ic: 'volumenX', texto: () => `En <strong>Inicio</strong> y en la alerta aparece un <strong>recuadro rojo</strong> que dice <strong>«¡Sirena sonando!»</strong>. Toca su botón blanco, <strong>«Apagar sirena»</strong>${variasCamaras() ? ', y se callan <strong>todas las cámaras</strong>' : ''}.` },
      { ic: 'escanear', texto: 'Si eres tú, en la alerta también puedes tocar <strong>«Soy yo: desactivar con Face ID»</strong>, dentro del mismo recuadro.' },
      { ic: 'escanear', texto: 'También se calla sola si la cámara <strong>reconoce tu cara</strong>.' },
      { ic: 'reloj', texto: () => (casa().ajustes.sirena_s
        ? `Si nadie la apaga, se calla sola a los <strong>${casa().ajustes.sirena_s / 60} minutos</strong>. Puedes cambiarlo en <strong>Ajustes</strong>.`
        : 'Si nadie la apaga, <strong>sigue sonando</strong>. Puedes cambiarlo en <strong>Ajustes</strong>.') },
      { ic: 'volumenX', texto: 'Para <strong>probar de noche sin despertar a nadie</strong>: en <strong>Ajustes</strong>, activa <strong>«Probar sin sonar»</strong>. Pita y te avisa igual, pero la sirena no suena. <strong>Apágalo</strong> cuando termines.' },
    ] },
    { id: 'vivo', ic: 'camara', titulo: 'Ver tus cámaras', sub: 'Lo que pasa en tu casa, ahora mismo', pasos: [
      { ic: 'camara', texto: () => `En <strong>Inicio</strong>, toca el botón negro <strong>${variasCamaras() ? '«Ver las cámaras en vivo»' : '«Ver en vivo»'}</strong>.` },
      { ic: 'maximizar', texto: () => (variasCamaras()
        ? 'Vas a ver <strong>todas tus cámaras a la vez</strong>. Para ver <strong>una sola</strong>, tócala en Inicio y después <strong>«Ver en vivo»</strong>.'
        : 'Vas a ver tu cámara <strong>en vivo</strong>, como en la tele.') },
      { ic: 'play', texto: () => `Si ${variasCamaras() ? 'en una cámara ' : ''}ves el botón <strong>▶</strong>, <strong>tócalo</strong> y el video vuelve.` },
      { ic: 'imagen', texto: 'Abajo hay botones para <strong>sacar una foto</strong> o <strong>grabar un video</strong>. El video que grabas va solo a <strong>Videos</strong>, con el sonido de la cámara, marcado <strong>«Manual»</strong>.' },
      { ic: 'reloj', texto: 'Para salir, toca la flecha de arriba. El video se cierra solo a los <strong>10 minutos</strong>.' },
    ], probar: { texto: 'Ver las cámaras', accion: 'ir-envivo', ic: 'camara', puede: () => !!camaraParaVer() } },
    { id: 'hablar', ic: 'microfono', titulo: 'Hablar por la cámara', sub: 'Tu voz sale por la cámara', pasos: [
      { ic: 'camara', texto: () => (variasCamaras()
        ? 'Abre las <strong>cámaras en vivo</strong> y toca la cámara por donde quieres hablar.'
        : 'Abre la cámara <strong>en vivo</strong>.') },
      { ic: 'microfono', texto: '<strong>Mantén apretado</strong> el botón <strong>«Hablar»</strong> mientras hablas. Tu voz sale por la cámara.' },
      { ic: 'reloj', texto: 'Empieza a hablar cuando diga <strong>«Hablando por la cámara»</strong>: el micrófono del celular tarda <strong>un segundo</strong> en abrirse.' },
      { ic: 'check', texto: 'Suelta el botón al terminar. Tu micrófono <strong>solo se abre mientras lo aprietas</strong>.' },
      { ic: 'volumen', texto: 'Para oír lo que pasa en la casa, toca <strong>«Escuchar»</strong>.' },
    ], probar: { texto: 'Ver las cámaras', accion: 'ir-envivo', ic: 'camara', puede: () => !!camaraParaVer() } },
    { id: 'familia', ic: 'usuarios', titulo: 'Tu familia', sub: 'Para que BloK los reconozca', pasos: [
      { ic: 'usuarios', texto: 'BloK aprende la <strong>cara de tu familia</strong>, para que la sirena no suene cuando llegan.' },
      { ic: 'camara', texto: 'Para agregar a alguien, ve a <strong>Ajustes → Familia</strong> y toca <strong>«Agregar a un familiar»</strong>. La persona se pone <strong>frente a la cámara</strong> y la cámara toma fotos de su cara.' },
      { ic: 'info', texto: 'Hazlo <strong>en la sombra</strong>: con el <strong>sol de frente</strong> en la cara, a la cámara le cuesta verla. Y tómale fotos también <strong>de noche</strong>, para que la reconozca a oscuras.' },
      { ic: 'volumen', texto: 'Cuando reconoce a alguien de la familia, la cámara puede <strong>saludarlo</strong>: «Te he reconocido. Bienvenido.»' },
    ], probar: { texto: 'Ver la familia', href: '#familia', ic: 'usuarios' } },
    { id: 'llamar', ic: 'telefono', titulo: 'Pedir ayuda', sub: 'Llamar a la caseta o al 911', pasos: [
      { ic: 'escudoAlerta', texto: 'Si la cámara ve a un <strong>desconocido</strong>, en Inicio aparece un <strong>recuadro rojo</strong>. Toca <strong>«Ver la foto y llamar»</strong>.' },
      { ic: 'imagen', texto: 'Mira <strong>su foto</strong> en <strong>«¿Quién es?»</strong>: la cámara puede equivocarse.' },
      { ic: 'telefono', texto: () => `Más abajo, en <strong>«¿No es de la familia?»</strong>, toca <strong>«Llamar a la caseta»</strong> o <strong>«Llamar al ${esc(prefs.contactos.emergencias || '911')}»</strong> y tu teléfono llama.` },
      { ic: 'info', texto: 'BloK <strong>no llama solo</strong>: así no hay llamadas por error.' },
      { ic: 'casa', texto: 'El número de la caseta se guarda en <strong>Ajustes → Emergencias</strong>.' },
    ], probar: { texto: 'Ver los números', accion: 'contactos', ic: 'telefono' } },
    { id: 'nombres', ic: 'lapiz', titulo: 'Cambiar los nombres', sub: () => (variasCamaras() ? 'De tu casa y de tus cámaras' : 'El de tu casa'),
      si: () => !!cuentas, pasos: [
      { ic: 'casa', texto: () => `Tu casa${variasCamaras() ? ' y cada cámara tienen' : ' tiene'} un <strong>nombre</strong>. Así ${variasCamaras() ? 'salen' : 'sale'} en BloK y en los <strong>avisos</strong> que te llegan.` },
      { ic: 'camara', texto: () => (variasCamaras()
        ? 'A cada cámara ponle el nombre del lugar que mira, como <strong>«Entrada»</strong> o <strong>«Patio»</strong>. Así sabes <strong>dónde</strong> pasó algo.'
        : 'Usa un nombre corto, como <strong>«Casa»</strong> o <strong>«Tienda»</strong>.') },
      { ic: 'lapiz', texto: () => `Ve a <strong>Ajustes → Tu casa</strong> y toca <strong>«Nombre»</strong>${variasCamaras() ? ' o <strong>«Nombres de las cámaras»</strong>' : ''}. Escribe el nuevo y toca <strong>«Guardar»</strong>.` },
      { ic: 'usuarios', texto: 'El nombre nuevo es para <strong>toda tu familia</strong>. Los avisos lo usan en <strong>menos de un minuto</strong>.' },
    ], probar: { texto: 'Ir a Ajustes', href: '#ajustes', ic: 'casa' } },
    { id: 'historial', ic: 'historial', titulo: 'Ver lo que pasó', sub: 'A quién vio la cámara y a qué hora', pasos: [
      { ic: 'historial', texto: 'Toca <strong>Historial</strong>, abajo en la pantalla, para ver lo que vio la cámara.' },
      { ic: 'casa', texto: 'Ahí sale <strong>a quién de la familia vio la cámara</strong> y <strong>a qué hora</strong>.' },
      { ic: 'escudoAlerta', texto: 'Lo que sale en <strong>rojo</strong> es importante: un desconocido, o que <strong>taparon o movieron</strong> la cámara.' },
    ], probar: { texto: 'Ver el Historial', href: '#historial', ic: 'historial' } },
    { id: 'videos', ic: 'pelicula', titulo: 'El video de la alarma', sub: 'Lo que pasó, en tu celular', pasos: [
      { ic: 'camara', texto: 'Cuando suena la sirena, la cámara <strong>graba un video</strong>: desde un poco antes del pitido hasta que ya no ve a nadie.' },
      { ic: 'escanear', texto: () => (casa().ajustes.guardar_familia
        ? 'Si era <strong>alguien de tu familia</strong> (la cámara lo reconoce o usa Face ID), el video <strong>se guarda igual</strong>, con la marca <strong>«Era …»</strong>. Lo cambias en <strong>Ajustes</strong>, en «Guardar los videos de la familia».'
        : 'Si era <strong>alguien de tu familia</strong> y la cámara lo reconoce (o usa Face ID), el video <strong>se borra</strong> y no le llega a nadie. Para guardarlo igual, activa <strong>«Guardar los videos de la familia»</strong> en <strong>Ajustes</strong>.') },
      { ic: 'descargar', texto: 'El video <strong>llega solo a tu celular</strong> cuando BloK tiene internet. La PC no lo guarda: solo lo pasa, cifrado.' },
      { ic: 'pelicula', texto: 'Se guarda <strong>solo</strong> en <strong>Videos</strong>, abajo en la pantalla, como en una galería: cada video con una <strong>foto de lo que pasó</strong>. El número rojo dice cuántos <strong>no has visto</strong>.' },
      { ic: 'play', texto: 'Toca un video y empieza solo. Ahí decides: <strong>«Guardar en la galería»</strong> lo pasa a las fotos de tu celular, y <strong>«Borrar de este celular»</strong> lo quita. Los que ya guardaste dicen <strong>«Ya lo guardaste»</strong>.' },
      { ic: 'camara', texto: 'Lo que grabas tú en <strong>«Ver en vivo»</strong> también llega aquí, con la marca <strong>«Manual»</strong> y con el sonido de la cámara.' },
      { ic: 'check', texto: 'Para <strong>varios a la vez</strong>, toca <strong>«Seleccionar»</strong> arriba, toca los videos que quieras y después <strong>«Guardar»</strong> o <strong>«Borrar»</strong> abajo.' },
      { ic: 'persona', texto: 'Debajo del video está <strong>la foto del intruso</strong> y <strong>su cara de cerca</strong>. Toca <strong>«Guardar video y fotos en la galería»</strong> y se guarda todo junto.' },
      { ic: 'imagen', texto: () => (hayVideoHd()
        ? 'En <strong>Ajustes</strong>, en «Videos de la alarma», puedes elegir <strong>1080p</strong>: te llega también el mismo video <strong>más nítido</strong>, un momento después. Gasta unas 10 veces más datos. Al verlo, toca <strong>«Desde antes del pitido»</strong> para ver lo que pasó antes.'
        : 'Los videos ocupan poco: más o menos <strong>1 MB por minuto</strong>. Los que ya no quieras, bórralos y listo.') },
    ], probar: { texto: 'Ver los videos', href: '#videos', ic: 'pelicula' } },
  ];

  const temaVisible = (t) => !t.si || t.si();
  const temaAyuda = () => AYUDA.find((t) => t.id === st.ayudaTema && temaVisible(t)) || null;
  const subTema = (t) => (typeof t.sub === 'function' ? t.sub() : t.sub);
  const pasoAyuda = (t) => Math.max(0, Math.min(t.pasos.length - 1, st.ayudaPaso || 0));
  const textoPaso = (p) => (typeof p.texto === 'function' ? p.texto() : p.texto);

  // El dibujo de cada paso: el ícono en verde dentro del recuadro oscuro de la marca (como el logo). Cada trazo lleva
  // pathLength 100 para dibujarse al aparecer (animarAyuda)
  function dibujoAyuda(ic) {
    const trazos = (I[ic] || I.info).replace(/<(path|circle|rect|line|polyline|polygon|ellipse)\b/g, '<$1 pathLength="100"');
    return `<div class="ayuda-dibujo" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" focusable="false">${trazos}</svg></div>`;
  }

  function vistaAyuda() {
    const habla = 'speechSynthesis' in window;
    return `${volverInicio()}
      ${titular('¿Qué puede hacer BloK?', 'Toca un tema y te lo explicamos paso a paso.')}
      <div class="lista guia-temas">${AYUDA.filter(temaVisible).map((t) => `<a class="fila ayuda-fila" href="#ayuda=${t.id}">
          <span class="fila-icono">${icono(t.ic)}</span>
          <span class="fila-texto"><span class="fila-titulo">${esc(t.titulo)}</span><span class="fila-sub">${esc(subTema(t))}</span></span>
          ${icono('derecha', 'ic--20 fila-flecha')}
        </a>`).join('')}</div>
      <section class="grupo">
        <h2 class="rotulo-seccion">¿Te cuesta leer?</h2>
        <div class="lista guia-temas">
          <label class="fila ayuda-fila" for="swLetra">
            <span class="fila-icono">${icono('letra')}</span>
            <span class="fila-texto"><span class="fila-titulo">Letra más grande</span><span class="fila-sub">Agranda toda la app en este teléfono</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swLetra"${prefs.letraGrande ? ' checked' : ''}>
          </label>
        </div>
      </section>
      ${habla ? '<p class="pie">En cada tema puedes tocar «Escuchar» y BloK te lo lee en voz alta.</p>' : ''}`;
  }

  function vistaAyudaTema() {
    const t = temaAyuda();
    if (!t) return vistaAyuda();
    const n = t.pasos.length;
    const i = pasoAyuda(t);
    const p = t.pasos[i];
    const ultimo = i === n - 1;
    const puntos = t.pasos.map((_, k) => `<span class="ayuda-punto${k === i ? ' ayuda-punto--actual' : k < i ? ' ayuda-punto--hecho' : ''}"></span>`).join('');
    const fuerte = (texto, ic) => `<span>${esc(texto)}</span><span class="boton-circulo">${icono(ic, 'ic--20')}</span>`;
    let siguiente;
    if (!ultimo) {
      siguiente = boton({ accion: 'ayuda-siguiente', texto: 'Siguiente', tipo: 'fuerte', ic: 'adelante' });
    } else if (t.probar && t.probar.href) {
      siguiente = `<a class="boton boton--fuerte" href="${t.probar.href}">${fuerte(t.probar.texto, t.probar.ic)}</a>`;
    } else if (t.probar) {
      siguiente = boton({ accion: t.probar.accion, texto: t.probar.texto, tipo: 'fuerte', ic: t.probar.ic,
        deshabilitado: t.probar.puede ? !t.probar.puede() : false });
    } else {
      siguiente = `<a class="boton boton--fuerte" href="#ayuda">${fuerte('Listo', 'check')}</a>`;
    }
    const leyendo = vozAyuda.leyendo;
    return `<a class="volver" href="#ayuda">${icono('derecha')}<span>Ayuda</span></a>
      <section class="ayuda-paso">
        <p class="ayuda-tema">${esc(t.titulo)}</p>
        ${dibujoAyuda(p.ic)}
        <div class="ayuda-progreso" aria-hidden="true">${puntos}</div>
        <p class="ayuda-texto" aria-live="polite">${textoPaso(p)}</p>
        <p class="ayuda-cuenta">Paso ${i + 1} de ${n}</p>
      </section>
      <div class="ayuda-botones">
        ${'speechSynthesis' in window ? `<button type="button" class="boton boton--suave${leyendo ? ' ayuda-leyendo' : ''}" data-accion="ayuda-escuchar">${icono(leyendo ? 'detener' : 'volumen', 'ic--20')}<span>${leyendo ? 'Detener' : 'Escuchar'}</span></button>` : ''}
        <div class="ayuda-pasos">
          ${i > 0 ? `<button type="button" class="boton boton--suave ayuda-atras" data-accion="ayuda-atras">${icono('derecha', 'ic--20')}<span>Atrás</span></button>` : ''}
          ${siguiente}
        </div>
        ${ultimo ? '<a class="enlace" href="#ayuda">Ver otros temas</a>' : ''}
      </div>`;
  }

  // Al cambiar de paso: el paso entra del lado hacia donde se va y su dibujo se traza en verde, trazo por trazo.
  // dir 0 (al entrar al tema): solo el dibujo (la pantalla ya se desliza con animarPaso)
  function animarAyuda(dir) {
    const paso = document.querySelector('.ayuda-paso');
    if (!paso || !paso.animate || menosMovimiento.matches) return;
    if (dir) {
      paso.animate([{ opacity: 0, transform: `translateX(${dir * 28}px)` }, { opacity: 1, transform: 'translateX(0)' }],
        { duration: 340, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
    }
    paso.querySelectorAll('.ayuda-dibujo [pathLength]').forEach((el, k) => el.animate(
      [{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }],
      { duration: 650, delay: 140 + k * 110, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'backwards' }));
  }

  // «Escuchar»: la voz del teléfono lee el paso en español (sin las marcas del texto). Se calla al cambiar de paso,
  // de pantalla o al salir de BloK
  const vozAyuda = { leyendo: false, u: null };

  function callarAyuda() {
    if (!vozAyuda.leyendo) return;
    vozAyuda.leyendo = false;
    try { speechSynthesis.cancel(); } catch (e) { /* sin voz */ }
  }

  function leerAyuda(html) {
    if (!('speechSynthesis' in window)) return;
    const texto = html.replace(/<[^>]+>/g, '').replace(/\s*→\s*/g, ', ').replace(/[«»]/g, '');
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(texto);
    const voces = speechSynthesis.getVoices();
    const voz = voces.find((v) => /^es[-_](MX|US|419|HN)/i.test(v.lang)) || voces.find((v) => /^es([-_]|$)/i.test(v.lang));
    if (voz) u.voice = voz;
    u.lang = voz ? voz.lang : 'es-MX';
    u.rate = 0.9;
    u.onend = u.onerror = () => {
      if (vozAyuda.u !== u || !vozAyuda.leyendo) return;
      vozAyuda.leyendo = false;
      render();
    };
    vozAyuda.u = u;
    vozAyuda.leyendo = true;
    speechSynthesis.speak(u);
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden && vozAyuda.leyendo) { callarAyuda(); render(); } });

  function vistaHistorial() {
    const h = todosLosEventos();
    const cabeza = titular('Historial', variasCamaras() ? 'Lo que han visto tus cámaras' : 'Lo que ha visto tu cámara');
    if (!h.length) {
      return cabeza + vacio('historial', 'Todavía no hay eventos',
        'Cuando la cámara vea a alguien desconocido o a alguien de la familia, va a aparecer aquí.');
    }

    const grupos = [];
    let actual = null;
    h.forEach((ev) => {
      const dia = ev.t ? etiquetaDia(ev.t * 1000) : 'Sin fecha';
      if (!actual || actual.dia !== dia) {
        actual = { dia, eventos: [] };
        grupos.push(actual);
      }
      actual.eventos.push(ev);
    });

    return cabeza + grupos.map((g) => `<section class="grupo">
        <h2 class="rotulo-seccion">${esc(g.dia)}</h2>
        <div class="lista">${g.eventos.map((ev) => filaEvento(ev, false)).join('')}</div>
      </section>`).join('') + `<p class="pie">${variasCamaras() ? 'Cada cámara guarda sus últimos 30 eventos.' : 'La cámara guarda sus últimos 30 eventos.'}</p>`;
  }

  function vistaAjustes() {
    const real = prefs.modo === 'real';
    // Con cuentas (cuentas.js): quién entró, Face ID para entrar e invitar a la familia (el panel del admin es aparte)
    const info = cuentas ? cuentas.info() : null;
    const filaCuenta = (accion, ic, tituloFila, sub, peligro) => `<button type="button" class="fila${peligro ? ' fila--peligro' : ''}" data-accion="${accion}">
            <span class="fila-icono${peligro ? ' fila-icono--peligro' : ''}">${icono(ic)}</span>
            <span class="fila-texto"><span class="fila-titulo">${tituloFila}</span>${sub ? `<span class="fila-sub">${sub}</span>` : ''}</span>
            ${peligro ? '' : icono('derecha', 'ic--20 fila-flecha')}
          </button>`;
    const seccionCuenta = info ? `
      <section class="grupo">
        <h2 class="rotulo-seccion">Tu cuenta</h2>
        <div class="lista">
          <div class="fila">
            <span class="fila-icono">${icono('usuarios')}</span>
            <span class="fila-texto"><span class="fila-titulo">${esc(info.nombre || info.correo || 'Tu cuenta')}</span><span class="fila-sub">${esc([info.correo, info.casa ? (info.casa.rol === 'dueño' ? 'Dueño de ' : 'Familia en ') + info.casa.nombre : ''].filter(Boolean).join(' · '))}</span></span>
          </div>
          ${info.faceIdPosible ? `<label class="fila" for="swFaceIdCuenta">
            <span class="fila-icono">${icono('escanear')}</span>
            <span class="fila-texto"><span class="fila-titulo">Entrar con Face ID</span><span class="fila-sub">${info.faceId ? 'BloK te pide Face ID al abrirla' : 'Para entrar sin escribir tu contraseña'}</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swFaceIdCuenta"${info.faceId ? ' checked' : ''}>
          </label>` : ''}
          ${info.casa && info.casa.rol === 'dueño' ? filaCuenta('cuenta-invitar', 'enviar', 'Invitar a mi familia', 'Para que vean la cámara y reciban los avisos') : ''}
          ${info.variasCasas ? filaCuenta('cuenta-casas', 'casa', 'Cambiar de casa', '') : ''}
          ${filaCuenta('cuenta-salir', 'salir', 'Cerrar sesión', '', true)}
        </div>
      </section>` : '';

    return `
      ${titular('Ajustes', 'Tu cámara y este teléfono')}
      ${seccionCuenta}

      <section class="grupo">
        <h2 class="rotulo-seccion">Tu casa</h2>
        <div class="lista">
          <button type="button" class="fila" data-accion="nombre">
            <span class="fila-icono">${icono('casa')}</span>
            <span class="fila-texto"><span class="fila-titulo">Nombre</span><span class="fila-sub">${esc(prefs.nombre)}</span></span>
            ${icono('derecha', 'ic--20 fila-flecha')}
          </button>
          ${cuentas && variasCamaras() ? `<button type="button" class="fila" data-accion="nombres-camaras">
            <span class="fila-icono">${icono('camara')}</span>
            <span class="fila-texto"><span class="fila-titulo">Nombres de las cámaras</span><span class="fila-sub">${esc(camaras().map(nombreCamara).join(' · '))}</span></span>
            ${icono('derecha', 'ic--20 fila-flecha')}
          </button>` : ''}
          ${cuentas ? '' : `<button type="button" class="fila" data-accion="conectar">
            <span class="fila-icono">${icono(real ? 'wifi' : 'escudo')}</span>
            <span class="fila-texto"><span class="fila-titulo">Conexión</span><span class="fila-sub">${real ? 'Código ' + esc(prefs.codigo) : 'Sin conectar'}</span></span>
            ${icono('derecha', 'ic--20 fila-flecha')}
          </button>`}
        </div>
      </section>

      ${seccionCamara()}

      ${apartadoCamara()}

      ${seccionEmergencias()}

      <section class="grupo">
        <h2 class="rotulo-seccion">Pantalla</h2>
        <div class="lista">
          <label class="fila" for="swLetra">
            <span class="fila-icono">${icono('letra')}</span>
            <span class="fila-texto"><span class="fila-titulo">Letra más grande</span><span class="fila-sub">Agranda toda la app en este teléfono</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swLetra"${prefs.letraGrande ? ' checked' : ''}>
          </label>
          ${window.__vidrio ? `<label class="fila" for="swVidrio">
            <span class="fila-icono">${icono('gota')}</span>
            <span class="fila-texto"><span class="fila-titulo">Menú de vidrio líquido</span><span class="fila-sub">${window.__vidrio.lento
              ? 'Se apagó solo porque este teléfono iba lento. Puedes volver a prenderlo'
              : 'La orilla del menú dobla lo que pasa por detrás. Si la app se siente lenta, apágalo'}</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swVidrio"${window.__vidrio.liquido ? ' checked' : ''}>
          </label>` : ''}
        </div>
      </section>

      <p class="pie">BloK · versión ${VERSION}</p>`;
  }

  /* ---------- Hojas (lo que se llena sube desde abajo) ---------- */

  let focoAnterior = null;
  let cierreTimer = null;

  function abrirHoja(titulo, cuerpo) {
    clearTimeout(cierreTimer);
    focoAnterior = document.activeElement;
    const h = $('#hoja');
    const velo = $('#velo');
    h.innerHTML = `<div class="hoja-arrastre" data-arrastre>
        <div class="hoja-asa" aria-hidden="true"></div>
        <div class="hoja-cabeza">
          <h2 class="hoja-titulo" id="hojaTitulo">${titulo}</h2>
          <button type="button" class="hoja-cerrar" data-accion="cerrar-hoja" aria-label="Cerrar">${icono('x')}</button>
        </div>
      </div>${cuerpo}`;
    velo.hidden = false;
    h.hidden = false;
    h.style.transform = '';
    void h.offsetHeight; // fija la posición de abajo para que la subida se anime
    h.dataset.abierta = '';
    velo.dataset.abierto = '';
    document.body.classList.add('con-hoja');
    const primero = h.querySelector('input');
    (primero || h.querySelector('.hoja-cerrar')).focus({ preventScroll: true });
  }

  // Baja por el mismo camino por el que subió; «inmediato» la quita sin animar
  function cerrarHoja(inmediato) {
    const h = $('#hoja');
    const velo = $('#velo');
    if (h.hidden || !('abierta' in h.dataset)) return;
    delete h.dataset.abierta;
    delete velo.dataset.abierto;
    h.classList.remove('arrastrando');
    h.style.transform = '';
    velo.style.opacity = '';
    document.body.classList.remove('con-hoja');
    const terminar = () => {
      h.hidden = true;
      velo.hidden = true;
      h.innerHTML = '';
    };
    clearTimeout(cierreTimer);
    if (inmediato === true) terminar();
    else cierreTimer = setTimeout(terminar, 520);
    if (focoAnterior && focoAnterior.isConnected) focoAnterior.focus({ preventScroll: true });
  }

  /*
    Arrastrar la hoja hacia abajo para cerrarla (skill «apple-design»):
    sigue al dedo 1:1, resiste si la suben (rubber-band), mide la velocidad
    al soltar y proyecta hasta dónde llegaría con ese impulso.
  */
  let arrastre = null;

  function rubberband(exceso, dimension, constante = 0.55) {
    return (exceso * dimension * constante) / (dimension + constante * Math.abs(exceso));
  }

  // Función de proyección de Apple (Designing Fluid Interfaces): velocidad en px/s → distancia en px
  function proyectar(velocidad, desaceleracion = 0.998) {
    return (velocidad / 1000) * desaceleracion / (1 - desaceleracion);
  }

  function empezarArrastre(e) {
    const h = $('#hoja');
    if (arrastre || !e.target.closest('[data-arrastre]') || e.target.closest('button, a, input')) return;
    arrastre = { id: e.pointerId, y0: e.clientY, dy: 0, alto: h.offsetHeight, historia: [{ y: e.clientY, t: e.timeStamp }] };
    try { h.setPointerCapture(e.pointerId); } catch (err) { /* sin captura igual funciona dentro de la hoja */ }
    h.classList.add('arrastrando');
  }

  function moverArrastre(e) {
    if (!arrastre || e.pointerId !== arrastre.id) return;
    let dy = e.clientY - arrastre.y0;
    if (dy < 0) dy = -rubberband(-dy, arrastre.alto); // hacia arriba: resiste
    arrastre.dy = dy;
    arrastre.historia.push({ y: e.clientY, t: e.timeStamp });
    if (arrastre.historia.length > 6) arrastre.historia.shift();
    $('#hoja').style.transform = `translateY(${dy}px)`;
    $('#velo').style.opacity = String(Math.max(0, 1 - Math.max(0, dy) / arrastre.alto));
  }

  function soltarArrastre(e) {
    if (!arrastre || e.pointerId !== arrastre.id) return;
    const h = $('#hoja');
    const historia = arrastre.historia;
    const a = historia[0];
    const b = historia[historia.length - 1];
    const velocidad = ((b.y - a.y) / Math.max(1, b.t - a.t)) * 1000; // px/s, positiva hacia abajo
    const destino = arrastre.dy + proyectar(velocidad);
    const cerrar = arrastre.dy > 0 && (destino > arrastre.alto * 0.5 || velocidad > 800);
    arrastre = null;
    h.classList.remove('arrastrando');
    if (cerrar) {
      cerrarHoja();
    } else {
      h.style.transform = ''; // vuelve a su lugar desde donde está, con la curva del cajón
      $('#velo').style.opacity = '';
    }
  }

  function hojaNombre() {
    abrirHoja('Nombre de tu casa', `<form class="formulario" id="formNombre" novalidate>
      <div class="campo">
        <label for="inNombre">Nombre</label>
        <input id="inNombre" name="nombre" maxlength="30" autocomplete="off" value="${esc(prefs.nombre)}" aria-describedby="ayNombre errNombre">
        <p class="campo-ayuda" id="ayNombre">Por ejemplo: Casa, Tienda, Bodega.${cuentas ? ' Cambia para toda tu familia y en los avisos.' : ''}</p>
        <p class="campo-error" id="errNombre" hidden></p>
      </div>
      <div class="formulario-botones">
        <button type="submit" class="boton boton--fuerte"><span>Guardar nombre</span><span class="boton-circulo">${icono('adelante', 'ic--20')}</span></button>
      </div>
    </form>`);
  }

  // Los nombres de las cámaras (con cuentas: son de toda la familia y la PC los toma para los avisos). Cada campo lleva
  // lo que ve esa cámara ahora, para saber cuál es cuál
  function hojaNombresCamaras() {
    const lista = camaras();
    lista.forEach((c) => {
      if (!enLinea(c) || c.instantaneaPedida || !cliente || !cliente.connected) return;
      cliente.publish(temaDe(c) + 'cmd', 'instantanea', { qos: 1 });
      c.instantaneaPedida = Date.now();
      setTimeout(() => { if (c.instantaneaPedida && Date.now() - c.instantaneaPedida >= 8000) c.instantaneaPedida = 0; }, 8000);
    });
    abrirHoja('Nombres de las cámaras', `<form class="formulario" id="formCamaras" novalidate>
      <p class="hoja-texto">Ponle a cada una el nombre del lugar que mira. Cambia para toda tu familia y en los avisos.</p>
      ${lista.map((c, i) => `<div class="campo">
        <label for="inCam${i}">Cámara ${i + 1}</label>
        <div class="campo-camara">
          <span class="campo-camara-foto" data-foto="${esc(c.id)}">${c.instantaneaUrl ? `<img src="${c.instantaneaUrl}" alt="">` : icono('camara')}</span>
          <input id="inCam${i}" name="${esc(c.id)}" maxlength="30" autocomplete="off" value="${esc(nombreCamara(c))}" aria-describedby="ayCamaras errCam${i}">
        </div>
        <p class="campo-error" id="errCam${i}" hidden></p>
      </div>`).join('')}
      <p class="campo-ayuda" id="ayCamaras">Por ejemplo: Entrada, Patio, Portón.</p>
      <p class="campo-error" id="errCamaras" hidden></p>
      <div class="formulario-botones">
        <button type="submit" class="boton boton--fuerte"><span>Guardar nombres</span><span class="boton-circulo">${icono('adelante', 'ic--20')}</span></button>
      </div>
    </form>`);
  }

  // La foto que acaba de llegar de una cámara, en la hoja de los nombres (si está abierta)
  function fotoEnHoja(c) {
    const marco = document.querySelector(`#hoja [data-foto="${c.id}"]`);
    if (marco && c.instantaneaUrl) marco.innerHTML = `<img src="${c.instantaneaUrl}" alt="">`;
  }

  const limpiarNombre = (texto) => String(texto || '').replace(/\s+/g, ' ').trim();

  // Con cuentas, los nombres son de toda la familia: van a Firebase (cuentas.js) y la PC los toma para los avisos
  async function guardarNombreCasa(f, nombre) {
    const enviar = f.querySelector('[type="submit"]');
    enviar.disabled = true;
    try {
      await cuentas.nombrarCasa(nombre);
    } catch (e) {
      enviar.disabled = false;
      marcarError(f.elements.nombre, 'errNombre', e.message);
      return;
    }
    prefs.nombre = nombre;
    guardarPrefs();
    cerrarHoja();
    render();
    nota('Nombre guardado para toda tu familia.');
  }

  async function guardarNombresCamaras(f) {
    const lista = camaras();
    const nuevos = {};
    const usados = new Map();
    let malo = null;
    lista.forEach((c, i) => {
      const input = f.elements[c.id];
      if (!input) return; // llegó otra cámara con la hoja abierta: se nombra la próxima vez
      const nombre = limpiarNombre(input.value).slice(0, 30);
      const igual = usados.get(nombre.toLowerCase());
      let error = '';
      if (!nombre) error = 'Escribe un nombre para esta cámara.';
      else if (igual) error = `Ya se llama así la cámara ${igual}: ponle otro.`;
      marcarError(input, `errCam${i}`, error);
      if (error && !malo) malo = input;
      usados.set(nombre.toLowerCase(), i + 1);
      if (nombre !== nombreCamara(c)) nuevos[c.id] = nombre;
    });
    document.getElementById('errCamaras').hidden = true;
    if (malo) {
      malo.focus();
      return;
    }
    if (!Object.keys(nuevos).length) {
      cerrarHoja();
      return;
    }
    const enviar = f.querySelector('[type="submit"]');
    enviar.disabled = true;
    try {
      await cuentas.nombrarCamaras(nuevos);
    } catch (e) {
      enviar.disabled = false;
      const err = document.getElementById('errCamaras');
      err.textContent = e.message;
      err.hidden = false;
      return;
    }
    Object.entries(nuevos).forEach(([id, nombre]) => { nombresNuevos[id] = { nombre, casa: prefs.codigo, t: Date.now() }; });
    guardarNombresNuevos();
    cerrarHoja();
    render();
    nota('Nombres guardados para toda tu familia.');
  }

  function hojaConexion() {
    const real = prefs.modo === 'real';
    abrirHoja('Conectar BloK', `<form class="formulario" id="formConexion" novalidate>
      <p class="hoja-texto">Escribe el código y la contraseña de BloK. Son los mismos para toda tu familia y para la PC de la cámara.</p>
      <div class="campo">
        <label for="inCodigo">Código de BloK</label>
        <input id="inCodigo" name="codigo" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false"
               placeholder="casa-4q8z2w" value="${esc(prefs.codigo)}" aria-describedby="ayCodigo errCodigo">
        <p class="campo-ayuda" id="ayCodigo">Letras minúsculas, números y guiones. Mínimo 6.</p>
        <p class="campo-error" id="errCodigo" hidden></p>
      </div>
      <div class="campo">
        <label for="inClave">Contraseña de BloK</label>
        <input id="inClave" name="clave" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false"
               value="${esc(prefs.clave || '')}" aria-describedby="ayClave errClave">
        <p class="campo-ayuda" id="ayClave">Distingue mayúsculas y minúsculas.</p>
        <p class="campo-error" id="errClave" hidden></p>
      </div>
      <details class="avanzado">
        <summary>Servidor (avanzado)</summary>
        <div class="campo">
          <label for="inServidor">Dirección del servidor MQTT</label>
          <input id="inServidor" name="servidor" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false"
                 inputmode="url" value="${esc(prefs.servidor)}" aria-describedby="errServidor">
          <p class="campo-error" id="errServidor" hidden></p>
        </div>
      </details>
      <div class="formulario-botones">
        <button type="submit" class="boton boton--fuerte"><span>Conectar</span><span class="boton-circulo">${icono('adelante', 'ic--20')}</span></button>
        ${real ? '<button type="button" class="boton boton--suave" data-accion="usar-demo">Desconectar este teléfono</button>' : ''}
      </div>
    </form>`);
  }

  function marcarError(input, idError, mensaje) {
    const err = document.getElementById(idError);
    if (mensaje) {
      input.setAttribute('aria-invalid', 'true');
      err.textContent = mensaje;
      err.hidden = false;
    } else {
      input.removeAttribute('aria-invalid');
      err.hidden = true;
    }
  }

  /* ---------- Dibujar ---------- */

  // Al conectar, el servidor manda lo guardado de cada cámara casi junto: unos segundos sin saber de una cámara es
  // que todavía no llega (no que esté apagada), para que arriba no salga «1/2» un instante al abrir la app
  const ESPERA_CAMARAS_MS = 5000;
  // Vigila de verdad: su programa está en línea y la cámara manda video (sin corriente o sin WiFi, no)
  const conSenal = (c) => c.conexion === 'en_linea' && !(c.estado && c.estado.senal === false);

  /*
    Actualizar sin redibujar: en vez de borrar la pantalla y pintarla de nuevo,
    se compara con lo nuevo y solo se cambia lo que cambió. Así los elementos
    siguen siendo los mismos y las transiciones de CSS pueden animar el cambio
    (la tarjeta que pasa a rojo, el botón que cambia de color…), y no se pierde
    el foco ni el toque en curso.
  */
  const plantilla = document.createElement('template');

  function pintar(contenedor, html) {
    plantilla.innerHTML = html;
    parcharHijos(contenedor, plantilla.content);
  }

  function parcharHijos(viejo, nuevo) {
    const antes = Array.from(viejo.childNodes);
    const despues = Array.from(nuevo.childNodes);
    despues.forEach((n, i) => {
      const v = antes[i];
      if (!v) {
        viejo.appendChild(n);
      } else if (v.nodeType !== n.nodeType || v.nodeName !== n.nodeName) {
        viejo.replaceChild(n, v);
      } else if (n.nodeType === Node.ELEMENT_NODE) {
        parcharElemento(v, n);
      } else if (v.nodeValue !== n.nodeValue) {
        v.nodeValue = n.nodeValue;
      }
    });
    for (let i = antes.length - 1; i >= despues.length; i--) viejo.removeChild(antes[i]);
  }

  function parcharElemento(v, n) {
    Array.from(v.attributes).forEach((a) => { if (!n.hasAttribute(a.name)) v.removeAttribute(a.name); });
    Array.from(n.attributes).forEach((a) => { if (v.getAttribute(a.name) !== a.value) v.setAttribute(a.name, a.value); });
    if (v.tagName === 'INPUT' && (v.type === 'checkbox' || v.type === 'radio')) v.checked = n.hasAttribute('checked');
    parcharHijos(v, n);
  }

  const menosMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)');
  let vistaDibujada = null;

  // La «foto de ahora» en la pantalla de la cámara es solo de esta visita: al cambiar de cámara o salir y volver ya no
  // está (una foto vieja parecía el video en vivo pegado: el usuario se confundió, 2026-12-07). Zona y muestras la
  // siguen usando.
  let camaraMirada = '';
  let miradaDesde = 0;

  // La gota de vidrio de las pestañas (2026-12-17, pedido del usuario): viaja a la pestaña elegida con un rebote suave y,
  // en el camino, se estira como líquido (más estirada cuanto más lejos va). Solo se anima cuando cambia la pestaña.
  let pestanaIndicador = null;
  function moverIndicador(i) {
    if (i === pestanaIndicador) return;
    const ind = $('#indicador'), antes = pestanaIndicador;
    pestanaIndicador = i;
    const destino = `translateX(${i * 100}%)`;
    ind.style.transform = destino;
    const quieto = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (antes === null || !ind.classList.contains('listo') || quieto || !ind.animate) return;
    const lejos = Math.min(3, Math.abs(i - antes)), dur = 380 + 60 * lejos;
    ind.animate([{ transform: `translateX(${antes * 100}%)` }, { transform: destino }],
      { duration: dur, easing: 'cubic-bezier(.3, 1.3, .5, 1)' });
    ind.querySelector('.indicador-pastilla').animate([
      { transform: 'scale(1, 1)' },
      { transform: `scale(${1.14 + 0.1 * lejos}, .86)`, offset: .32 },
      { transform: 'scale(.95, 1.05)', offset: .7 },
      { transform: 'scale(1, 1)' },
    ], { duration: dur, easing: 'ease-out' });
  }

  addEventListener('vidrio-listo', () => { if (st.vista === 'ajustes') render(); });
  function render() {
    if (seleccion && st.vista !== 'videos') seleccion = null; // salió de Videos: se deja de elegir
    const mirando = st.vista === 'camara' ? camVista().id : '';
    if (mirando !== camaraMirada) { camaraMirada = mirando; miradaDesde = Date.now(); }
    document.title = alertaActiva() ? '¡Desconocido! · BloK' : 'BloK';
    $('#insigniaInicio').hidden = !alertaActiva();
    const insigniaVideos = $('#insigniaVideos'); // (una página vieja guardada sin la pestaña: no se rompe)
    if (insigniaVideos) {
      const nuevos = videosDeLaCasa().filter((m) => !m.visto).length; // videos de la alarma sin abrir
      insigniaVideos.hidden = !nuevos;
      insigniaVideos.querySelector('[data-n]').textContent = nuevos > 9 ? '9+' : String(nuevos);
    }
    // La zona se marca desde Ajustes (apartado de la cámara): esa pestaña queda encendida
    const pestana = st.vista === 'zona' ? 'ajustes' : HIJAS.includes(st.vista) ? 'inicio' : st.vista;
    document.querySelectorAll('.pestana').forEach((p) => {
      if (p.dataset.vista === pestana) p.setAttribute('aria-current', 'page');
      else p.removeAttribute('aria-current');
    });
    moverIndicador(VISTAS.indexOf(pestana));

    const html =
      st.vista === 'historial' ? vistaHistorial() :
      st.vista === 'videos' ? vistaVideos() :
      st.vista === 'ajustes' ? vistaAjustes() :
      st.vista === 'camara' ? vistaCamara() :
      st.vista === 'alerta' ? vistaAlerta() :
      st.vista === 'familia' ? vistaFamilia() :
      st.vista === 'escanear' ? vistaEscanear() :
      st.vista === 'muestras' ? vistaMuestras() :
      st.vista === 'perfil' ? vistaPerfil() :
      st.vista === 'zona' ? vistaZona() :
      st.vista === 'envivo' ? vistaEnVivo() :
      st.vista === 'ayuda' ? vistaAyuda() :
      st.vista === 'ayudaTema' ? vistaAyudaTema() :
      vistaInicio();
    const c = $('#contenido');

    if (vistaDibujada === st.vista) {
      pintar(c, html);
    } else {
      // Otra pestaña: aparece al instante (como en iOS, sin empujón de lado).
      // Entrar a una pantalla hija o volver: se desliza (animarPaso).
      // Solo la primera vez que se abre la app, el contenido entra escalonado.
      const primeraVez = vistaDibujada === null;
      const anterior = vistaDibujada;
      c.innerHTML = html;
      vistaDibujada = st.vista;
      if (primeraVez) {
        c.classList.add('entrada');
        setTimeout(() => c.classList.remove('entrada'), 700);
        // El indicador de las pestañas se coloca sin animar y desde ahí ya se desliza
        requestAnimationFrame(() => requestAnimationFrame(() => $('#indicador').classList.add('listo')));
      } else {
        animarPaso(c, anterior, st.vista);
      }
    }
    // La pantalla de vigilancia va a oscuras y sin las barras; el video en vivo solo vive ahí: al salir se cierra
    document.documentElement.classList.toggle('modo-vigilancia', st.vista === 'envivo');
    document.documentElement.classList.toggle('modo-guia', st.vista === 'ayudaTema'); // los pasos de la ayuda, sin la barra de abajo
    document.documentElement.classList.toggle('modo-seleccion', st.vista === 'videos' && !!seleccion); // Guardar / Borrar en su lugar
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { // la barra de estado del celular, también oscura
      if (!m.dataset.normal) m.dataset.normal = m.content;
      m.content = st.vista === 'envivo' ? '#050505' : m.dataset.normal;
    });
    if (st.vista === 'envivo' || vivoMuestrasActivo()) montarVivo(); // (tomando muestras: el video de esa cámara)
    else if (Object.keys(vivo.ses).length) { vivo.auto = false; pararVivo(); }
    if (st.vista === 'escanear') montarEscaner();
    else if (escaneando()) cancelarEscaneo(); // salió de la pantalla a medio escanear: no se guarda nada
    if (st.irA) bajarA(); // si todavía no está (sin conexión), se intenta en el próximo dibujo
  }

  /*
    Pasar de una pantalla a otra, como en iOS (skill «apple-design»): entrar a una pantalla más adentro la trae
    desde la derecha; volver, desde la izquierda. Las pestañas de abajo cambian al instante (como en iOS).
    Mismas curva y duración que el cajón de las hojas (--ease-drawer). Con «reducir movimiento», nada.
  */
  const PROFUNDIDAD = { inicio: 0, historial: 0, ajustes: 0, camara: 1, alerta: 1, familia: 1, escanear: 2, perfil: 2, zona: 1, envivo: 2,
    ayuda: 1, ayudaTema: 2 };

  function animarPaso(c, de, a) {
    if (menosMovimiento.matches || !c.animate) return;
    const pDe = PROFUNDIDAD[de] || 0;
    const pA = PROFUNDIDAD[a] || 0;
    if (pDe === 0 && pA === 0) return; // otra pestaña
    const desde = pA >= pDe ? 32 : -32; // más adentro (o al lado): desde la derecha; volver: desde la izquierda
    c.animate(
      [{ opacity: 0, transform: `translateX(${desde}px)` }, { opacity: 1, transform: 'translateX(0)' }],
      { duration: 340, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }
    );
  }

  // Al pasar a desconocido o sirena, el centro del radar da un golpe: el cambio de estado no pasa desapercibido
  function golpeAlarma() {
    const centro = document.querySelector('.heroe .radar-centro, .panel-urgente-latido');
    if (!centro || menosMovimiento.matches || !centro.animate) return;
    centro.animate(
      [{ transform: 'scale(0.9)' }, { transform: 'scale(1)' }],
      { duration: 300, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
    );
  }

  function aplicarLetra() {
    document.documentElement.classList.toggle('letra-grande', !!prefs.letraGrande);
  }

  /* ---------- Navegación entre pestañas ---------- */

  function vistaDelEnlace() {
    const v = location.hash.slice(1);
    if (v === 'dispositivo') { // «Ajustes de la cámara»: ahora es un apartado de Ajustes (avisos y enlaces viejos)
      st.irA = 'ajustesCamara';
      return 'ajustes';
    }
    if (v === 'alerta' || v.startsWith('alerta=')) { // #alerta=<cámara>: el aviso al celular de esa cámara
      const id = decodeURIComponent(v.slice(7));
      st.alertaCam = /^tapo([2-9]|[1-9][0-9])?$/.test(id) ? id : null;
      if (st.alertaCam && camDe(st.alertaCam)) camId = st.alertaCam;
      return 'alerta';
    }
    if (v.startsWith('perfil=')) { // el perfil de alguien de la familia: #perfil=<id>
      st.perfilId = decodeURIComponent(v.slice(7));
      return 'perfil';
    }
    if (v.startsWith('ayuda=')) { // un tema de la ayuda, paso a paso: #ayuda=<tema>
      const tema = decodeURIComponent(v.slice(6));
      if (!AYUDA.some((t) => t.id === tema && temaVisible(t))) return 'ayuda';
      if (st.ayudaTema !== tema) st.ayudaPaso = 0;
      st.ayudaTema = tema;
      return 'ayudaTema';
    }
    return VISTAS.includes(v) || HIJAS.includes(v) ? v : 'inicio';
  }

  window.addEventListener('hashchange', () => {
    const nueva = vistaDelEnlace();
    const cambio = nueva !== st.vista;
    if (cambio && st.vista === 'muestras' && tomandoMuestras()) cancelarMuestras(); // se fue a mitad: no se guarda
    const desde = st.vista;
    st.vista = nueva;
    if (cambio || nueva === 'ayudaTema') callarAyuda(); // otro tema u otra pantalla: la voz de la ayuda se calla
    if (cambio && nueva === 'ayudaTema') st.ayudaPaso = 0; // cada tema empieza por el primer paso
    if (cambio && nueva === 'envivo') {
      st.envivoDesde = HIJAS.includes(desde) || VISTAS.includes(desde) ? desde : 'inicio';
      setTimeout(() => iniciarVigilancia(true), 0);
    }
    if (cambio && nueva === 'muestras') setTimeout(abrirVivoMuestras, 0); // el video en vivo mientras se toman
    // Al entrar a «Zona de vigilancia»: se parte de la zona guardada y se pide una foto nueva para marcarla encima
    if (cambio && nueva === 'zona') {
      camVista().zonaEdicion = null;
      setTimeout(pedirFoto, 0);
    }
    const ir = st.irA;
    cerrarHoja(true);
    render(); // si hay un apartado pedido (st.irA), render baja hasta él
    if (!ir && cambio) desplazable.scrollTop = 0;
    if (nueva === 'ayudaTema') animarAyuda(0); // el dibujo del primer paso se traza al entrar
  });

  // Bajar hasta un apartado pedido por el enlace (st.irA); true si lo hizo
  function bajarA() {
    const el = st.irA && document.getElementById(st.irA);
    if (!el) return false;
    st.irA = null;
    el.scrollIntoView({ block: 'start' });
    return true;
  }

  /* ---------- Toques, formularios e interruptores ---------- */

  document.addEventListener('click', (e) => {
    const lienzo = e.target.closest('#zonaLienzo');
    if (lienzo) {
      tocarZona(e, lienzo);
      return;
    }
    // Lo que abre una cámara en particular (tarjeta de Inicio, «Ajustes de la cámara»…): esa queda como la vista
    const deCamara = e.target.closest('[data-camara]');
    if (deCamara && camDe(deCamara.dataset.camara)) camId = deCamara.dataset.camara;
    const el = e.target.closest('[data-accion]');
    if (!el || el.disabled) return;

    switch (el.dataset.accion) {
      case 'conectar':
        if (cuentas) { location.hash = '#ajustes'; break; }
        hojaConexion();
        break;
      case 'cuenta-invitar':
        cuentas.invitarFamilia();
        break;
      case 'cuenta-casas':
        cuentas.elegirCasa();
        break;
      case 'cuenta-salir':
        if (confirm('¿Cerrar sesión en este teléfono?')) cuentas.cerrarSesion();
        break;
      case 'ayuda-siguiente':
      case 'ayuda-atras': {
        const t = temaAyuda();
        if (!t) break;
        const dir = el.dataset.accion === 'ayuda-siguiente' ? 1 : -1;
        st.ayudaPaso = Math.max(0, Math.min(t.pasos.length - 1, pasoAyuda(t) + dir));
        callarAyuda();
        render();
        animarAyuda(dir);
        break;
      }
      case 'ayuda-escuchar': {
        if (vozAyuda.leyendo) {
          callarAyuda();
        } else {
          const t = temaAyuda();
          if (t) leerAyuda(textoPaso(t.pasos[pasoAyuda(t)]));
        }
        render();
        break;
      }
      case 'nombre':
        hojaNombre();
        break;
      case 'nombres-camaras':
        hojaNombresCamaras();
        break;
      case 'cerrar-hoja':
        guardandoVarios = null; // («No, volver»: lo que se había leído para guardar ya no hace falta)
        cerrarHoja();
        break;
      case 'usar-demo':
        prefs.modo = 'demo';
        guardarPrefs();
        cerrarHoja();
        conectar();
        nota('Este teléfono quedó sin conectar.');
        break;
      case 'contactos':
        hojaContactos();
        break;
      case 'faceid':
        if (!prefs.quienSoy) hojaQuienSoy(true); // la primera vez: quién es, y de ahí sigue con Face ID
        else desactivarConFaceID(); // tiene que empezar en el mismo toque: el iPhone solo pide Face ID tras un toque
        break;
      case 'soy':
        elegirQuienSoy(el.dataset.nombre, el.dataset.faceid === '1');
        break;
      case 'quien-soy':
        hojaQuienSoy(false);
        break;
      case 'activar-avisos':
        activarAvisosCamara(); // en el mismo toque: el iPhone solo pide permiso tras un toque
        break;
      case 'avisos-luego':
        prefs.avisosLuego = Date.now();
        guardarPrefs();
        render();
        break;
      case 'aviso-prueba-camara':
        probarAvisoCamara();
        break;
      case 'apagar-sirena':
        if (cliente && cliente.connected) {
          // A las que suenan (cada PC calla también a las demás de la casa)
          const suenan = camaras().filter((c) => sirenaCamara(c) === 'alarma');
          (suenan.length ? suenan : [cam]).forEach((c) => cliente.publish(temaDe(c) + 'cmd', 'sirena:apagar', { qos: 1 }));
          nota('Apagando la sirena…');
        } else {
          nota('Sin conexión con la PC de la cámara. Inténtalo otra vez.', 'error');
        }
        break;
      case 'alerta-vista': {
        const c = camAlerta();
        if (c.alerta && cliente && cliente.connected) {
          cliente.publish(temaDe(c) + 'cmd', 'vista:' + c.alerta.id, { qos: 1 });
          nota('Listo: la alerta queda como revisada para toda la familia.');
        } else {
          nota('Sin conexión con la PC de la cámara. Inténtalo otra vez.', 'error');
        }
        break;
      }
      case 'instantanea':
        pedirFoto();
        break;
      case 'vivo-ver': { // el ▶ de UNA cámara de la grilla: esa (antes abría la elegida, y la caída no volvía; 2026-12-13)
        const c = camDe(el.dataset.camara) || camVista();
        anotarVivo(c.id, 'boton');
        verEnVivo(c);
        break;
      }
      case 'vivo-reanudar': // el ▶ encima de un video que el iPhone no dejó arrancar solo
        reanudarVivos();
        break;
      case 'ir-envivo': { // Inicio (y la ayuda): todas las cámaras en grilla
        vivo.sola = '';
        const c = camaraParaVer();
        if (c) camId = c.id;
        location.hash = '#envivo';
        break;
      }
      case 'ir-envivo-camara': // la pantalla de una cámara: solo esa
        vivo.sola = camVista().id;
        camId = vivo.sola;
        location.hash = '#envivo';
        break;
      case 'vivo-cerrar':
        pararVivo();
        render();
        break;
      case 'vivo-elegir': { // la cámara de la grilla a la que van Hablar, Escuchar, Foto y Grabar
        reanudarVivos(); // un toque en la grilla también arranca los que el iPhone dejó parados
        const id = el.dataset.camara;
        if (!camDe(id) || id === vivo.sel) break;
        terminarHablar();
        vivo.sel = id;
        render();
        break;
      }
      case 'vivo-sonido': {
        vivo.sonido = !vivo.sonido;
        const c = camDe(vivo.sel);
        if (vivo.sonido && c && c.dispositivo && c.dispositivo.microfono === false) {
          nota('El micrófono de la cámara está apagado: actívalo en Ajustes de la cámara → Micrófono.', 'error');
        }
        render();
        break;
      }
      case 'vivo-completa':
        pantallaCompleta();
        break;
      case 'vivo-hablar': // se maneja al apretar y soltar (pointerdown / pointerup), no al tocar
        break;
      case 'vivo-grabar':
        grabarVivo();
        break;
      case 'vivo-foto':
        fotoDelVivo();
        break;
      case 'vivo-detener':
        detenerGrabacion();
        render();
        break;
      case 'vivo-guardar':
        guardarGrabacion(Number(el.dataset.i));
        break;
      case 'vivo-borrar':
        vivo.grabaciones.splice(Number(el.dataset.i), 1);
        nota('Grabación borrada.');
        render();
        break;
      case 'ver-video':
        abrirVideo(el.dataset.video);
        break;
      case 'guardar-video':
        if (videoAbierto) {
          const id = videoAbierto.id;
          const m = videosLocales.get(id) || {};
          const tipo = videoAbierto.blob.type || 'video/mp4';
          const archivo = nombreVideo(camaras().find((x) => x.id === m.cam), (m.t || 0) * 1000, tipo);
          const nombre = videoAbierto.hd ? archivo.replace(/\.mp4$/, '-1080p.mp4') : archivo;
          // El video y la foto del intruso (con su cara de cerca) de un solo toque, en la misma hoja de Compartir
          const archivos = [new File([videoAbierto.blob], nombre, { type: tipo })];
          if (videoAbierto.fotoBlob) archivos.push(new File([videoAbierto.fotoBlob], archivo.replace(/\.mp4$/, '-foto.jpg'), { type: 'image/jpeg' }));
          if (videoAbierto.caraBlob) archivos.push(new File([videoAbierto.caraBlob], archivo.replace(/\.mp4$/, '-cara.jpg'), { type: 'image/jpeg' }));
          guardarArchivos(archivos, archivos.length > 1 ? 'Video y fotos descargados.' : 'Video descargado.', () => marcarGaleria(id));
        }
        break;
      case 'borrar-video':
        hojaBorrarVideo();
        break;
      case 'videos-seleccionar':
        seleccion = new Set();
        render();
        break;
      case 'videos-cancelar':
        seleccion = null;
        render();
        break;
      case 'elegir-video':
        if (seleccion) {
          const id = el.dataset.video;
          if (seleccion.has(id)) seleccion.delete(id); else seleccion.add(id);
          render();
        }
        break;
      case 'elegir-todos':
        if (seleccion) {
          const ids = videosDeLaCasa().map((m) => m.id);
          seleccion = new Set(seleccion.size === ids.length ? [] : ids);
          render();
        }
        break;
      case 'videos-guardar-varios':
        prepararGuardarVarios();
        break;
      case 'confirmar-guardar-varios':
        if (guardandoVarios && guardandoVarios.archivos) { // en el mismo toque: así el celular deja compartir
          const { ids, archivos } = guardandoVarios;
          guardandoVarios = null;
          guardarArchivos(archivos, archivos.length > 1 ? 'Videos descargados.' : 'Video descargado.', () => {
            ids.forEach(marcarGaleria);
            seleccion = null;
            cerrarHoja();
            nota(ids.length === 1 ? 'Video guardado.' : `${ids.length} videos guardados.`);
            render();
          });
        }
        break;
      case 'videos-borrar-varios':
        hojaBorrarVarios();
        break;
      case 'confirmar-borrar-varios':
        if (seleccion && seleccion.size) {
          const n = seleccion.size;
          borrarVideos([...seleccion]);
          seleccion = null;
          cerrarHoja();
          nota(n === 1 ? 'Video borrado de este celular.' : `${n} videos borrados de este celular.`);
          render();
        }
        break;
      case 'confirmar-borrar-video':
        if (videoAbierto) {
          borrarVideos([videoAbierto.id]);
          soltarVideoAbierto();
          cerrarHoja();
          nota('Video borrado de este celular.');
          render();
        }
        break;
      case 'guardar-foto-alerta':
        guardarFotoAlerta(camAlerta());
        break;
      case 'ver-cara':
        hojaCara();
        break;
      case 'guardar-foto-ahora':
        guardarFoto(camVista().instantaneaBlob, nombreFoto('camara'));
        break;
      case 'ver-foto': // desde la tarjeta de arriba (también en Alerta): abre la cámara y pide la foto
        if (location.hash !== '#camara') { // la visita a la cámara empieza ya, para que esta foto sea de ella
          location.hash = '#camara';
          camaraMirada = camVista().id;
          miradaDesde = Date.now();
        }
        pedirFoto();
        break;
      case 'agregar-familiar':
        if (!camaraEnLinea()) nota('Para agregar a alguien, la PC de la casa tiene que estar encendida y vigilando.', 'error');
        else hojaFamiliar();
        break;
      case 'escanear-otra-vez':
        empezarEscaneo(el.dataset.nombre, false);
        break;
      case 'muestras-camara':
        elegirCamaraMuestras(el.dataset.id, el.dataset.nombre);
        break;
      case 'muestras-elegir':
        empezarMuestras(el.dataset.id, el.dataset.nombre, el.dataset.camara);
        break;
      case 'muestras-cancelar':
        cancelarMuestras();
        render();
        break;
      case 'muestras-guardar':
        if (muestrasCam.estado === 'revisar') {
          muestrasCam.estado = 'guardando';
          ordenMuestras('guardar');
          esperarMuestras(15000, 'La cámara no confirmó que guardó las muestras. Revisa el perfil en un momento.');
          render();
        }
        break;
      case 'muestras-descartar':
        cancelarMuestras();
        nota('Descartadas: no se guardó nada.');
        location.hash = muestrasCam.id ? `#perfil=${encodeURIComponent(muestrasCam.id)}` : '#familia';
        break;
      case 'borrar-familiar':
        hojaBorrarFamiliar(el.dataset.id, el.dataset.nombre);
        break;
      case 'reiniciar-camara':
        hojaReiniciarCamara();
        break;
      case 'wifi-buscar':
        cerrarHoja(true);
        enviarAjusteCamara('wifi_buscar', true);
        break;
      case 'probar-voz': // la voz dura ~8 s y la cámara tarda en abrir la bocina: se espera más que otros ajustes
        pedirAjuste('probar_voz', true, idSesion(), 40000);
        break;
      case 'probar-pitido':
        pedirAjuste('probar_pitido', true, idSesion(), 40000); // el saludo, como la voz: más espera
        break;
      case 'zona-guardar': {
        const z = camVista().zonaEdicion;
        if (z && z.puntos.length >= 3) guardarZona(true);
        break;
      }
      case 'zona-quitar':
        guardarZona(false);
        break;
      case 'zona-deshacer':
        if (camVista().zonaEdicion) camVista().zonaEdicion.puntos.pop();
        render();
        break;
      case 'wifi-elegir':
        hojaClaveWifi(el.dataset.ssid, el.dataset.segura === '1');
        break;
      case 'confirmar-reiniciar':
        cerrarHoja();
        enviarAjusteCamara('reiniciar', true);
        break;
      case 'confirmar-privacidad':
        cerrarHoja();
        enviarAjusteCamara('privacidad', true);
        break;
      case 'confirmar-borrar':
        if (cliente && cliente.connected) {
          cliente.publish(base() + 'camara/registro/cmd', JSON.stringify({ accion: 'borrar', id: el.dataset.id }), { qos: 1 });
          if (cam.perfiles[el.dataset.id]) dejarDeCompartir(el.dataset.id); // su foto compartida también se va
          delete fotosLocales[el.dataset.id];
          guardarFotos();
          nota(`${el.dataset.nombre} ya no está en la familia.`);
        }
        cerrarHoja();
        if (st.vista === 'perfil') location.hash = '#familia';
        break;
      case 'quitar-foto':
        delete fotosLocales[el.dataset.id];
        guardarFotos();
        if (cam.perfiles[el.dataset.id]) dejarDeCompartir(el.dataset.id); // si la familia la veía, deja de verla
        render();
        golpeFoto();
        nota('Foto quitada.');
        break;
      case 'escaner-girar':
        escaner.frente = !escaner.frente;
        abrirCamaraCelular().then(render).catch(() => fallarEscaneo('No se pudo cambiar de cámara.'));
        break;
      case 'escaner-terminar':
        if (escaner.estado === 'capturando' && cliente && cliente.connected) {
          cliente.publish(base() + 'camara/registro/cmd', JSON.stringify({ accion: 'guardar', sesion: escaner.sesion }), { qos: 1 });
          escaner.estado = 'guardando';
          render();
        }
        break;
      case 'escaner-cancelar':
        cancelarEscaneo();
        location.hash = '#familia';
        break;
    }
  });

  $('#velo').addEventListener('click', () => cerrarHoja());

  /*
    Medidas de la pantalla en iPhone.
    - El teclado tapa la parte de abajo sin achicar la pantalla. visualViewport
      dice cuánto se ve de verdad: con eso se calcula cuánto ocupa el teclado y
      la hoja se sube justo encima (ver .hoja en estilos.css).
    - Con la app instalada, el iPhone a veces se queda con medidas viejas al
      volver de otra app o después de usar el teclado, y corría la capa de las
      cosas fijas: la barra quedaba a media pantalla. Desde v117 la barra ya no
      va en esa capa (ver .desplazable en estilos.css) y no hay nada que
      corregir; solo se anota en diag/pantalla si algo sale de su lugar. Si la
      pantalla quedó encogida, se le obliga a medirse de nuevo (curarPantalla).
  */
  const instalada = navigator.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches;
  // En el iPhone, con la app instalada, el alto de la pantalla para un mismo ancho no cambia (no hay ventanas que se
  // achiquen como en el iPad): el más grande que se vio es el de verdad
  const esIPhone = /iPhone|iPod/.test(navigator.userAgent);
  const altoMaximo = new Map(); // ancho de la pantalla → alto más grande visto sin teclado
  let ultimaCura = 0;
  let curasSeguidas = 0;
  let ultimoToque = 0;
  // Curas por cada vuelta a BloK. Antes eran 3 en total y solo se recargaban al verse la pantalla entera: cambiando
  // rápido de app se gastaban en la animación del cambio y la barra se quedaba a media pantalla (el usuario,
  // 2026-12-08: «estoy cansado…»). Ahora cada vuelta trae las suyas
  const CURAS_POR_VUELTA = 4;
  // Si después de esas sigue mal (saliendo rápido con el gesto de abajo y entrando de una vez, el iPhone tarda más en
  // acomodarse: el usuario, 2026-12-08), se sigue probando más despacio en vez de rendirse
  const CURAS_LENTAS = 10;
  let ultimoScroll = 0;
  // Lo único que se desplaza (index.html): la página entera no se mueve nunca (ver .desplazable en estilos.css)
  const desplazable = document.getElementById('desplazable') || document.scrollingElement;
  const escrito = new Map(); // lo último puesto en cada variable de CSS: si no cambió, el estilo no se toca

  // Una pieza invisible pegada arriba y abajo, como la barra: dice dónde pone el iPhone de verdad las cosas fijas. A
  // veces deja corto ese alto aunque innerHeight diga bien: al bajar con el dedo, lo corto queda pegado arriba y la
  // barra se iba a media pantalla; al subir, pegado abajo, y volvía (el usuario, 2026-12-09)
  const sonda = document.createElement('div');
  sonda.setAttribute('aria-hidden', 'true');
  sonda.style.cssText = 'position:fixed;top:0;bottom:0;left:0;width:1px;visibility:hidden;pointer-events:none;z-index:-1';
  document.body.appendChild(sonda);

  // Para entender estos errores del iPhone (no se pueden ver desde aquí): cuando las medidas salen raras se guardan las
  // últimas y se mandan a la PC en diag/pantalla de la casa. Solo números de la pantalla, nada de la familia
  const diag = { muestras: [], ultima: {}, enviado: 0, cambio: false };
  function anotarDiag(motivo, datos) { // una muestra cada 2 s por motivo (si no, el scroll las llena en un momento)
    if (Date.now() - (diag.ultima[motivo] || 0) < 2000) return;
    diag.ultima[motivo] = Date.now();
    diag.muestras.push({ t: Math.round(Date.now() / 1000), motivo, ...datos });
    if (diag.muestras.length > 20) diag.muestras.shift();
    diag.cambio = true;
    mandarDiag();
  }
  function mandarDiag() {
    if (!diag.cambio || Date.now() - diag.enviado < 20000 || !cliente || !cliente.connected || !prefs.codigo) return;
    diag.cambio = false;
    diag.enviado = Date.now();
    try {
      cliente.publish(base() + 'diag/pantalla', JSON.stringify({ version: VERSION, ua: navigator.userAgent, muestras: diag.muestras }),
        { qos: 0, retain: true });
    } catch (e) { /* sin conexión: va con la próxima */ }
  }

  function escribiendo() {
    const a = document.activeElement;
    return !!a && a.matches(
      'textarea, select, [contenteditable="true"], ' +
      'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="range"])'
    );
  }

  // Esconder y volver a mostrar la página obliga al iPhone a medirla otra vez. Pero esconderla reinicia todas las
  // animaciones CSS: al abrir la app desde un aviso (la pantalla vuelve encogida) y entrar a Cámara, los anillos del
  // radar volvían a empezar en cada cura y se veía un zoom a saltos (lo vio el usuario, 2026-12-03). Por eso cada
  // animación se deja donde iba.
  function curarPantalla() {
    const y = desplazable.scrollTop;
    const hoja = document.getElementById('hoja');
    const yHoja = hoja ? hoja.scrollTop : 0;
    const iban = document.getAnimations ? document.getAnimations()
      .filter((a) => a.animationName && a.effect && a.effect.target && !a.effect.pseudoElement)
      .map((a) => ({ el: a.effect.target, nombre: a.animationName, t: a.currentTime })) : [];
    document.body.style.display = 'none';
    void document.body.offsetHeight;
    document.body.style.display = '';
    void document.body.offsetHeight;
    iban.forEach(({ el, nombre, t }) => {
      if (t === null || !el.isConnected) return;
      const nueva = el.getAnimations().find((a) => a.animationName === nombre && !a.effect.pseudoElement);
      if (nueva) nueva.currentTime = t;
    });
    desplazable.scrollTop = y;
    if (hoja) hoja.scrollTop = yHoja;
  }

  function ponerVariable(nombre, valor) {
    if (escrito.get(nombre) === valor) return;
    escrito.set(nombre, valor);
    document.documentElement.style.setProperty(nombre, valor);
  }

  function ajustarPantalla() {
    if (document.hidden) return; // mientras está en otra app, las medidas no sirven (y gastaban las curas)
    const vv = window.visualViewport;
    const raiz = document.documentElement;
    const tecleando = escribiendo();
    const sinZoom = !vv || Math.abs(vv.scale - 1) < 0.01;
    // App instalada, sin teclado y sin zoom: tiene que verse la pantalla entera
    const entera = instalada && !tecleando && sinZoom;
    let maximo = 0;

    if (entera) {
      const ancho = window.innerWidth;
      maximo = Math.max(altoMaximo.get(ancho) || 0, window.innerHeight);
      altoMaximo.set(ancho, maximo);
      // Medidas viejas: la página encogida, visualViewport diciendo que se ve bastante menos que la página (sin
      // teclado eso no pasa, y con esa medida la barra se subía a media pantalla) o las cosas fijas con un alto corto
      const fondoVisto = vv ? vv.offsetTop + vv.height : window.innerHeight;
      const encogida = window.innerHeight < maximo - 4 || fondoVisto < window.innerHeight - 40;
      const fijas = sonda.getBoundingClientRect().height;
      const fijasCortas = fijas > 0 && fijas < maximo - 4;
      // Una cura frena el dedo y el deslizamiento que sigue al soltarlo: las de las cosas fijas esperan a que se quede quieta
      const quieta = Date.now() - ultimoToque > 1500 && Date.now() - ultimoScroll > 600;
      const rapidas = curasSeguidas < CURAS_POR_VUELTA;
      if (encogida || fijasCortas) {
        anotarDiag(encogida ? 'encogida' : 'fijas_cortas', { alto: window.innerHeight, maximo, fijas: Math.round(fijas),
          vv: vv ? [Math.round(vv.offsetTop), Math.round(vv.height), Math.round(vv.pageTop)] : null, y: Math.round(desplazable.scrollTop) });
      }
      if (!encogida && !fijasCortas) {
        curasSeguidas = 0;
      } else if (curasSeguidas < CURAS_POR_VUELTA + CURAS_LENTAS &&
        Date.now() - ultimaCura > (rapidas ? 500 : 3000) &&
        (quieta || (rapidas && encogida))) {
        curasSeguidas++;
        ultimaCura = Date.now();
        curarPantalla();
      }
    }
    if (!vv) return;

    const alto = window.innerHeight;
    let teclado = Math.max(0, Math.round(alto - vv.height - vv.offsetTop));
    let visible = vv.height;
    if (entera) {
      // La página entera no se desplaza (ver .desplazable en estilos.css), pero el iPhone la corre él solo para mostrar
      // lo que se escribe; si al cerrar el teclado la deja corrida, se vuelve a su lugar
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        anotarDiag('pagina_corrida', { y: Math.round(window.scrollY), alto, maximo,
          vv: [Math.round(vv.offsetTop), Math.round(vv.height), Math.round(vv.pageTop)] });
        window.scrollTo(0, 0);
      }
      // Para confirmar desde aquí que la barra ya no se mueve: si no queda al fondo de la app, se anota. La capa fija
      // (la sonda) se anota también cuando el iPhone la corre: ahí antes se iba la barra
      const barra = document.querySelector('.pestanas');
      const rb = barra && barra.offsetParent ? barra.getBoundingClientRect() : null;
      const caja = sonda.getBoundingClientRect();
      if (rb && Math.abs(rb.bottom - alto) > 4) {
        anotarDiag('barra_fuera', { abajo: Math.round(rb.bottom), alto, maximo,
          vv: [Math.round(vv.offsetTop), Math.round(vv.height), Math.round(vv.pageTop)] });
      } else if (Math.abs(caja.top) > 40) {
        anotarDiag('fijas_corridas_barra_bien', { sonda: [Math.round(caja.top), Math.round(caja.bottom)], alto, maximo,
          vv: [Math.round(vv.offsetTop), Math.round(vv.height), Math.round(vv.pageTop)] });
      }
    }
    if (entera) {
      // Sin nada escribiendo no hay teclado, aunque visualViewport diga que algo tapa la parte de abajo
      teclado = 0;
      visible = Math.max(visible, alto, esIPhone ? maximo : 0);
    }
    ponerVariable('--teclado', `${teclado}px`);
    ponerVariable('--alto-visible', `${Math.round(visible)}px`);
    ponerVariable('--desfase-arriba', `${sinZoom ? Math.max(0, Math.round(vv.offsetTop)) : 0}px`);
    raiz.toggleAttribute('data-teclado', teclado > 0);
  }

  // Al volver a la app el iPhone tarda un poco en acomodarse (más si se cambió rápido): se mide varias veces
  let reajustes = [];
  function reajustarPronto() {
    reajustes.forEach(clearTimeout);
    reajustes = [0, 150, 400, 1000, 2000, 3500].map((ms) => setTimeout(ajustarPantalla, ms));
  }
  function volvioABlok() {
    curasSeguidas = 0;
    reajustarPronto();
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', ajustarPantalla);
    window.visualViewport.addEventListener('scroll', ajustarPantalla);
  }
  window.addEventListener('resize', reajustarPronto);
  window.addEventListener('orientationchange', reajustarPronto);
  window.addEventListener('pageshow', volvioABlok);
  window.addEventListener('focus', volvioABlok);
  document.addEventListener('focusout', reajustarPronto);
  const tocando = () => { ultimoToque = Date.now(); };
  document.addEventListener('touchstart', tocando, { passive: true });
  document.addEventListener('touchmove', tocando, { passive: true });
  // Una cura frena el dedo: las curas esperan a que el contenido se quede quieto (ver «quieta» en ajustarPantalla)
  desplazable.addEventListener('scroll', () => { ultimoScroll = Date.now(); }, { passive: true });
  // El iPhone no siempre avisa al volver: saliendo rápido con el gesto de abajo y entrando de una vez, la barra se
  // quedaba a media pantalla (el usuario, 2026-12-08). Con la app instalada se mira también cada segundo mientras se
  // ve BloK: solo lee medidas, y el estilo no se toca si no cambiaron
  if (instalada) setInterval(() => { ajustarPantalla(); mandarDiag(); }, 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      volvioABlok();
      if (st.vista === 'envivo') setTimeout(() => iniciarVigilancia(true), 300); // de vuelta en BloK: se vuelven a abrir
      if (st.vista === 'muestras') setTimeout(() => { vivo.reintentos = {}; abrirVivoMuestras(); }, 300);
    }
    // Fuera de BloK el video en vivo no se ve (y el iPhone lo congela): se cierra del todo, para volver a tocar «Ver
    // en vivo» al regresar (si quedaba en pausa, se pegaba: pedido del usuario, 2026-12-07). La grabación queda guardada.
    else {
      publicarDiagVivo();
      if (Object.keys(vivo.ses).length) { pararVivo(); render(); }
    }
  });
  ajustarPantalla();

  const hojaEl = $('#hoja');
  hojaEl.addEventListener('pointerdown', empezarArrastre);
  hojaEl.addEventListener('pointermove', moverArrastre);
  hojaEl.addEventListener('pointerup', soltarArrastre);
  hojaEl.addEventListener('pointercancel', soltarArrastre);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cerrarHoja();
  });

  document.addEventListener('submit', (e) => {
    const f = e.target;
    e.preventDefault();

    if (f.id === 'formNombre') {
      const input = f.elements.nombre;
      const nombre = limpiarNombre(input.value);
      if (!nombre) {
        marcarError(input, 'errNombre', 'Escribe un nombre para tu casa.');
        input.focus();
        return;
      }
      if (cuentas && cuentas.info().casa) { // de toda la familia
        if (nombre === prefs.nombre) cerrarHoja();
        else guardarNombreCasa(f, nombre);
        return;
      }
      prefs.nombre = nombre;
      guardarPrefs();
      cerrarHoja();
      render();
      nota('Nombre guardado.');
    }

    if (f.id === 'formCamaras') guardarNombresCamaras(f);

    if (f.id === 'formConexion') {
      const inCodigo = f.elements.codigo;
      const inServidor = f.elements.servidor;
      const inClave = f.elements.clave;
      const clave = inClave.value.trim();
      const codigo = inCodigo.value.trim().toLowerCase();
      const servidor = inServidor.value.trim() || SERVIDOR_POR_DEFECTO;
      let ok = true;

      if (!/^[a-z0-9-]{6,40}$/.test(codigo)) {
        marcarError(inCodigo, 'errCodigo', 'El código solo lleva letras minúsculas, números y guiones, y mínimo 6.');
        ok = false;
      } else {
        marcarError(inCodigo, 'errCodigo', '');
      }

      if (servidor !== SERVIDOR_PUBLICO && !clave) {
        marcarError(inClave, 'errClave', 'Escribe la contraseña de BloK.');
        ok = false;
      } else {
        marcarError(inClave, 'errClave', '');
      }

      if (!/^wss?:\/\/[^\s]+$/.test(servidor)) {
        marcarError(inServidor, 'errServidor', 'La dirección empieza con wss:// (por ejemplo wss://broker.hivemq.com:8884/mqtt).');
        f.querySelector('.avanzado').open = true;
        ok = false;
      } else if (location.protocol === 'https:' && servidor.startsWith('ws://')) {
        marcarError(inServidor, 'errServidor', 'Desde una página segura (https) la dirección tiene que empezar con wss://.');
        f.querySelector('.avanzado').open = true;
        ok = false;
      } else {
        marcarError(inServidor, 'errServidor', '');
      }

      if (!ok) {
        (f.querySelector('[aria-invalid="true"]') || inCodigo).focus();
        return;
      }

      prefs.modo = 'real';
      prefs.codigo = codigo;
      prefs.clave = clave;
      prefs.servidor = servidor;
      guardarPrefs();
      cerrarHoja();
      conectar();
      nota(`Conectando con «${codigo}»…`);
    }

    if (f.id === 'formContactos') {
      const inCaseta = f.elements.caseta;
      const inSos = f.elements.emergencias;
      const caseta = inCaseta.value.trim();
      const sos = inSos.value.trim() || '911';
      const okCaseta = !caseta || telefonoValido(caseta);
      const okSos = telefonoValido(sos);
      marcarError(inCaseta, 'errCaseta', okCaseta ? '' : 'Escribe solo el número, por ejemplo 2222-3333 o +504 2222-3333.');
      marcarError(inSos, 'errEmergencias', okSos ? '' : 'Escribe un número válido, por ejemplo 911.');
      if (!okCaseta || !okSos) {
        (okCaseta ? inSos : inCaseta).focus();
        return;
      }
      prefs.contactos = { casetaNombre: f.elements.casetaNombre.value.trim() || 'Caseta de seguridad', caseta, emergencias: sos };
      // Retenido en el servidor: el resto de la familia (y quien instale la app después) recibe los mismos números
      const compartido = prefs.modo === 'real' && !!(cliente && cliente.connected);
      if (compartido) cliente.publish(base() + 'contactos', JSON.stringify(prefs.contactos), { qos: 1, retain: true });
      prefs.contactosPendientes = prefs.modo === 'real' && !compartido;
      guardarPrefs();
      cerrarHoja();
      render();
      nota(prefs.contactosPendientes ? 'Guardados en este teléfono. Se compartirán con tu familia al volver la conexión.' : 'Teléfonos guardados.');
    }

    if (f.id === 'formWifi') {
      const ssid = f.dataset.ssid;
      const input = f.elements.clave;
      const clave = input ? input.value : '';
      if (f.dataset.segura === '1' && (clave.length < 8 || clave.length > 63)) {
        marcarError(input, 'errClaveWifi', 'La contraseña del WiFi tiene entre 8 y 63 caracteres.');
        input.focus();
        return;
      }
      cerrarHoja(true);
      enviarWifi(ssid, clave);
      return;
    }

    if (f.id === 'formQuienSoy') {
      const input = f.elements.nombre;
      const nombre = input.value.trim().replace(/\s+/g, ' ');
      if (!/[\p{L}\d]/u.test(nombre)) {
        marcarError(input, 'errQuienSoy', 'Escribe tu nombre o elige uno de arriba.');
        input.focus();
        return;
      }
      elegirQuienSoy(nombre, f.dataset.faceid === '1');
    }

    if (f.id === 'formFamiliar') {
      const input = f.elements.nombre;
      const nombre = input.value.trim().replace(/\s+/g, ' ');
      if (!/[\p{L}\d]/u.test(nombre)) {
        marcarError(input, 'errFamiliar', 'Escribe su nombre.');
        input.focus();
        return;
      }
      const ya = (cam.familia || []).find((p) => p.nombre.toLowerCase() === nombre.toLowerCase());
      cerrarHoja(true);
      elegirCamaraMuestras(ya ? ya.id : '', ya ? ya.nombre : nombre); // si ya existe, se le añaden muestras
    }
  });

  document.addEventListener('change', async (e) => {
    if (e.target.name === 'camara') { // el selector de cámara (paquete de 2 o más)
      if (camDe(e.target.value)) camId = e.target.value;
      render();
      return;
    }
    if (e.target.id === 'swFaceIdCuenta' && cuentas) {
      if (e.target.checked) {
        try {
          await cuentas.activarFaceId();
          nota('Listo: la próxima vez que abras BloK, entras con Face ID.');
        } catch (err) {
          e.target.checked = false;
          nota(err && err.name === 'NotAllowedError' ? 'Face ID cancelado.' : (err && err.message) || 'No se pudo activar Face ID.', 'error');
        }
      } else {
        cuentas.desactivarFaceId();
        nota('Face ID apagado: BloK abre sin pedirlo.');
      }
      render();
      return;
    }
    if (e.target.id === 'swVidrio') {
      if (window.__vidrio) window.__vidrio.poner(e.target.checked);
      nota(e.target.checked ? 'Listo: el menú es de vidrio líquido.' : 'Listo: el menú es de vidrio esmerilado, más liviano.');
      render();
      return;
    }
    if (e.target.id === 'swLetra') {
      prefs.letraGrande = e.target.checked;
      guardarPrefs();
      aplicarLetra();
      return;
    }

    if (e.target.id === 'inFotoCamara' || e.target.id === 'inFotoGaleria') {
      const archivo = e.target.files && e.target.files[0];
      const id = e.target.dataset.id;
      e.target.value = ''; // para poder elegir la misma foto otra vez
      if (archivo && id) ponerFoto(id, archivo);
      return;
    }

    if (e.target.id === 'swFotoFamilia') {
      const id = e.target.dataset.id;
      if (e.target.checked) {
        if (await compartirFoto(id)) nota('Listo: la familia ya ve su foto.');
        else e.target.checked = false;
      } else {
        dejarDeCompartir(id);
        nota('Su foto ya solo se ve en este teléfono.');
      }
      return;
    }

    // Ajustes de la cámara: los aplica la PC en la cámara (privacidad pide confirmación antes de tapar la imagen)
    if (e.target.id === 'swPrivacidad' && e.target.checked) {
      e.target.checked = false;
      hojaPrivacidad();
      return;
    }
    const AJUSTE_SW = { swPrivacidad: 'privacidad', swVoltear: 'voltear', swLed: 'led', swMicrofono: 'microfono',
      swManipulacion: 'manipulacion' };
    if (AJUSTE_SW[e.target.id]) {
      enviarAjusteCamara(AJUSTE_SW[e.target.id], e.target.checked);
      return;
    }
    if (e.target.name === 'vision') {
      enviarAjusteCamara('vision', e.target.value);
      return;
    }
    if (e.target.name === 'volumen') {
      enviarAjusteCamara('volumen', Number(e.target.value));
      return;
    }
    if (e.target.name === 'pitido') {
      enviarAjusteCamara('pitido', e.target.value);
      return;
    }

    if (e.target.name === 'calidadVideos') {
      prefs.videosHd = e.target.value === '1080';
      guardarPrefs();
      registrarTelefonoCamara(cliente); // la PC lo anota (si no hay conexión, al conectarse)
      nota(prefs.videosHd ? 'Listo: los videos de la alarma también te llegan en 1080p.' : 'Listo: los videos te llegan en calidad normal.');
      render();
      setTimeout(bajarVideos, 0);
      return;
    }
    if (e.target.name === 'versionVideo' && videoAbierto) {
      abrirVideo(videoAbierto.id, e.target.value);
      return;
    }

    if (e.target.name === 'duracion') {
      const s = Number(e.target.value);
      cam.ajustes.sirena_s = s;
      if (!publicarAjustesCamara()) nota('Sin conexión: no se pudo guardar. Inténtalo otra vez.', 'error');
      else nota(s ? `Listo: si nadie la apaga, la sirena se calla sola a los ${textoTiempo(s)}.`
        : 'Listo: la sirena suena hasta que reconozca tu cara o toques «Apagar sirena».');
      render();
      return;
    }

    if (e.target.name === 'gracia' || e.target.name === 'pausa') {
      const s = Number(e.target.value);
      if (e.target.name === 'gracia') cam.ajustes.gracia_s = s;
      else cam.ajustes.pausa_s = s;
      if (!publicarAjustesCamara()) nota('Sin conexión: no se pudo guardar. Inténtalo otra vez.', 'error');
      else nota(e.target.name === 'gracia'
        ? `Listo: después del pitido espera ${textoTiempo(s)} a reconocerte.`
        : `Listo: después de reconocerte, vuelve a vigilar tras ${textoTiempo(s)} sin nadie.`);
      render();
      return;
    }

    if (e.target.id === 'swPausaJuntas') {
      casa().ajustes.pausa_juntas = e.target.checked;
      if (!publicarAjustesCamara()) nota('Sin conexión: no se pudo guardar. Inténtalo otra vez.', 'error');
      else nota(e.target.checked ? 'Listo: si una cámara te reconoce, todas quedan en pausa.'
        : 'Listo: cada cámara tiene que reconocer tu cara.');
      render();
      return;
    }

    if (e.target.id === 'swGuardarFamilia') {
      casa().ajustes.guardar_familia = e.target.checked;
      if (!publicarAjustesCamara()) nota('Sin conexión: no se pudo guardar. Inténtalo otra vez.', 'error');
      else nota(e.target.checked ? 'Listo: los videos de la familia se guardan en todos los celulares de la casa.'
        : 'Listo: si la cámara reconoce a la familia, el video se borra.');
      render();
      return;
    }

    if (e.target.id === 'swSinSonar') {
      cam.ajustes.sirena_prueba = e.target.checked;
      if (!publicarAjustesCamara()) nota('Sin conexión: no se pudo guardar. Inténtalo otra vez.', 'error');
      else nota(e.target.checked ? 'Listo: la sirena no va a sonar. Pita y te avisa igual.' : 'Listo: la sirena vuelve a sonar.');
      render();
      return;
    }

    if (e.target.id === 'swAvisoPitido') {
      prefs.avisoPitido = e.target.checked;
      guardarPrefs();
      registrarTelefonoCamara(cliente); // la PC lo anota (si no hay conexión, al conectarse)
      nota(e.target.checked ? 'Listo: te llega un aviso apenas pite. Solo en este celular.'
        : 'Listo: ya no te avisa al pitar, solo si suena la sirena.');
      render();
      return;
    }

    if (e.target.id === 'swFamiliares' || e.target.id === 'swSirenaCamara' || e.target.id === 'swSaludoCamara') {
      if (e.target.id === 'swSirenaCamara') cam.ajustes.sirena = e.target.checked;
      else if (e.target.id === 'swSaludoCamara') cam.ajustes.saludo = e.target.checked;
      else cam.ajustes.familiares = e.target.checked;
      if (!publicarAjustesCamara()) nota('Sin conexión: no se pudo guardar. Inténtalo otra vez.', 'error');
      else if (e.target.id === 'swSirenaCamara') nota(e.target.checked ? 'Sirena activada.' : 'Sirena apagada: la cámara solo te avisa al celular.');
      else if (e.target.id === 'swSaludoCamara') nota(e.target.checked ? 'Listo: la cámara te va a saludar al reconocerte.' : 'Saludo apagado: la cámara reconoce en silencio.');
      else nota(e.target.checked ? 'Te va a avisar cuando la cámara vea a alguien de la familia.' : 'Ya no avisa cuando la cámara ve a alguien de la familia.');
      render();
      return;
    }

    if (e.target.id === 'swAvisosCamara') {
      if (!e.target.checked) {
        await desactivarAvisosCamara();
        prefs.avisosCamara = false;
        guardarPrefs();
        render();
        return;
      }
      if (!(await activarAvisosCamara())) e.target.checked = false;
      return;
    }

  });

  /*
    Al volver a la app: si estuvo fuera más de un momento, el teléfono ya cortó
    la conexión aunque la app no lo sepa. Se reconecta de una vez, sin borrar
    lo que se ve.
  */
  let ocultaDesde = 0;

  function reanudarSiHaceFalta(forzar) {
    if (prefs.modo !== 'real') return;
    if (forzar || !cliente || !cliente.connected) conectar({ reanudar: true });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      ocultaDesde = Date.now();
      return;
    }
    const fuera = ocultaDesde ? Date.now() - ocultaDesde : 0;
    ocultaDesde = 0;
    reanudarSiHaceFalta(fuera > 1500);
  });

  window.addEventListener('pageshow', (e) => { if (e.persisted) reanudarSiHaceFalta(true); });
  window.addEventListener('online', () => reanudarSiHaceFalta(false));

  /* ---------- Arranque ---------- */

  aplicarLetra();
  st.vista = vistaDelEnlace();
  if (cuentas) {
    // En Firebase Hosting se entra con una cuenta (cuentas.js) y la conexión de la casa sale de ahí: nadie escribe
    // códigos ni contraseñas. Mientras tanto, la app no se conecta con lo que haya quedado guardado.
    prefs.modo = 'demo';
    cuentas.iniciar({
      ui: { icono, esc, boton, titular, nota },
      alEntrar: (casa) => {
        Object.assign(prefs, { modo: 'real', servidor: casa.mqtt.servidor || SERVIDOR_POR_DEFECTO, codigo: casa.mqtt.codigo,
                               clave: casa.mqtt.clave, nombre: casa.nombre });
        guardarPrefs();
        conectar();
        render();
      },
      alSalir: () => {
        desconectar();
        Object.assign(prefs, { modo: 'demo', codigo: '', clave: '' });
        guardarPrefs();
        vaciarCamaras();
        conectar();
        render();
      },
    });
  }
  conectar();

  setInterval(() => {
    // La cuenta regresiva del aviso de la cámara (cuántos segundos quedan para mostrar la cara o usar Face ID)
    document.querySelectorAll('[data-hasta]').forEach((el) => {
      const s = faltan(Number(el.dataset.hasta));
      if (el.textContent !== s) el.textContent = s;
    });
  }, 500);

  cargarVideosLocales(); // los videos de la alarma que ya están en este celular
  const origenSeguro = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && origenSeguro) {
    // Si se instala una versión nueva con la app abierta, se recarga una vez para usarla ya (si no, hacía falta
    // cerrarla y abrirla). No la primera vez que se instala, ni a mitad de un escaneo.
    const teniaVersion = !!navigator.serviceWorker.controller;
    let recargando = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!teniaVersion || recargando || escaneando()) return;
      recargando = true;
      // Con la pantalla de entrar o de Face ID abierta, se espera a que termine: recargar en medio cortaba el Face ID
      // y lo volvía a pedir (cuentas.js además recuerda el desbloqueo, así que después no lo pide otra vez)
      const recargar = () => {
        if (cuentas && cuentas.enPantalla()) setTimeout(recargar, 1000);
        else location.reload();
      };
      recargar();
    });
    navigator.serviceWorker.register('sw.js').catch(() => { /* sin modo sin conexión */ });
    // Buscar versión nueva cada vez que se vuelve a la app (no solo al abrirla de cero): en iPhone, volver desde otra
    // app no la busca y el usuario seguía viendo una versión vieja. Si hay, se instala y la página se recarga sola.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      navigator.serviceWorker.getRegistration().then((r) => r && r.update()).catch(() => { /* sin internet */ });
    });

    // Quien tenía los avisos de la alarma: se da de baja esa suscripción (era la del service worker de la app;
    // la de la cámara es aparte, en sw-camara.js, y no se toca)
    if (habiaAlarma && 'PushManager' in window) {
      navigator.serviceWorker.ready
        .then((r) => r.pushManager.getSubscription())
        .then((sub) => sub && sub.unsubscribe())
        .catch(() => { /* ya no estaba */ });
    }
    // Los avisos de la cámara se renuevan cuando la PC manda su clave (tema camara/vapid, en recibirCamara)

    // Tocar un aviso de la cámara con la app ya abierta: el service worker pide ir a la alerta
    navigator.serviceWorker.addEventListener('message', (e) => {
      const ir = e.data && e.data.ir;
      if (typeof ir === 'string' && (VISTAS.includes(ir) || HIJAS.includes(ir) || /^alerta=tapo([2-9]|[1-9][0-9])?$/.test(ir))) {
        if (location.hash === '#' + ir) { vistaDelEnlace(); render(); } else location.hash = '#' + ir; // #alerta=<cámara>
      }
    });
    if (navigator.serviceWorker.startMessages) navigator.serviceWorker.startMessages();
  }
})();

/* Vidrio líquido del menú y del botón «Ayuda» (2026-12-17, pedido del usuario): la orilla dobla lo que pasa por detrás,
   como el vidrio de iOS 26, IGUAL en el iPhone, la Mac, Android y Chrome. Safari no deja deformar lo que hay DETRÁS de un
   elemento (backdrop-filter con filtros SVG solo existe en Chrome), pero sí lo que va DENTRO: por eso adentro de cada vidrio
   va una COPIA de lo que queda detrás (el contenido que se desplaza), alineada con la de verdad, y a esa copia se le pone el
   filtro (orilla casi nítida que dobla; el centro casi sin desenfoque: «tiene que ser algo que no se note»). La copia es
   inerte (sin ids, sin foco, sin videos cargando, sin otros vidrios adentro), se rehace cuando la app cambia
   la pantalla y se corre sola al desplazar (con «top»: una capa aparte, Safari no la mete en el filtro). */
(() => {
  const desplazable = document.getElementById('desplazable');
  if (!desplazable) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-transparency: reduce)').matches) return;   // (sin interruptor en Ajustes)
  // Ajustes → «Menú de vidrio líquido» (usuario, 2026-12-17: «mejor añade la opción en ajustes»): lo que elija la persona manda.
  // Si no eligió, se mide si ESTE teléfono lo mueve fluido (usuario: «que se analice el celular del cliente… iPhone 12,
  // Android»); si no, el menú y «Ayuda» pasan solos al vidrio esmerilado (lo mueve la tarjeta gráfica: siempre fluido) y se
  // recuerda 3 días. La medida de v138 se equivocaba (su iPhone 16 Pro Max salió «lento» yendo fluido): se olvida
  const CLAVE_ELEGIDO = 'mi-alarma:vidrio', CLAVE_LENTO = 'mi-alarma:vidrio-lento2', DIAS_LENTO = 3;
  const leer = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const guardar = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* sin guardar */ } };
  guardar('mi-alarma:vidrio-lento', null);
  const elegido = leer(CLAVE_ELEGIDO);                   // 'liquido' | 'esmerilado' | null (no eligió)
  let apagado = elegido === 'esmerilado' || (!elegido && Number(leer(CLAVE_LENTO)) > Date.now());
  let medir = !elegido;
  const estado = window.__vidrio = { liquido: !apagado, lento: !elegido && apagado, poner: null };
  const apagar = () => {
    apagado = true; estado.liquido = false;
    for (const v of vidrios) { v.el.classList.remove('liquido'); if (v.copia) v.copia.remove(); v.copia = null; v.marco.remove(); v.medida = ''; }
  };
  const prender = () => {
    apagado = false; estado.liquido = true; estado.lento = false;
    for (const v of vidrios) { if (!v.marco.isConnected) v.el.insertBefore(v.marco, v.el.firstChild); v.medida = ''; armar(v); }
  };
  estado.poner = (si) => {                               // el interruptor de Ajustes: se guarda y ya no se mide
    guardar(CLAVE_ELEGIDO, si ? 'liquido' : 'esmerilado'); guardar(CLAVE_LENTO, null); medir = false; estado.lento = false;
    if (si && apagado) prender(); else if (!si && !apagado) apagar();
  };
  // La medida: mientras se desliza, cada cuánto DIBUJA la app un cuadro (no cada cuánto llega la posición: el iPhone a veces
  // la pasa cada dos cuadros aunque vaya fluido, y eso era lo que v138 tomaba por lento). Se compara con el ritmo del teléfono
  // en reposo (en ahorro de batería todo va a 30: eso no es culpa del vidrio). Lento = dos tandas seguidas de 60 cuadros
  // a menos de 40 por segundo y a menos de 2/3 de su ritmo en reposo
  let reposo = 1000 / 60, ultimoScroll = 0, latiendo = false, previo = 0, muestras = [], tandasLentas = 0;
  const mediana = (xs) => xs.slice().sort((a, b) => a - b)[xs.length >> 1];
  const medirReposo = () => {
    const ds = []; let a = 0;
    const paso = (t) => {
      if (performance.now() - ultimoScroll > 300) { if (a) ds.push(t - a); a = t; } else a = 0;   // solo con todo quieto
      if (ds.length < 30) requestAnimationFrame(paso); else reposo = mediana(ds);
    };
    requestAnimationFrame(paso);
  };
  const latido = (t) => {
    if (apagado || !medir) { latiendo = false; previo = 0; return; }
    if (previo && t - previo < 250) muestras.push(t - previo);   // (una pausa no cuenta)
    previo = t;
    if (muestras.length >= 60) {
      const m = mediana(muestras); muestras = [];
      if (m > Math.max(24, reposo * 1.5)) {
        if (++tandasLentas >= 2) { apagar(); estado.lento = true; guardar(CLAVE_LENTO, String(Date.now() + DIAS_LENTO * 864e5)); }
      } else tandasLentas = 0;
    }
    if (performance.now() - ultimoScroll < 150) requestAnimationFrame(latido); else { latiendo = false; previo = 0; }
  };
  const alDeslizar = () => {
    ultimoScroll = performance.now();
    if (medir && !apagado && !latiendo) { latiendo = true; requestAnimationFrame(latido); }
  };
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = 'position:absolute; width:0; height:0; overflow:hidden';
  document.body.appendChild(svg);

  const sdfPildora = (hw, hh, r) => (x, y) => { const qx = Math.abs(x) - (hw - r), qy = Math.abs(y) - (hh - r);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r; };
  const lienzo = (W, H, pintar) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), img = g.createImageData(W, H);
    pintar(img.data); g.putImageData(img, 0, 0); return c.toDataURL();
  };
  // en la orilla, cada punto toma la imagen de más adentro (fuerte en el borde, nada pasado el bisel); R = x, G = y, 128 = quieto
  // ORLA: el fondo del vidrio es ORLA px más grande que la píldora por cada lado (el marco lo recorta). Con el paso que dobla la
  // orilla, Safari deja sin dibujar una franja de abajo del filtro; así cae fuera de lo que se ve
  const ORLA = 40;
  const mapa = (W, H, r, bisel, fuerza, S) => lienzo(W + 2 * ORLA, H + 2 * ORLA, (d) => {
    const sdf = sdfPildora(W / 2, H / 2, r), WW = W + 2 * ORLA, HH = H + 2 * ORLA;
    for (let j = 0; j < HH; j++) for (let i = 0; i < WW; i++) {
      const x = i + 0.5 - WW / 2, y = j + 0.5 - HH / 2, k = (j * WW + i) * 4, sd = sdf(x, y);
      let dx = 0, dy = 0;
      if (sd < 0 && -sd < bisel) {
        const nx = sdf(x + 0.5, y) - sdf(x - 0.5, y), ny = sdf(x, y + 0.5) - sdf(x, y - 0.5), nl = Math.hypot(nx, ny) || 1;
        const m = fuerza * Math.pow(1 + sd / bisel, 2.2);
        dx = -nx / nl * m; dy = -ny / nl * m;
      }
      d[k] = Math.round(255 * Math.min(1, Math.max(0, 0.5 + dx / S)));
      d[k + 1] = Math.round(255 * Math.min(1, Math.max(0, 0.5 + dy / S)));
      d[k + 2] = 128; d[k + 3] = 255;
    }
  });
  const mascara = (W, H, r, bisel) => lienzo(W + 2 * ORLA, H + 2 * ORLA, (d) => {
    const sdf = sdfPildora(W / 2, H / 2, r), WW = W + 2 * ORLA, HH = H + 2 * ORLA;
    for (let j = 0; j < HH; j++) for (let i = 0; i < WW; i++) {
      const t = Math.min(1, Math.max(0, (-sdf(i + 0.5 - WW / 2, j + 0.5 - HH / 2) - bisel * 0.55) / (bisel * 0.45))), k = (j * WW + i) * 4;
      d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = Math.round(255 * t * t * (3 - 2 * t));
    }
  });

  // cada vidrio: el elemento, su clase «liquido», y la medida de su orilla (bisel y fuerza en px)
  const vidrios = [];
  let n = 0;
  const nuevoVidrio = (el, { bisel, fuerza, blur = 0.4, centro = 1.6 }) => {
    if (!el) return;
    const marco = document.createElement('div');     // recorta el fondo (más grande, ver ORLA) a la píldora
    marco.className = 'vidrio-marco';
    marco.setAttribute('aria-hidden', 'true');
    const fondo = document.createElement('div');
    fondo.className = 'vidrio-fondo';
    marco.appendChild(fondo);
    if (!apagado) el.insertBefore(marco, el.firstChild);   // apagado: lo pone prender()
    const v = { el, marco, fondo, copia: null, piezas: [], banda: null, medida: '', bisel, fuerza, blur, centro };
    vidrios.push(v);
    armar(v);
  };
  const armar = (v) => {
    if (apagado) return;
    const W = v.el.offsetWidth, H = v.el.offsetHeight;
    if (!W || !H || v.medida === W + 'x' + H) return;
    v.medida = W + 'x' + H;
    const r = H / 2, bisel = Math.min(v.bisel, r - 2), S = 2 * v.fuerza + 4, id = 'vidrio-' + (++n);
    let f = document.getElementById(v.filtro);
    if (f) f.remove();
    v.filtro = id;
    // la zona del filtro, en proporción a la caja (Safari mide las coordenadas de página distinto que Chrome); los mapas la llenan solos
    svg.insertAdjacentHTML('beforeend', `<filter id="${id}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">` +
      `<feGaussianBlur in="SourceGraphic" stdDeviation="${v.blur}" edgeMode="duplicate" result="b"/>` +
      `<feImage href="${mapa(W, H, r, bisel, v.fuerza, S)}" preserveAspectRatio="none" result="m"/>` +
      `<feDisplacementMap in="b" in2="m" scale="${S}" xChannelSelector="R" yChannelSelector="G" result="d"/>` +
      `<feGaussianBlur in="SourceGraphic" stdDeviation="${v.centro}" edgeMode="duplicate" result="e"/>` +
      `<feImage href="${mascara(W, H, r, bisel)}" preserveAspectRatio="none" result="k"/>` +
      `<feComposite in="e" in2="k" operator="in" result="c"/>` +
      `<feMerge result="t"><feMergeNode in="d"/><feMergeNode in="c"/></feMerge>` +
      `<feColorMatrix in="t" type="saturate" values="1.9"/></filter>`);
    v.fondo.style.filter = `url(#${id})`;
    v.el.classList.add('liquido');
    pedirCopia(); pedirColocar();
  };

  // la copia de lo que queda detrás: todo lo que se desplaza (el logo incluido; «Ayuda» y el menú van aparte, encima)
  const cuadros = new WeakMap();
  const clonar = () => {
    const nueva = document.createElement('div');
    nueva.className = 'vidrio-copia';
    nueva.setAttribute('inert', '');
    for (const nodo of desplazable.children) nueva.appendChild(nodo.cloneNode(true));
    // cada elemento de verdad → el suyo en la copia (así lo que cambia de clase, estilo o texto se pasa sin rehacer todo)
    const mapa = new Map(), ori = desplazable.querySelectorAll('*'), cop = nueva.querySelectorAll('*');
    for (let i = 0; i < ori.length && i < cop.length; i++) mapa.set(ori[i], cop[i]);
    nueva.__mapa = mapa;
    nueva.querySelectorAll('.vidrio-marco').forEach((e) => e.remove());
    nueva.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
    nueva.querySelectorAll('[for], [name]').forEach((e) => { e.removeAttribute('for'); e.removeAttribute('name'); });
    // videos, lienzos y marcos: Safari los pone en una capa aparte de la tarjeta gráfica, y con una sola adentro el vidrio
    // entero sale vacío (transparente, v125 en el iPhone). En la copia van como imagen de su cuadro actual, del mismo tamaño.
    const originales = desplazable.querySelectorAll('video, canvas, iframe'), copias = nueva.querySelectorAll('video, canvas, iframe');
    originales.forEach((o, i) => {
      const c = copias[i];
      if (!c) return;
      const cs = getComputedStyle(o), img = document.createElement('img');
      img.alt = ''; img.className = c.className;
      for (const p of ['position', 'top', 'left', 'right', 'bottom', 'margin', 'display', 'opacity', 'z-index', 'object-fit', 'object-position', 'border-radius'])
        img.style.setProperty(p, cs.getPropertyValue(p));
      img.style.width = o.offsetWidth + 'px'; img.style.height = o.offsetHeight + 'px';
      if (img.style.display === 'inline') img.style.display = 'block';
      try {
        const guardado = cuadros.get(o);
        if (o.tagName === 'VIDEO' && o.videoWidth && guardado && guardado[0] === o.currentTime) img.src = guardado[1];
        else if (o.tagName === 'VIDEO' && o.videoWidth) {
          const k = document.createElement('canvas'); k.width = Math.min(480, o.videoWidth); k.height = Math.max(1, Math.round(k.width * o.videoHeight / o.videoWidth));
          k.getContext('2d').drawImage(o, 0, 0, k.width, k.height); img.src = k.toDataURL('image/jpeg', 0.7);
          cuadros.set(o, [o.currentTime, img.src]);         // si el video no avanzó, la próxima copia usa esta misma imagen
        } else if (o.tagName === 'VIDEO' && o.poster) img.src = o.poster;
        else if (o.tagName === 'CANVAS' && o.width && o.height) img.src = o.toDataURL('image/jpeg', 0.7);
      } catch (e) { /* sin cuadro (contenido de otro sitio): queda el hueco del mismo tamaño */ }
      c.replaceWith(img);
      mapa.set(o, img);
    });
    return nueva;
  };
  let espera = 0, cuadro = 0;
  let movio = 0, antes = -1;
  const colocar = () => {
    cuadro = 0;
    if (apagado) return;
    // primero se lee todo, después se escribe (si se mezclan, el navegador recalcula la página a cada paso)
    const d = desplazable.getBoundingClientRect(), y = desplazable.scrollTop, ancho = desplazable.clientWidth;
    if (y !== antes) { antes = y; movio = performance.now(); }
    const cajas = vidrios.map((v) => (v.copia ? v.marco.getBoundingClientRect() : null));
    vidrios.forEach((v, i) => {
      const f = cajas[i];
      if (!f) return;
      // el fondo del vidrio es una ventanita que se DESPLAZA por dentro hasta lo que queda detrás (la copia va quieta, en su
      // lugar normal). Si en vez de eso se corre la copia, Safari mide la copia ENTERA para el filtro y, pasados 16 384 px
      // de alto (en el iPhone, a 3×, desde ~5 400 px de contenido: «Videos» con muchos videos), no la dibuja: v126 transparente.
      // Con la copia ORLA px corrida (su margen) y el fondo ORLA px más grande, las cuentas quedan igual
      if (v.ancho !== ancho) { v.ancho = ancho; v.copia.style.width = ancho + 'px'; }
      v.fondo.scrollLeft = f.left - d.left;
      v.fondo.scrollTop = f.top - d.top + y;
      podar(v, f.top - d.top + y + ORLA, f.height);
    });
  };
  // Safari pasa por el filtro TODO lo que va visible en la copia, aunque quede recortado (lo que va posicionado: las tarjetas de
  // «Videos», los interruptores de «Ajustes»). Con mucho, no dibuja el vidrio (v127, arriba de una lista larga) o lo dibuja lento
  // (v128 con 600 px: cada cuadro tardaba ~100 ms en Ajustes, «se ve demasiado lagueado»). Por eso en la copia solo se ve lo que
  // está a menos de CERCA px de la píldora, y se vuelve a mirar cada vez que la ventanita se corre MOVER px. Cada pieza lleva el
  // alto de todo lo que tiene adentro: se esconde solo si todo eso queda lejos (así nada de adentro tiene que volver a verse)
  const CERCA = 60, MOVER = 20;
  const podar = (v, wy, alto) => {
    if (v.banda !== null && Math.abs(wy - v.banda) < MOVER) return;
    v.banda = wy;
    const a = wy - CERCA, b = wy + alto + CERCA, ps = v.piezas;
    for (const p of ps) {                                // en orden: el de afuera antes que lo de adentro
      p[5] = p[2] < a || p[1] > b;
      const quiero = p[5] && !(p[3] >= 0 && ps[p[3]][5]) ? 'hidden' : p[6];   // si el de afuera ya está escondido, basta con eso
      if (p[4] !== quiero) { p[4] = quiero; p[0].style.visibility = quiero; }
      if (p[7] && p[10] !== p[5]) quitarCapa(p, p[5]);
    }
  };
  // Safari pasa por el filtro cada pieza POSICIONADA de la copia aunque esté escondida (en «Videos», tres por tarjeta: cada
  // cuadro tardaba el triple). Lo posicionado que queda lejos deja de estarlo sin moverse nada: lo «absolute» no ocupa lugar
  // (se quita). Lo «relative» no se toca: un ::before/::after suyo (la luz del borde) se estiraría sobre toda la copia y Safari
  // dejaría el vidrio vacío. Cuando vuelve a estar cerca, se le devuelve lo suyo
  const quitarCapa = (p, quitar) => {
    p[10] = quitar;
    const e = p[0];
    e.style.display = quitar ? 'none' : p[9];
  };
  // [elemento, arriba, abajo (de todo lo que tiene adentro), índice del de afuera, visibilidad puesta, lejos, la suya]
  // (al volver a medir la misma copia, «la suya» sale de la medida anterior: si no, lo que estaba escondido por lejos se
  // tomaba como suyo y ya no volvía a verse)
  const medirPiezas = (copia, antes) => {
    const els = copia.querySelectorAll('*'), c0 = copia.getBoundingClientRect().top, indice = new Map(), ps = [], de = new Map();
    for (let i = 0; i < els.length; i++) {
      const e = els[i], r = e.getBoundingClientRect(), vacia = !r.width && !r.height;   // escondida (otra pestaña): no cuenta
      indice.set(e, i);
      const previa = antes && antes.de && antes.de.get(e), propia = previa ? previa[6] : e.style.visibility;
      // cómo se posiciona (lo suyo, no lo que se le puso por estar lejos) y su posición y display propios
      const pos = previa ? previa[7] : (vacia ? '' : getComputedStyle(e).position);
      ps.push([e, vacia ? Infinity : r.top - c0, vacia ? -Infinity : r.bottom - c0, indice.has(e.parentElement) ? indice.get(e.parentElement) : -1, e.style.visibility, false, propia,
        pos === 'absolute' || pos === 'fixed' ? pos : '', previa ? previa[8] : e.style.position, previa ? previa[9] : e.style.display, previa ? previa[10] : false]);
      de.set(e, ps[i]);
    }
    ps.de = de;
    for (let i = ps.length - 1; i >= 0; i--) {         // de adentro hacia afuera: cada uno agranda al de afuera
      const p = ps[i];
      if (p[3] < 0) continue;
      const q = ps[p[3]];
      if (p[1] < q[1]) q[1] = p[1];
      if (p[2] > q[2]) q[2] = p[2];
    }
    return ps;
  };
  let ultimaCopia = 0;
  const copiar = () => {
    clearTimeout(espera); espera = 0;
    if (apagado) return;
    ultimaCopia = performance.now();
    let primera = null;
    for (const v of vidrios) {
      if (!v.el.offsetParent) continue;                    // escondido (vigilancia en vivo, guía): no hace falta
      let nueva;
      if (!primera) nueva = primera = clonar();
      else {                                               // la segunda, copia de la primera (ya lista), con su propio mapa
        nueva = primera.cloneNode(true);
        const a = primera.querySelectorAll('*'), b = nueva.querySelectorAll('*'), par = new Map(), mapa = new Map();
        for (let i = 0; i < a.length; i++) par.set(a[i], b[i]);
        for (const [o, c] of primera.__mapa) mapa.set(o, par.get(c));
        nueva.__mapa = mapa;
      }
      nueva.style.width = desplazable.clientWidth + 'px';  // ya a su medida: así lo de adentro se mide donde va a quedar
      v.ancho = desplazable.clientWidth;
      if (v.copia) v.copia.replaceWith(nueva); else v.fondo.appendChild(nueva);
      v.copia = nueva;
      v.mapa = nueva.__mapa;
      v.piezas = medirPiezas(nueva);
      v.banda = null;
    }
    colocar();
  };
  const pedirCopia = () => { if (!espera) espera = setTimeout(copiar, 60); };
  // contenido nuevo (otra pestaña, otra lista): la copia YA, en el mismo cuadro (si esperaba, se veía la página de antes),
  // pero no más de una vez cada 120 ms (mientras llegan videos o se hacen las portadas se redibuja seguido)
  let vistaNueva = false;                                // otra pestaña: sin esperar nada
  addEventListener('hashchange', () => { vistaNueva = true; });
  const copiarYa = () => {
    const falta = vistaNueva ? 0 : 120 - (performance.now() - ultimaCopia);
    vistaNueva = false;
    if (falta > 0) { if (!espera) espera = setTimeout(copiar, falta); return; }
    copiar();
  };
  let esperaMedida = 0;
  const pedirMedida = () => {                            // algo cambió de tamaño o de lugar: se vuelve a medir (no se rehace)
    if (esperaMedida) return;
    esperaMedida = setTimeout(() => { esperaMedida = 0; for (const v of vidrios) if (v.copia) { v.piezas = medirPiezas(v.copia, v.piezas); v.banda = null; } colocar(); }, 150);
  };
  const pedirColocar = () => { if (!cuadro) cuadro = requestAnimationFrame(colocar); };
  // lo que cambia DENTRO de un vidrio (su propia copia) no cuenta: si contara, se copiaría sin fin. Lo que cambia de clase,
  // estilo o texto (la barrita de «llegando… 40 %», un botón elegido) se pasa a la copia sin rehacerla (en «Videos» se rehacía
  // la copia entera a cada rato: «sigue lagueado»); lo que cambia de contenido (otra pestaña) rehace la copia en el acto
  new MutationObserver((cambios) => {
    if (apagado) return;
    let rehacer = false, medir = false;
    for (const m of cambios) {
      const e = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      if (!e || e.closest('.vidrio-marco')) continue;
      // un texto que se cambió entero (textContent: «Llegando… 40 %» con cada trozo de un video, las cuentas regresivas)
      // también es childList, pero solo de textos: se pasa el texto nuevo y listo (rehacer la copia por cada trozo hacía
      // 60 copias enteras mientras llegaban 4 videos: el menú se trababa, usuario 2026-12-18)
      const soloTexto = m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].every((x) => x.nodeType === 3)
        && [...e.childNodes].every((x) => x.nodeType === 3);
      if (m.type === 'childList' && !soloTexto) { rehacer = true; break; }
      for (const v of vidrios) {
        if (!v.copia || !v.mapa) continue;
        const k = v.mapa.get(e);
        if (!k || !k.isConnected) { rehacer = true; break; }
        if (soloTexto) {
          if ([...k.childNodes].some((x) => x.nodeType !== 3)) { rehacer = true; break; }
          k.textContent = e.textContent;
        } else if (m.type === 'characterData') {
          const t = k.childNodes[[...e.childNodes].indexOf(m.target)];
          if (t && t.nodeType === 3) t.data = m.target.data; else { rehacer = true; break; }
        } else if (!(k.tagName === 'IMG' && e.tagName !== 'IMG')) {   // (un video o un lienzo va como imagen: se queda)
          const n = m.attributeName;
          if (e.hasAttribute(n)) k.setAttribute(n, e.getAttribute(n)); else k.removeAttribute(n);
          const pz = n === 'style' && v.piezas.de && v.piezas.de.get(k);   // lo escondido por estar lejos, sigue escondido
          if (pz) {
            pz[6] = k.style.visibility; pz[8] = k.style.position; pz[9] = k.style.display;
            if (pz[4] === 'hidden') k.style.visibility = 'hidden'; else pz[4] = pz[6];
            if (pz[10]) quitarCapa(pz, true);
          }
        }
        if (m.type === 'attributes' && e.hasAttribute('data-progreso')) continue;   // la barrita que crece no mueve nada más
        medir = true;
      }
      if (rehacer) break;
    }
    if (rehacer) copiarYa(); else if (medir) pedirMedida();
  }).observe(desplazable, { childList: true, subtree: true, characterData: true, attributes: true,
    attributeFilter: ['class', 'style', 'hidden', 'src', 'open', 'aria-expanded'] });
  desplazable.addEventListener('scroll', pedirColocar, { passive: true });
  desplazable.addEventListener('scroll', alDeslizar, { passive: true });
  addEventListener('resize', () => { vidrios.forEach(armar); pedirCopia(); pedirColocar(); });
  if ('ResizeObserver' in window) { const ro = new ResizeObserver(() => vidrios.forEach(armar)); setTimeout(() => vidrios.forEach((v) => ro.observe(v.el)), 0); }

  nuevoVidrio(document.querySelector('.pestanas-dentro'), { bisel: 22, fuerza: 13 });
  nuevoVidrio(document.querySelector('.chip--ayuda .chip-cuerpo'), { bisel: 15, fuerza: 8 });
  if (medir) setTimeout(medirReposo, 2500);
  dispatchEvent(new Event('vidrio-listo'));            // si Ajustes ya estaba abierto, que muestre el interruptor
})();
