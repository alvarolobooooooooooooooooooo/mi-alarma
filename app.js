/*
  BloK · app del teléfono (PWA)

  Habla con el ESP32 por MQTT (un servidor de mensajes gratuito):
    seguridad/<código>/estado     ← el ESP32 publica cómo está (JSON, retenido)
    seguridad/<código>/historial  ← sus últimos 15 eventos (JSON, retenido)
    seguridad/<código>/conexion   ← "en_linea" / "desconectada" (retenido)
    seguridad/<código>/cmd        → la app manda: armar · desarmar · probar
    seguridad/<código>/contactos  ↔ teléfonos de la caseta y de emergencias (retenido, lo comparte la familia)
    seguridad/<código>/camara/…   ↔ la cámara de la casa: la PC que mira la Tapo (camara.py --blok, ver blok.py)
                                    publica alertas con foto, la familia y avisos push propios; la app escanea
                                    caras con la cámara del celular y se las manda cifradas a esa PC.

  Sin código, la app funciona en «modo demostración»: simula la alarma
  completa para poder mostrarla sin tener las piezas.
*/
'use strict';

(function () {
  const VERSION = '0.1.0';
  // Servidor privado (EMQX Cloud): pide usuario (el código) y contraseña, y cada
  // alarma solo puede ver sus propios mensajes.
  const SERVIDOR_POR_DEFECTO = 'wss://d0f1e1f1.ala.us-east-1.emqxsl.com:8084/mqtt';
  const SERVIDOR_PUBLICO = 'wss://broker.hivemq.com:8884/mqtt'; // el de las primeras pruebas, sin contraseña
  // Clave pública VAPID para los avisos push. La privada está SOLO en el ESP32.
  const VAPID_PUBLICA = 'BNg-CiMbkg8YUMRybTuJ_go0YIAGGwKJCg62iQKR6rVweDR-i0zs0IAFPz1icFT5fhaHcoSZjuteW8mZ2cQ_CG0';
  const CLAVE_PREFS = 'mi-alarma:prefs';
  const DEMO = { armadoS: 10, sirenaS: 10, sensorS: 5 };
  const ESPERA_RESPUESTA_MS = 7000; // si la alarma no contesta un comando
  const ESPERA_ALARMA_MS = 6000;    // si el servidor no sabe nada de la alarma
  const VISTAS = ['inicio', 'historial', 'ajustes'];
  // Pantallas hijas del menú de inicio (no están en la barra de abajo)
  const HIJAS = ['alarma', 'camara', 'alerta', 'familia', 'escanear', 'perfil', 'dispositivo', 'zona'];
  const ESTADOS = ['desarmada', 'armando', 'vigilando', 'alarma'];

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
    persona: '<circle cx="12" cy="5" r="1"/><path d="m9 20 3-6 3 6"/><path d="m6 8 6 2 6-2"/><path d="M12 10v4"/>',
    power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>',
    volumen: BOCINA + '<path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',
    volumenX: BOCINA + '<path d="m22 9-6 6"/><path d="m16 9 6 6"/>',
    wifi: '<path d="M12 20h.01"/><path d="M2 8.82a15 15 0 0 1 20 0"/><path d="M5 12.859a10 10 0 0 1 14 0"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/>',
    wifiOff: '<path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/><path d="M5 12.859a10 10 0 0 1 5.17-2.69"/><path d="M19 12.859a10 10 0 0 0-2.007-1.523"/><path d="M2 8.82a15 15 0 0 1 4.177-2.643"/><path d="M22 8.82a15 15 0 0 0-11.288-3.764"/><path d="m2 2 20 20"/>',
    campana: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
    enviar: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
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
    { nombre: 'Casa', modo: 'demo', codigo: '', clave: '', servidor: SERVIDOR_POR_DEFECTO, avisos: false, letraGrande: false,
      // Teléfonos de emergencia: se comparten con la familia por la alarma (tema «contactos») y quedan aquí también
      contactos: { casetaNombre: 'Caseta de seguridad', caseta: '', emergencias: '911' },
      avisosCamara: false,
      conAlarma: true },  // false: la casa solo tiene la cámara y la app esconde todo lo de la alarma
    leerPrefs()
  );
  const usaAlarma = () => prefs.conAlarma !== false;
  // Quien venía usando el servidor público pasa al privado (ahí está ahora su alarma)
  if (prefs.servidor === SERVIDOR_PUBLICO) prefs.servidor = SERVIDOR_POR_DEFECTO;
  const pideClave = () => prefs.servidor !== SERVIDOR_PUBLICO;

  function guardarPrefs() {
    try { localStorage.setItem(CLAVE_PREFS, JSON.stringify(prefs)); } catch (e) { /* sin almacenamiento: la app sigue funcionando */ }
  }

  /* ---------- Estado de la app ---------- */

  // conexion: demo · conectando · esperando · en_linea · alarma_fuera · sin_servidor
  const st = { vista: 'inicio', conexion: 'demo', alarma: null, historial: [], pendiente: null };

  /*
    La cámara de la casa: el PC que mira la Tapo (camara.py --blok) publica en seguridad/<código>/camara/…
    Lo que llega aquí es lo último que se sabe; nada de esto lo manda el ESP32.
  */
  // Con comodín: el servidor (EMQX gratuito) acepta como máximo 10 suscripciones por conexión y rechaza el resto
  // sin avisar. Con un tema por mensaje eran 17 y se perdían la foto de ahora, el escaneo y los contactos.
  // camara/+ cubre un solo nivel: no trae de vuelta los cuadros del escaneo (camara/registro/foto).
  const TEMAS_CAMARA = ['camara/+', 'contactos'];
  function camaraVacia() {
    return {
      conexion: null,      // 'en_linea' · 'desconectada' · null (todavía no se sabe)
      estado: null,        // {camara, senal, noche}
      alerta: null,        // {id, t, personas, estado: activa|vista|familia, nombres, via, aviso}
      fotoUrl: null,       // foto de la última alerta (blob:)
      instantaneaUrl: null,
      instantaneaPedida: 0,
      historial: [],
      familia: null,       // [{id, nombre, color, nocturna, otras}] o null si todavía no llegó
      vapid: null,         // clave pública de los avisos push de la cámara
      clave: null,         // clave pública para cifrar el escaneo de caras
      avisos: null,        // {telefonos, ultimo, motivo}
      ajustes: { avisar: 'siempre', familiares: false, sirena: true, saludo: true, zona: null },
      zonaEdicion: null,   // {puntos: [[x, y], ...]} mientras se marca la zona en la pantalla «Zona de vigilancia»
      perfiles: {},        // {id: blob:} fotos de la familia compartidas (camara/perfil-<id>, cifradas)
      dispositivo: null,   // estado y ajustes de la cámara que publica la PC (camara/dispositivo)
      dispPendiente: null, // {id, ajuste, valor}: un ajuste que la PC todavía no confirma
    };
  }
  // La sirena de la Tapo, si la PC la maneja: lista · aviso · alarma · familia · silenciada · apagada
  const sirenaCamara = () => (cam.estado && typeof cam.estado.sirena === 'string' ? cam.estado.sirena : null);
  const sirenaSonando = () => sirenaCamara() === 'alarma';
  // Segundos que la sirena espera una cara de la familia (los publica la PC; 5 desde 2026-12-01)
  const graciaSirena = () => (cam.estado && typeof cam.estado.gracia === 'number' ? Math.round(cam.estado.gracia) : 5);
  let cam = camaraVacia();

  const EVENTOS = {
    movimiento: { titulo: 'Movimiento detectado', icono: 'persona', tono: 'peligro' },
    armada: { titulo: 'Empezó a vigilar', icono: 'escudoCheck', tono: 'ok' },
    desarmada: { titulo: 'Alarma desarmada', icono: 'escudo', tono: '' },
    encendida: { titulo: 'La alarma se encendió', icono: 'power', tono: '' },
    prueba: { titulo: 'Prueba de sirena', icono: 'volumen', tono: '' },
  };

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

  function senal(rssi) {
    if (typeof rssi !== 'number') return '—';
    const txt = rssi >= -60 ? 'Buena' : rssi >= -72 ? 'Regular' : 'Débil';
    return `${txt} (${rssi} dBm)`;
  }

  function segundosRestantes(a) {
    if (!a || !a.armandoHasta) return 0;
    return Math.max(0, Math.ceil((a.armandoHasta - Date.now()) / 1000));
  }

  /* ---------- Sonido (solo en la demostración: el de verdad lo hace la alarma) ---------- */

  const sonido = (function () {
    let ctx = null;
    let osc = null;
    let cambio = null;
    let fin = null;

    function asegurar() {
      try {
        if (!ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          ctx = new AC();
        }
        if (ctx.state === 'suspended') ctx.resume();
      } catch (e) { return null; }
      return ctx;
    }

    function detener() {
      clearInterval(cambio);
      clearTimeout(fin);
      if (osc) {
        try { osc.stop(); } catch (e) { /* ya estaba parado */ }
        osc.disconnect();
        osc = null;
      }
    }

    function tocar(segundos, dosTonos) {
      const c = asegurar();
      if (!c) return;
      detener();
      const volumen = c.createGain();
      volumen.gain.value = 0.05;
      volumen.connect(c.destination);
      osc = c.createOscillator();
      osc.type = 'square';
      osc.frequency.value = dosTonos ? 1800 : 2000;
      osc.connect(volumen);
      osc.start();
      if (dosTonos) {
        let alto = true;
        cambio = setInterval(() => {
          alto = !alto;
          if (osc) osc.frequency.value = alto ? 1800 : 1200;
        }, 400);
      }
      fin = setTimeout(detener, segundos * 1000);
    }

    return { asegurar, tocar, detener };
  })();

  /* ---------- Modo demostración: la misma lógica del ESP32, simulada ---------- */

  const demo = {
    estado: 'desarmada',
    armandoHasta: 0,
    sensorHasta: 0,
    alarmaDesde: 0,
    ultimo: 0,
    historial: [],

    reiniciar() {
      const ahora = Math.floor(Date.now() / 1000);
      const m = 60;
      const h = 3600;
      this.estado = 'desarmada';
      this.armandoHasta = 0;
      this.sensorHasta = 0;
      this.alarmaDesde = 0;
      this.ultimo = ahora - (3 * h + 14 * m);
      this.historial = [
        { t: ahora - (3 * h + 12 * m), e: 'desarmada' },
        { t: ahora - (3 * h + 14 * m), e: 'movimiento' },
        { t: ahora - (5 * h + 41 * m), e: 'armada' },
        { t: ahora - (20 * h + 7 * m), e: 'desarmada' },
        { t: ahora - (29 * h + 3 * m), e: 'armada' },
        { t: ahora - (30 * h + 26 * m), e: 'encendida' },
      ];
    },

    evento(e) {
      this.historial.unshift({ t: Math.floor(Date.now() / 1000), e });
      if (this.historial.length > 15) this.historial.length = 15;
    },

    sirenaSonando() {
      return this.estado === 'alarma' && Date.now() - this.alarmaDesde < DEMO.sirenaS * 1000;
    },

    foto() {
      return {
        estado: this.estado,
        sensor: Date.now() < this.sensorHasta ? 1 : 0,
        armandoHasta: this.estado === 'armando' ? this.armandoHasta : 0,
        rssi: -58,
        telegram: 1,
        sirena: this.sirenaSonando() ? 1 : 0,
        ultimo: this.ultimo,
      };
    },

    publicar() {
      st.historial = this.historial.slice();
      aplicarEstado(this.foto());
    },

    comando(cmd) {
      if (cmd === 'armar' && this.estado === 'desarmada') {
        this.estado = 'armando';
        this.armandoHasta = Date.now() + DEMO.armadoS * 1000;
      } else if (cmd === 'desarmar' && this.estado !== 'desarmada') {
        this.estado = 'desarmada';
        this.armandoHasta = 0;
        sonido.detener();
        this.evento('desarmada');
      } else if (cmd === 'probar' && this.estado === 'desarmada') {
        this.evento('prueba');
        sonido.tocar(1, false);
      }
      this.publicar();
    },

    mover() {
      const ahora = Date.now();
      this.sensorHasta = ahora + DEMO.sensorS * 1000;
      if (this.estado === 'vigilando' || (this.estado === 'alarma' && !this.sirenaSonando())) {
        this.estado = 'alarma';
        this.alarmaDesde = ahora;
        this.ultimo = Math.floor(ahora / 1000);
        this.evento('movimiento');
        sonido.tocar(DEMO.sirenaS, true);
      } else if (this.estado === 'armando') {
        nota('El sensor vio a alguien, pero la alarma todavía se está armando.');
      } else if (this.estado === 'desarmada') {
        nota('El sensor vio a alguien, pero la alarma está desarmada: no sonó.');
      }
      this.publicar();
    },

    tick() {
      let cambio = false;
      if (this.estado === 'armando' && Date.now() >= this.armandoHasta) {
        this.estado = 'vigilando';
        this.armandoHasta = 0;
        this.evento('armada');
        cambio = true;
      }
      const f = this.foto();
      if (st.alarma && (st.alarma.sensor !== f.sensor || st.alarma.sirena !== f.sirena)) cambio = true;
      if (cambio) this.publicar();
    },
  };

  /* ---------- Conexión real con el ESP32 (MQTT) ---------- */
  /*
    conexion: demo · conectando · reconectando · esperando · en_linea · alarma_fuera · sin_servidor

    Al salir de la app el teléfono corta la conexión para ahorrar batería.
    Al volver:
      - se reconecta de inmediato (no se espera a descubrir que se cortó),
      - se sigue mostrando el último estado conocido, con «Actualizando…»,
      - los botones funcionan: la orden espera y sale apenas hay conexión,
      - «Sin internet» solo aparece si de verdad no se pudo en GRACIA_MS.
  */
  const GRACIA_MS = 10000;
  const CLAVE_ULTIMO = 'mi-alarma:ultimo';

  let cliente = null;
  let esperaAlarma = null;
  let gracia = null;
  let ordenEnEspera = null;
  const base = () => `seguridad/${prefs.codigo}/`;

  // Lo último que se supo de la alarma, para mostrarlo al instante al abrir la app
  function guardarUltimo() {
    if (prefs.modo !== 'real' || !st.alarma) return;
    try {
      localStorage.setItem(CLAVE_ULTIMO, JSON.stringify({ codigo: prefs.codigo, alarma: st.alarma, historial: st.historial }));
    } catch (e) { /* sin almacenamiento: solo se pierde el arranque rápido */ }
  }

  function leerUltimo() {
    try {
      const u = JSON.parse(localStorage.getItem(CLAVE_ULTIMO));
      if (u && u.codigo === prefs.codigo && u.alarma && ESTADOS.includes(u.alarma.estado)) return u;
    } catch (e) { /* nada guardado */ }
    return null;
  }

  function cancelarPendiente() {
    if (st.pendiente) {
      clearTimeout(st.pendiente.timer);
      st.pendiente = null;
    }
    ordenEnEspera = null;
  }

  let generacion = 0;   // cada conectar() nuevo deja sin efecto a los anteriores
  let intentos = [];
  let refuerzo = null;

  function desconectar() {
    generacion++;
    clearTimeout(esperaAlarma);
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

  // reanudar: volver a conectar sin borrar lo que se ve ni la orden que espera
  function conectar(opciones = {}) {
    const reanudar = !!opciones.reanudar;
    desconectar();
    if (!reanudar) cancelarPendiente();

    if (prefs.modo !== 'real' || !prefs.codigo) {
      prefs.modo = 'demo';
      st.conexion = 'demo';
      demo.publicar();
      return;
    }

    sonido.detener();

    if (!reanudar) {
      const ultimo = usaAlarma() ? leerUltimo() : null;
      st.alarma = ultimo ? ultimo.alarma : null;
      st.historial = ultimo ? ultimo.historial : [];
      cam = camaraVacia();
    }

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

    st.conexion = st.alarma ? 'reconectando' : 'conectando';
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
        // Solo cámara: no se escucha a la alarma (lo que quedó guardado de ella en el servidor no debe sonar aquí)
        const temasAlarma = usaAlarma() ? [b + 'conexion', b + 'estado', b + 'historial', b + 'vapid'] : [];
        c.subscribe(temasAlarma.concat(TEMAS_CAMARA.map((t) => b + t)), { qos: 1 });
        if (usaAlarma()) registrarTelefono(c); // en cada conexión: si la alarma lo olvidó, lo vuelve a anotar
        registrarTelefonoCamara(c);
        if (prefs.contactosPendientes) { // cambiados sin conexión: el servidor manda primero los viejos y luego estos
          c.publish(b + 'contactos', JSON.stringify(prefs.contactos), { qos: 1, retain: true });
          prefs.contactosPendientes = false;
          guardarPrefs();
        }
        if (ordenEnEspera) {
          c.publish(b + 'cmd', ordenEnEspera, { qos: 1, retain: false });
          ordenEnEspera = null;
        }
        if (st.conexion !== 'en_linea') {
          st.conexion = 'esperando';
          render();
        }
        clearTimeout(esperaAlarma);
        esperaAlarma = setTimeout(() => {
          if (gen === generacion && st.conexion === 'esperando') {
            st.conexion = 'alarma_fuera';
            render();
          }
        }, ESPERA_ALARMA_MS);
      });

      c.on('message', (tema, datos) => {
        if (gen !== generacion || c !== cliente || !tema.startsWith(b)) return;
        const corto = tema.slice(b.length);
        if (corto.startsWith('camara/')) recibirCamara(corto.slice(7), datos); // las fotos llegan en binario
        else if (corto === 'contactos') recibirContactos(datos.toString());
        else recibir(corto, datos.toString());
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
        if (st.conexion === 'en_linea' || st.conexion === 'esperando') empezarGracia(c);
      });

      return c;
    };

    const primero = intentar();
    if (!primero) {
      st.conexion = 'sin_servidor';
      render();
      return;
    }
    cliente = primero; // mientras tanto, las órdenes quedan esperando en este
    empezarGracia(primero);

    // Si en 1.2 s no conectó, se abre un segundo intento en paralelo
    refuerzo = setTimeout(() => {
      if (gen === generacion && !ganador) intentar();
    }, 1200);
  }

  function recibir(tema, texto) {
    if (tema === 'vapid') {
      // Cada alarma puede tener sus propias claves de avisos: si cambió, se vuelve a suscribir
      if (/^[A-Za-z0-9_-]{80,}$/.test(texto)) {
        st.vapid = texto;
        if (prefs.avisos && prefs.vapidUsada && prefs.vapidUsada !== texto) {
          suscribirAvisos().catch(() => { /* se reintenta al abrir la app */ });
        }
      }
      return;
    }
    if (tema === 'conexion') {
      st.conexion = texto === 'en_linea' ? 'en_linea' : 'alarma_fuera';
      render();
    } else if (tema === 'estado') {
      let d;
      try { d = JSON.parse(texto); } catch (e) { return; }
      aplicarEstado({
        estado: d.estado,
        sensor: d.sensor ? 1 : 0,
        armandoHasta: d.estado === 'armando' && d.restante ? Date.now() + d.restante * 1000 : 0,
        rssi: typeof d.rssi === 'number' ? d.rssi : null,
        telegram: d.telegram ? 1 : 0,
        sirena: d.sirena ? 1 : 0,
        ultimo: d.ultimo || 0,
        avisos: d.avisos || 0,
        ultimoAviso: d.ultimoAviso || 0,
        motivo: typeof d.motivo === 'string' ? d.motivo : '',
        fw: typeof d.fw === 'string' ? d.fw : '',
        ota: typeof d.ota === 'string' ? d.ota : '',
        sens: ['alta', 'normal', 'baja'].includes(d.sens) ? d.sens : '',
        radar: d.radar ? 1 : 0,
        doble: d.doble === undefined ? null : (d.doble ? 1 : 0),
        conSirena: d.conSirena === undefined ? null : (d.conSirena ? 1 : 0),
        pirN: typeof d.pirN === 'number' ? d.pirN : null,
        pirUlt: typeof d.pirHace === 'number' ? (d.pirHace >= 0 ? Date.now() - d.pirHace * 1000 : 0) : null,
        radarUlt: typeof d.radarHace === 'number' ? (d.radarHace >= 0 ? Date.now() - d.radarHace * 1000 : 0) : null,
        encendida: typeof d.seg === 'number' ? Date.now() - d.seg * 1000 : null,
        radarN: typeof d.radarN === 'number' ? d.radarN : null,
        calentando: d.calentando ? 1 : 0,
      });
    } else if (tema === 'historial') {
      try {
        const h = JSON.parse(texto);
        if (Array.isArray(h)) {
          st.historial = h.filter((ev) => ev && typeof ev.e === 'string');
          guardarUltimo();
          render();
        }
      } catch (e) { /* mensaje dañado: se ignora */ }
    }
  }

  const RESPUESTA_ESPERADA = {
    armar: (e) => e === 'armando' || e === 'vigilando',
    desarmar: (e) => e === 'desarmada',
    probar: () => true,
    'aviso-prueba': () => true,
    actualizar: () => true,
  };

  const EN_CAMINO = ['conectando', 'reconectando', 'esperando'];
  const SIN_ALARMA = ['alarma_fuera', 'sin_servidor', 'sin_permiso'];

  function enviar(cmd) {
    if (prefs.modo !== 'real') {
      demo.comando(cmd);
      return;
    }
    if (st.pendiente) return;

    const conectado = !!(cliente && cliente.connected);
    if (!cliente || (!conectado && !EN_CAMINO.includes(st.conexion)) || st.conexion === 'alarma_fuera') {
      nota('La alarma no está conectada. Revisa que esté enchufada y con WiFi.', 'error');
      return;
    }

    // Conectado: sale ya. Reconectando: espera y sale apenas haya conexión.
    if (conectado) cliente.publish(base() + 'cmd', cmd, { qos: 1, retain: false });
    else ordenEnEspera = cmd;

    st.pendiente = {
      cmd,
      timer: setTimeout(() => {
        const nuncaSalio = ordenEnEspera !== null;
        st.pendiente = null;
        ordenEnEspera = null; // una orden vieja nunca debe llegar tarde a la alarma
        nota(nuncaSalio
          ? 'No se pudo conectar con la alarma. Revisa tu internet e inténtalo otra vez.'
          : 'La alarma no respondió. Revisa que esté encendida y con WiFi.', 'error');
        render();
      }, ESPERA_RESPUESTA_MS + (conectado ? 0 : GRACIA_MS)),
    };
    render();
  }

  function aplicarEstado(nuevo) {
    if (!ESTADOS.includes(nuevo.estado)) return;
    const antes = st.alarma;
    st.alarma = nuevo;

    if (st.pendiente && (RESPUESTA_ESPERADA[st.pendiente.cmd] || (() => true))(nuevo.estado)) {
      clearTimeout(st.pendiente.timer);
      st.pendiente = null;
    }

    const entro = nuevo.estado === 'alarma' && (!antes || antes.estado !== 'alarma');
    const otraVez = antes && antes.estado === 'alarma' && nuevo.estado === 'alarma' &&
      nuevo.ultimo && nuevo.ultimo !== antes.ultimo;
    if (entro || otraVez) avisarAlarma(nuevo);

    render();
    guardarUltimo();
    if (entro || otraVez) golpeAlarma();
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

  function avisarAlarma(a) {
    const hora = a.ultimo ? fmtHora.format(a.ultimo * 1000) : '';
    try { if (navigator.vibrate) navigator.vibrate([500, 200, 500, 200, 900]); } catch (e) { /* sin vibración */ }

    if (st.vista !== 'alarma') nota(`¡Movimiento detectado${hora ? ' · ' + hora : ''}! Ve a Alarma para apagarla.`, 'error');

    if (prefs.avisos && document.visibilityState !== 'visible' && 'Notification' in window &&
        Notification.permission === 'granted' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((r) => r.showNotification('¡Movimiento detectado!', {
          body: `${prefs.nombre}${hora ? ' · ' + hora : ''}. Abre la app para apagar la alarma.`,
          tag: 'alarma',
          renotify: true,
          icon: 'iconos/icon-192.png',
          badge: 'iconos/insignia-96.png',
        }))
        .catch(() => {});
    }
  }

  /* ---------- Avisos push: llegan aunque la app esté cerrada ----------
     El teléfono le pide a Apple o Google una «dirección de aviso» y la app se la
     anota a la alarma por MQTT (push/alta). Cuando hay alarma, el ESP32 manda el
     aviso firmado con su clave VAPID directo a esa dirección. Sin servidor propio. */

  function claveABytes(b64url) {
    const relleno = '='.repeat((4 - (b64url.length % 4)) % 4);
    const binario = atob((b64url + relleno).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(binario, (c) => c.charCodeAt(0));
  }

  async function suscribirAvisos() {
    const clave = st.vapid || VAPID_PUBLICA;
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub && prefs.vapidUsada && prefs.vapidUsada !== clave) {
      // Suscrito con la clave de otra alarma: hay que darse de baja y volver a suscribirse
      if (cliente && cliente.connected) cliente.publish(base() + 'push/baja', sub.endpoint, { qos: 1 });
      await sub.unsubscribe();
      sub = null;
    }
    if (!sub) {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveABytes(clave) });
    }
    prefs.vapidUsada = clave;
    prefs.pushDireccion = sub.endpoint;
    guardarPrefs();
    registrarTelefono(cliente);
  }

  async function desactivarAvisos() {
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          if (prefs.modo === 'real' && cliente && cliente.connected) {
            cliente.publish(base() + 'push/baja', sub.endpoint, { qos: 1 });
          }
          await sub.unsubscribe();
        }
      }
    } catch (e) { /* ya no estaba suscrito */ }
    prefs.pushDireccion = '';
  }

  // Se llama en cada conexión: si la alarma se reinició o lo olvidó, lo vuelve a anotar
  function registrarTelefono(c) {
    if (prefs.modo !== 'real' || !prefs.avisos || !prefs.pushDireccion || !c || !c.connected) return;
    c.publish(base() + 'push/alta', prefs.pushDireccion, { qos: 1 });
  }

  // El aviso llega sin contenido, igual que uno de verdad. Esta marca le dice al
  // service worker que es de prueba, para que no muestre «¡Alerta!».
  function marcarPrueba() {
    if (!('caches' in window)) return Promise.resolve();
    return caches.open('mi-alarma-datos')
      .then((c) => c.put('prueba-aviso', new Response(String(Date.now()))))
      .catch(() => {});
  }

  function textoActualizacion(a) {
    const ota = (a && a.ota) || '';
    if (ota === 'buscando') return 'Buscando una versión nueva…';
    if (ota === 'al_dia') return 'Está al día.';
    if (ota.startsWith('descargando')) {
      const pct = ota.split(':')[1];
      return `Descargando${pct ? ' ' + pct + ' %' : '…'} No la desconectes.`;
    }
    if (ota === 'listo') return 'Instalada. Se está reiniciando…';
    if (ota === 'armada') return 'Desármala para poder actualizarla.';
    if (ota === 'error') return 'No se pudo actualizar. Inténtalo más tarde.';
    return '';
  }

  function textoUltimoAviso(a) {
    if (!a || !a.ultimoAviso) return '';
    if (a.ultimoAviso === 201) return 'El último aviso se entregó bien.';
    if (a.ultimoAviso === -1) return 'El último aviso no salió: la alarma todavía no sabía la hora.';
    return `El último aviso no se entregó (código ${a.ultimoAviso}${a.motivo ? ' · ' + esc(a.motivo) : ''}).`;
  }

  const esIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  /* ---------- Pantallas ---------- */

  // El botón fuerte lleva el texto a la izquierda y un círculo con el ícono a la derecha
  function boton({ cmd, accion, texto, tipo, ic, deshabilitado }) {
    const attr = cmd ? `data-cmd="${cmd}"` : `data-accion="${accion}"`;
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
    // Si ya se sabe algo de la alarma, reconectar no merece un aviso: basta «Actualizando…» arriba
    if (EN_CAMINO.includes(st.conexion) && st.alarma) return '';
    // Solo cámara: lo de la alarma no aplica; los problemas de servidor y contraseña, sí
    if (!usaAlarma() && ['esperando', 'alarma_fuera', 'reconectando'].includes(st.conexion)) return '';
    switch (st.conexion) {
      case 'conectando':
      case 'reconectando':
        return aviso('wifi', 'Conectando…', `Buscando el servidor para hablar con <strong>${esc(prefs.codigo)}</strong>.`);
      case 'esperando':
        return aviso('wifi', 'Buscando tu alarma…', `Código <strong>${esc(prefs.codigo)}</strong>.`);
      case 'sin_permiso':
        return prefs.clave
          ? aviso('wifiOff', 'La contraseña no es correcta', 'El servidor no aceptó el código y la contraseña. Revísalos: distinguen mayúsculas y minúsculas.', true)
          : aviso('wifiOff', 'Falta la contraseña', 'Escribe la contraseña de tu alarma para conectarte.', true);
      case 'sin_servidor':
        return aviso('wifiOff', 'Sin internet', 'Este teléfono no llega al servidor. Revisa tus datos o tu WiFi: la app se vuelve a conectar sola.');
      case 'alarma_fuera':
        return aviso('wifiOff', 'Tu alarma no está conectada',
          `Revisa que esté enchufada y que su WiFi funcione. ¿Cambiaste de WiFi o de casa? Conecta tu celular a la red que empieza con <strong>«BloK»</strong> (la contraseña es tu código: <strong>${esc(prefs.codigo)}</strong>) y elige tu WiFi nuevo.`, true);
      default:
        return '';
    }
  }

  // La tarjeta negra protagonista: estado, radar y accesos rápidos
  function heroe(a) {
    const real = prefs.modo === 'real';
    const viejo = real && SIN_ALARMA.includes(st.conexion);
    let clase = 'heroe--' + a.estado;
    let centro = icono('escudo');
    let titulo = '';
    let texto = '';

    switch (a.estado) {
      case 'desarmada':
        titulo = 'Desarmada';
        texto = !viejo && a.calentando
          ? 'Recién encendida: el sensor tarda un minuto en estar listo. Puedes armarla igual.'
          : 'No está vigilando. Ármala antes de salir.';
        break;
      case 'armando':
        titulo = 'Armándose';
        if (viejo) {
          texto = 'Se estaba armando cuando se perdió la conexión.';
        } else {
          texto = a.calentando
            ? 'El sensor se está preparando: tarda un minuto después de enchufarla. Empieza a vigilar solo.'
            : 'Sal de la zona del sensor antes de que empiece a vigilar.';
          centro = `<span class="cuenta"><span data-cuenta>${segundosRestantes(a)}</span><small>s</small></span>`;
        }
        break;
      case 'vigilando':
        centro = icono('escudoCheck');
        titulo = 'Vigilando';
        texto = a.conSirena === 0
          ? 'Te avisa al celular si alguien pasa frente al sensor. La sirena está en silencio.'
          : 'Te avisa si alguien pasa frente al sensor.';
        break;
      case 'alarma':
        centro = icono('escudoAlerta');
        titulo = '¡Movimiento detectado!';
        texto = a.conSirena === 0 ? 'La sirena está en silencio: solo te avisó al celular.'
          : a.sirena ? 'La sirena está sonando.' : 'La sirena ya se apagó, pero sigue en alarma.';
        break;
    }
    if (viejo) {
      clase = 'heroe--desarmada';
      texto += ' Es el último estado conocido.';
    }

    // En vez de lo que ve el sensor: desde cuándo está así la alarma
    const desde = desdeCuando(a);
    const pastilla = desde
      ? `<span class="pastilla-vidrio">${icono('reloj')}<span class="pastilla-texto">${desde}</span></span>`
      : '<span></span>';

    // Accesos rápidos; durante la alarma no se muestran, para que «Apagar alarma» quede a la vista
    const accionesRapidas = [];
    if (a.estado === 'desarmada' && !st.pendiente) {
      accionesRapidas.push(`<button type="button" class="accion" data-cmd="probar"${viejo ? ' disabled' : ''}>
        <span class="accion-circulo">${icono('volumen')}</span><span>Probar sirena</span></button>`);
    }
    if (!real && a.estado !== 'alarma') {
      accionesRapidas.push(`<button type="button" class="accion" data-accion="simular">
        <span class="accion-circulo">${icono('persona')}</span><span>Simular persona</span></button>`);
    }

    return `<section class="heroe ${clase}">
      <div class="heroe-arriba">
        ${pastilla}
        <a class="circulo circulo--blanco" href="#historial" aria-label="Ver el historial">${icono('diagonal', 'ic--20')}</a>
      </div>
      <div class="radar" aria-hidden="true">
        <span class="radar-anillo"></span><span class="radar-anillo"></span><span class="radar-anillo"></span>
        <span class="radar-centro">${centro}</span>
      </div>
      <div class="heroe-texto">
        <h2 class="heroe-titulo">${titulo}</h2>
        <p class="heroe-sub">${texto}</p>
      </div>
      ${accionesRapidas.length ? `<div class="heroe-acciones">${accionesRapidas.join('')}</div>` : ''}
    </section>`;
  }

  // Un solo botón fuerte: armar, desarmar o apagar
  function acciones(a) {
    const real = prefs.modo === 'real';
    // Mientras reconecta los botones siguen activos: la orden espera y sale apenas conecta
    const apagada = real && SIN_ALARMA.includes(st.conexion);
    const ocupado = !!st.pendiente;
    const deshabilitado = apagada || ocupado || !a;
    let principal;

    if (ocupado) {
      principal = boton({ cmd: st.pendiente.cmd, texto: 'Enviando a la alarma…', tipo: 'fuerte', ic: 'reloj', deshabilitado: true });
    } else if (!a || a.estado === 'desarmada') {
      principal = boton({ cmd: 'armar', texto: 'Armar alarma', tipo: 'fuerte', ic: 'adelante', deshabilitado });
    } else if (a.estado === 'alarma') {
      principal = boton({ cmd: 'desarmar', texto: 'Apagar alarma', tipo: 'peligro', ic: 'volumenX', deshabilitado });
    } else {
      principal = boton({ cmd: 'desarmar', texto: 'Desarmar alarma', tipo: 'fuerte', ic: 'x', deshabilitado });
    }

    const ayuda = apagada ? '<p class="ayuda">Los botones se activan cuando la alarma esté conectada.</p>' : '';
    return `<div class="acciones">${principal}${ayuda}</div>`;
  }

  function ficha(ic, etiqueta, valor, tono) {
    return `<div class="ficha">
      <span class="ficha-icono${tono ? ' ficha-icono--' + tono : ''}">${icono(ic)}</span>
      <span class="ficha-etiqueta">${etiqueta}</span>
      <span class="ficha-valor">${valor}</span>
    </div>`;
  }

  // «Desde las 10:32 p. m.»: el último evento que llevó a la alarma al estado actual
  function desdeCuando(a) {
    let seg = 0;
    if (a.estado === 'alarma') {
      seg = a.ultimo;
    } else if (a.estado === 'vigilando' || a.estado === 'desarmada') {
      const buscado = a.estado === 'vigilando' ? ['armada'] : ['desarmada', 'encendida'];
      const ev = st.historial.find((e) => buscado.includes(e.e) && e.t);
      seg = ev ? ev.t : 0;
    }
    if (!seg) return '';
    const ms = seg * 1000;
    const hora = fmtHora.format(ms);
    const articulo = hora.startsWith('1:') ? 'la' : 'las';
    const dia = etiquetaDia(ms);
    if (dia === 'Hoy') return `Desde ${articulo} ${hora}`;
    return `Desde ${dia === 'Ayer' ? 'ayer' : dia.toLowerCase()}, ${hora}`;
  }

  function fichaAvisos(a) {
    if (prefs.modo !== 'real') return 'Demostración';
    if (!a.avisos) return 'Desactivados';
    return `${a.avisos} ${a.avisos === 1 ? 'teléfono' : 'teléfonos'}`;
  }

  function detalles(a) {
    return `<section class="grupo">
      <h2 class="rotulo-seccion">Detalles</h2>
      <div class="mosaico">
        ${ficha('reloj', 'Última detección', a.ultimo ? cuando(a.ultimo) : 'Ninguna')}
        ${ficha('campana', 'Avisos', fichaAvisos(a))}
        ${ficha(typeof a.rssi === 'number' ? 'wifi' : 'wifiOff', 'Señal WiFi', senal(a.rssi))}
        ${ficha('enviar', 'Telegram', a.telegram ? 'Activado' : 'Sin configurar')}
      </div>
    </section>`;
  }

  // Eventos de la cámara (historial que publica la PC): el título depende de quién era
  function infoEventoCamara(ev) {
    const nombres = Array.isArray(ev.nombres) ? ev.nombres.join(' y ') : '';
    switch (ev.e) {
      case 'desconocido': return { titulo: ev.n > 1 ? `${ev.n} personas desconocidas` : 'Persona desconocida', icono: 'persona', tono: 'peligro' };
      case 'vista': return { titulo: 'Persona desconocida · revisada', icono: 'persona', tono: '' };
      case 'era_familia': return { titulo: `Cámara: era ${nombres || 'alguien de la familia'}`, icono: 'escudoCheck', tono: 'ok' };
      case 'familia': return { titulo: `${ev.nombre || 'Alguien de la familia'} llegó`, icono: 'casa', tono: '' };
      case 'faceid': return { titulo: `${ev.nombre || 'Alguien'} la desactivó con Face ID`, icono: 'escanear', tono: 'ok' };
      case 'sirena_falla': return { titulo: 'La sirena no respondía', icono: 'volumenX', tono: 'peligro' };
      case 'sirena_ok': return { titulo: 'La sirena volvió a funcionar', icono: 'volumen', tono: 'ok' };
      case 'firmware': return { titulo: `Firmware ${ev.version || ''} sin probar en BloK`, icono: 'info', tono: 'peligro' };
      default: return { titulo: ev.e, icono: 'camara', tono: '' };
    }
  }

  function filaEvento(ev, conDia) {
    const info = ev.camara ? infoEventoCamara(ev) : EVENTOS[ev.e] || { titulo: ev.e, icono: 'info', tono: '' };
    const hora = !ev.t ? 'Hora desconocida' : conDia ? cuando(ev.t) : fmtHora.format(ev.t * 1000);
    return `<div class="fila">
      <span class="fila-icono${info.tono ? ' fila-icono--' + info.tono : ''}">${icono(info.icono)}</span>
      <span class="fila-texto"><span class="fila-titulo">${esc(info.titulo)}</span></span>
      <span class="fila-valor fila-valor--suave">${hora}</span>
    </div>`;
  }

  // La alarma y la cámara juntas, de lo más nuevo a lo más viejo
  function todosLosEventos() {
    return (usaAlarma() ? st.historial : []).concat(cam.historial.map((ev) => Object.assign({ camara: true }, ev)))
      .sort((a, b) => (b.t || 0) - (a.t || 0));
  }

  function ultimos(conCamara) {
    const h = (conCamara ? todosLosEventos() : st.historial).slice(0, 3);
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

  function textoEstado(a) {
    if (!a) return 'Esperando conexión';
    return { desarmada: 'Desarmada', armando: 'Armando…', vigilando: 'Vigilando', alarma: '¡Sonando!' }[a.estado] || 'Sin datos';
  }

  function vistaInicio() {
    const a = st.alarma;
    const real = prefs.modo === 'real';
    const partes = [titular('Tu casa', eventosDeHoy() + (real ? '' : ' · datos de ejemplo'))];
    // Inicio: tarjetas (el usuario la prefiere así; la tarjeta grande con radar va en la pantalla Cámara)
    const tarjetaAlarma = usaAlarma() ? `
      <a class="tarjeta${a && a.estado === 'alarma' ? ' tarjeta--alerta' : a ? ' tarjeta--negra' : ''}" href="#alarma">
        <span class="tarjeta-icono">${icono('escudo')}</span>
        <span class="tarjeta-titulo">Alarma</span>
        <span class="tarjeta-sub">${textoEstado(a)}</span>
      </a>` : '';
    partes.push(`<section class="mosaico menu">${tarjetaAlarma}
      <a class="tarjeta${usaAlarma() ? '' : ' tarjeta--sola'}${alertaActiva() || sirenaSonando() ? ' tarjeta--alerta' : camaraEnLinea() ? ' tarjeta--negra' : ''}" href="${alertaActiva() ? '#alerta' : '#camara'}">
        <span class="tarjeta-icono">${icono(alertaActiva() || sirenaSonando() ? 'escudoAlerta' : 'camara')}</span>
        <span class="tarjeta-titulo">Cámara</span>
        <span class="tarjeta-sub">${textoCamara()}</span>
      </a>
    </section>`);
    partes.push(botonApagarSirena());
    if (alertaActiva()) partes.push(botonesEmergencia());
    if (real && st.conexion !== 'en_linea') partes.push(avisoConexion());
    partes.push(ultimos(true));
    return partes.join('');
  }

  /* ---------- Cámara en vivo (HLS desde el servidor de video de la estación) ---------- */

  // La app se sirve desde la misma PC que el servidor de video (MediaMTX, puerto 8888),
  // así que el video sale del mismo host que abrió la app.
  const CAMARA_RUTA = 'tapo/index.m3u8';
  const CAMARA_PUERTO = 8888;
  let camaraHls = null;   // instancia de hls.js activa
  let camaraEl = null;    // <video> al que está enganchado el reproductor
  let camaraTimer = null; // reintento tras un corte

  function camaraUrl() {
    return `http://${location.hostname}:${CAMARA_PUERTO}/${CAMARA_RUTA}`;
  }

  // El video en vivo sale de la PC por http: solo se puede ver con la app abierta desde la red de la casa.
  // Desde la app instalada (https) se usa la «foto de ahora», que llega por el servidor de mensajes.
  const videoEnCasa = () => location.protocol === 'http:';

  function vistaCamara() {
    const partes = [volverInicio(), titular('Cámara', textoCamara()),
      `<div class="principal">${heroeCamara('#historial')}${botonApagarSirena()}</div>`];
    if (videoEnCasa()) {
      partes.push(`<section class="camara">
        <video id="video" class="camara-video" controls muted playsinline autoplay></video>
        <p class="camara-estado" id="camaraEstado" role="status">Conectando…</p>
        <button type="button" class="camara-boton" id="camaraReconectar">Reconectar</button>
      </section>`);
    }
    if (prefs.modo !== 'real') {
      partes.push(vacio('camara', 'Conecta BloK', 'En Ajustes → Conexión escribe el código y la contraseña de BloK. Son los mismos para toda tu familia.'));
      return partes.join('');
    }
    if (!camaraEnLinea()) {
      partes.push(aviso('wifiOff', 'La cámara no está conectada',
        cam.conexion === 'desconectada'
          ? 'La PC que mira la cámara se apagó o perdió internet. Enciéndela y abre «Vigilar_Casa».'
          : 'Buscando la PC que mira la cámara…'));
    }
    // La PC no controla la cámara: la sirena no sonaría (las alertas al celular sí llegan)
    const tapo = cam.estado && typeof cam.estado.tapo === 'string' ? cam.estado.tapo : '';
    if (camaraEnLinea() && tapo && tapo !== 'conectada' && cam.ajustes.sirena) {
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
    partes.push(`<section class="grupo">
      <h2 class="rotulo-seccion">Lo que ve ahora</h2>
      ${cam.instantaneaUrl ? `<img class="camara-foto" src="${cam.instantaneaUrl}" alt="Lo que ve la cámara ahora">
        ${boton({ accion: 'guardar-foto-ahora', texto: 'Guardar foto en la galería', tipo: 'suave', ic: 'descargar' })}` : ''}
      ${boton({ accion: 'instantanea', tipo: 'suave', ic: 'imagen',
                texto: cam.instantaneaPedida ? 'Pidiendo la foto…' : cam.instantaneaUrl ? 'Actualizar la foto' : 'Ver foto de ahora',
                deshabilitado: !camaraEnLinea() || !!cam.instantaneaPedida })}
    </section>`);
    const eventos = cam.historial.slice(0, 5);
    if (eventos.length) {
      partes.push(`<section class="grupo">
        <h2 class="rotulo-seccion">Últimos de la cámara</h2>
        <div class="lista">${eventos.map((ev) => filaEvento(Object.assign({ camara: true }, ev), true)).join('')}</div>
      </section>`);
    }
    partes.push(`<section class="grupo"><div class="lista">
        <a class="fila" href="#familia">
          <span class="fila-icono">${icono('usuarios')}</span>
          <span class="fila-texto"><span class="fila-titulo">Familia</span><span class="fila-sub">${textoFamilia()}</span></span>
          ${icono('derecha', 'ic--20 fila-flecha')}
        </a>
        ${filaDispositivo()}
      </div></section>`);
    return partes.join('');
  }

  /* ---------- Ajustes de la cámara (sin la app Tapo) ----------
     La PC de la casa los aplica directo en la cámara (sirena.py) y publica su estado retenido en camara/dispositivo:
     {conexion, modelo, firmware, probado, privacidad, vision, voltear, led, personas, wifi, sd, actualizar, ultimo}.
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
    const p = cam.dispPendiente;
    if (p && p.ajuste === clave) return p.valor;
    return cam.dispositivo ? cam.dispositivo[clave] : undefined;
  }

  function enviarAjusteCamara(ajuste, valor) {
    pedirAjuste(ajuste, valor, idSesion(), 15000);
  }

  // espera: cuánto se espera la respuesta. Cambiar de red tarda más: la cámara se desconecta y vuelve (~1-2 min).
  function pedirAjuste(ajuste, valor, id, espera) {
    if (!cliente || !cliente.connected || !camaraEnLinea()) {
      nota('Sin conexión con la PC de la cámara. Inténtalo otra vez.', 'error');
      render();
      return;
    }
    // Lo que se muestra mientras tanto (de un cambio de red, solo el nombre: la contraseña no se guarda)
    cam.dispPendiente = { id, ajuste, valor: ajuste === 'wifi_conectar' ? valor.ssid : valor };
    cliente.publish(base() + 'camara/cmd', 'disp:' + JSON.stringify({ ajuste, valor, id }), { qos: 1 });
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

  function recibirDispositivo(d) {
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
        if (u.ok) hojaRedesWifi();
        else nota(`No se pudo buscar redes: ${u.error || 'error de la cámara'}.`, 'error');
        return;
      }
      if (u.ajuste === 'wifi_conectar') {
        if (!u.ok) nota(`No se cambió de red: ${u.error || 'error de la cámara'}.`, 'error');
        else if (u.fuera) nota(`La cámara dejó esta red: debe estar en «${u.red}». Esta PC ya no la ve: revisa en la app Tapo que esté en línea.`);
        else nota(`Listo: la cámara está en «${u.red}».`);
        return;
      }
      if (!u.ok) nota(`No se pudo cambiar: ${u.error || 'error de la cámara'}.`, 'error');
      else if (u.ajuste === 'reiniciar') nota('Reiniciando la cámara: vuelve en un minuto.');
      else nota('Listo, guardado en la cámara.');
    }
  }

  function filaDispositivo() {
    const d = cam.dispositivo;
    const mal = d && d.conexion && d.conexion !== 'conectada';
    const sub = !d ? 'Imagen, privacidad, WiFi y más'
      : mal ? textoConexionDisp(d.conexion)
      : d.privacidad ? 'Modo privacidad: no está vigilando'
      : `${d.modelo || 'Cámara'} · WiFi ${textoWifi(d.wifi).split(' ')[0].toLowerCase()}`;
    const alerta = mal || (d && (d.privacidad || d.probado === false));
    return `<a class="fila" href="#dispositivo">
          <span class="fila-icono${alerta ? ' fila-icono--peligro' : ''}">${icono('camara')}</span>
          <span class="fila-texto"><span class="fila-titulo">Ajustes de la cámara</span><span class="fila-sub">${esc(sub)}</span></span>
          ${icono('derecha', 'ic--20 fila-flecha')}
        </a>`;
  }

  function vistaDispositivo() {
    const d = cam.dispositivo;
    const partes = [`<a class="volver" href="#camara">${icono('derecha')}<span>Cámara</span></a>`];
    partes.push(titular('Ajustes de la cámara', d ? esc(`${d.modelo || 'Cámara'} · ${textoConexionDisp(d.conexion)}`) : ''));
    if (prefs.modo !== 'real') {
      partes.push(vacio('camara', 'Conecta BloK', 'En Ajustes → Conexión escribe el código y la contraseña de BloK.'));
      return partes.join('');
    }
    if (!camaraEnLinea()) {
      partes.push(aviso('wifiOff', 'La PC de la cámara no está conectada', 'Estos ajustes se aplican desde la PC de tu casa: enciéndela y abre «Vigilar_Casa».'));
    }
    if (!d) {
      partes.push(vacio('camara', 'Esperando a la cámara', 'La PC todavía no ha mandado el estado de la cámara. Si no aparece, revisa en Menu.bat que la cámara tenga la contraseña de la cuenta Tapo.'));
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
    const ocupado = !conectada || !camaraEnLinea() || !!cam.dispPendiente;
    const dis = ocupado ? ' disabled' : '';
    const pend = (clave) => (cam.dispPendiente && cam.dispPendiente.ajuste === clave ? 'Guardando…' : '');
    const vision = valorDisp('vision');
    const opciones = [
      { valor: 'auto', titulo: 'Automática', texto: 'Cambia sola cuando oscurece.' },
      { valor: 'on', titulo: 'Siempre de noche', texto: 'Blanco y negro con luz infrarroja, aunque sea de día.' },
      { valor: 'off', titulo: 'Apagada', texto: 'Siempre a color: de noche casi no se ve.' },
    ].map((o) => `
          <label class="fila" for="vision-${o.valor}">
            <span class="fila-texto"><span class="fila-titulo">${o.titulo}</span><span class="fila-sub">${o.texto}</span></span>
            <input type="radio" class="opcion" name="vision" id="vision-${o.valor}" value="${o.valor}"${vision === o.valor ? ' checked' : ''}${dis}>
          </label>`).join('');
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
    partes.push(`<section class="grupo">
        <h2 class="rotulo-seccion">Qué vigila</h2>
        <div class="lista">
          <a class="fila" href="#zona">
            <span class="fila-icono">${icono('movimiento')}</span>
            <span class="fila-texto"><span class="fila-titulo">${zonaOn ? 'Solo una zona' : 'Toda la imagen'}</span><span class="fila-sub">${zonaOn
              ? 'Solo cuenta a quien pisa dentro de la zona marcada.'
              : 'Marca una zona para que ignore lo de afuera, como la calle o la acera.'}</span></span>
            ${icono('derecha', 'ic--20 fila-flecha')}
          </a>
        </div>
      </section>`);
    partes.push(`<section class="grupo">
        <h2 class="rotulo-seccion">Visión nocturna${pend('vision') ? ' · Guardando…' : ''}</h2>
        <div class="lista" role="radiogroup" aria-label="Visión nocturna">${opciones}
        </div>
      </section>`);
    partes.push(`<section class="grupo">
        <h2 class="rotulo-seccion">Imagen y luz</h2>
        <div class="lista">
          ${interruptor('swVoltear', 'imagen', 'Voltear la imagen', 'Si la cámara está colgada de cabeza.', 'voltear')}
          ${interruptor('swLed', 'power', 'Luz de la cámara', 'El foquito de estado: apágalo para que no se note.', 'led')}
        </div>
      </section>`);
    partes.push(`<section class="grupo">
        <h2 class="rotulo-seccion">Privacidad</h2>
        <div class="lista">
          ${interruptor('swPrivacidad', 'escudo', 'Modo privacidad', 'Tapa la imagen. Mientras esté activado, BloK no vigila.', 'privacidad')}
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
          ${dato('movimiento', 'Detección de personas', d.personas === false ? 'Apagada: BloK la usa para ahorrar recursos' : 'Activada (BloK la usa como filtro)')}
          ${dato('imagen', 'Tarjeta microSD', textoSD(d.sd))}
        </div>
      </section>`);
    partes.push(`<div class="acciones">${boton({ accion: 'reiniciar-camara', texto: cam.dispPendiente && cam.dispPendiente.ajuste === 'reiniciar' ? 'Reiniciando…' : 'Reiniciar la cámara', tipo: 'suave', ic: 'reiniciar', deshabilitado: ocupado })}</div>`);
    partes.push('<p class="pie">Estos ajustes los aplica la PC de tu casa directo en la cámara: no hace falta la app Tapo.</p>');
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
    const partes = [`<a class="volver" href="#dispositivo">${icono('derecha')}<span>Ajustes de la cámara</span></a>`];
    const guardada = zonaActiva(cam.ajustes.zona);
    partes.push(titular('Zona de vigilancia', guardada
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
    const sinConexion = !camaraEnLinea();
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
    const anterior = cam.ajustes.zona;
    const puntos = activa ? cam.zonaEdicion.puntos.map((p) => p.slice()) : [];
    cam.ajustes.zona = { activa, puntos };
    if (!publicarAjustesCamara()) {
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
    const d = cam.dispositivo || {};
    const redes = Array.isArray(d.redes) ? d.redes : [];
    const filas = redes.map((r) => `<button type="button" class="fila" data-accion="wifi-elegir" data-ssid="${esc(r.ssid)}" data-segura="${r.segura ? 1 : 0}">
          <span class="fila-icono">${icono('wifi')}</span>
          <span class="fila-texto"><span class="fila-titulo">${esc(r.ssid)}${r.ssid === d.red ? ' · la actual' : ''}</span><span class="fila-sub">${textoSenal(r.senal)}${r.segura ? '' : ' · sin contraseña'}</span></span>
          ${icono('derecha', 'ic--20 fila-flecha')}
        </button>`).join('');
    abrirHoja('Redes que ve la cámara', `<div class="formulario">
      ${filas ? `<div class="lista">${filas}</div>` : '<p class="hoja-texto">La cámara no encontró redes. Acércala al router e inténtalo otra vez.</p>'}
      <p class="hoja-texto">Solo aparecen redes de 2.4 GHz: la cámara no ve las de 5 GHz.</p>
      <div class="formulario-botones">
        <button type="button" class="boton boton--suave" data-accion="wifi-buscar">Buscar otra vez</button>
      </div>
    </div>`);
  }

  function hojaClaveWifi(ssid, segura) {
    const d = cam.dispositivo || {};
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
    if (!cliente || !cliente.connected || !camaraEnLinea() || !cam.clave) {
      nota('Sin conexión con la PC de la cámara. Inténtalo otra vez.', 'error');
      return;
    }
    const id = idSesion();
    const valor = { ssid };
    if (clave) {
      try {
        const par = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
        const pc = await crypto.subtle.importKey('raw', claveABytes(cam.clave), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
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
  const camaraEnLinea = () => conectadoAlServidor() && cam.conexion === 'en_linea';
  // Una alerta pide atención si sigue activa y la PC avisó (con «solo con la alarma armada», desarmada no avisa)
  const alertaActiva = () => !!(cam.alerta && cam.alerta.estado === 'activa' && cam.alerta.aviso);

  function textoDe(datos) {
    return typeof datos === 'string' ? datos : new TextDecoder().decode(datos);
  }

  function jsonDe(datos) {
    try {
      const t = textoDe(datos);
      return t ? JSON.parse(t) : null;
    } catch (e) { return null; }
  }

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

  function textoCamara() {
    if (prefs.modo !== 'real') return 'Demostración';
    if (!conectadoAlServidor()) return 'Sin conexión';
    if (cam.conexion !== 'en_linea') return cam.conexion ? 'Apagada' : 'Buscando…';
    if (sirenaSonando()) return '¡Sirena sonando!';
    if (alertaActiva()) return '¡Persona desconocida!';
    if (cam.estado && cam.estado.senal === false) return 'Sin señal de la cámara';
    if (sirenaCamara() === 'aviso') return 'Vio a alguien: esperando una cara de la familia';
    if (sirenaCamara() === 'familia' || sirenaCamara() === 'silenciada') {
      return cam.estado && cam.estado.reanuda ? 'En pausa: ya no hay nadie, vuelve en unos segundos' : 'En pausa: familia a la vista';
    }
    return 'Vigilando' + (cam.estado && cam.estado.noche ? ' · de noche' : '');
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

  function recibirCamara(tema, datos) {
    if (tema.startsWith('perfil-')) { // foto de alguien de la familia que otro teléfono compartió
      recibirPerfil(tema.slice(7), datos);
      return;
    }
    const urgenteAntes = alertaActiva() || sirenaSonando();
    const golpe = () => { if (!urgenteAntes && (alertaActiva() || sirenaSonando())) golpeAlarma(); };
    switch (tema) {
      case 'conexion': cam.conexion = textoDe(datos) || null; break;
      case 'estado': {
        const antes = sirenaCamara();
        cam.estado = jsonDe(datos);
        if (sirenaCamara() === 'aviso' && antes !== 'aviso') irAlAviso();
        break;
      }
      case 'alerta': {
        const a = jsonDe(datos);
        cam.alerta = a && typeof a.id === 'string' ? Object.assign({ nombres: [], personas: 1 }, a) : null;
        if (cam.alerta) avisarCamara(cam.alerta);
        break;
      }
      case 'foto':
        cam.fotoUrl = urlDeImagen(cam.fotoUrl, datos);
        cam.fotoBlob = datos && datos.length ? new Blob([datos], { type: 'image/jpeg' }) : null;
        break;
      case 'instantanea':
        cam.instantaneaUrl = urlDeImagen(cam.instantaneaUrl, datos);
        cam.instantaneaBlob = datos && datos.length ? new Blob([datos], { type: 'image/jpeg' }) : null;
        cam.instantaneaPedida = 0;
        break;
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
        }
        break;
      }
      case 'clave': cam.clave = textoDe(datos) || null; break;
      case 'avisos': cam.avisos = jsonDe(datos); break;
      case 'dispositivo': recibirDispositivo(jsonDe(datos)); break;
      case 'ajustes': {
        const a = jsonDe(datos);
        if (a) cam.ajustes = { avisar: a.avisar === 'armada' ? 'armada' : 'siempre', familiares: !!a.familiares, sirena: a.sirena !== false, saludo: a.saludo !== false, zona: zonaValida(a.zona) };
        break;
      }
      case 'registro': recibirRegistro(jsonDe(datos)); return;
      default: return;
    }
    render();
    golpe(); // al pasar a desconocido o sirena, el centro del radar da un golpe (como la alarma)
  }

  // La cámara vio a alguien y espera una cara de la familia: con la app abierta, se va a esa pantalla, donde se
  // puede desactivar con Face ID antes de que suene (pedido del usuario)
  function irAlAviso() {
    const hasta = (cam.estado && cam.estado.hasta) || 0;
    if (!hasta || hasta * 1000 < Date.now()) return; // un aviso viejo que quedó guardado en el servidor
    if (document.visibilityState !== 'visible' || st.vista === 'escanear' || !$('#hoja').hidden) return;
    try { if (navigator.vibrate) navigator.vibrate([150, 80, 150]); } catch (e) { /* sin vibración */ }
    if (st.vista !== 'alerta') location.hash = '#alerta';
  }

  /*
    Face ID: el iPhone verifica que es el dueño (Face ID, o el código del teléfono si falla) con WebAuthn, la misma
    tecnología de las «llaves de acceso». La primera vez se crea la llave en este teléfono (el iPhone pregunta si
    guardarla); después solo pide la cara. Si se verifica, la PC lo trata como si hubiera reconocido a alguien de la
    familia: sirena y alertas en pausa hasta que no quede nadie a la vista.
  */
  async function desactivarConFaceID() {
    if (!window.PublicKeyCredential || !navigator.credentials || !window.isSecureContext) {
      nota('Este navegador no permite Face ID. Abre BloK desde el ícono de la pantalla de inicio.', 'error');
      return;
    }
    try {
      const reto = crypto.getRandomValues(new Uint8Array(32));
      let verificado;
      if (!prefs.faceId) {
        const cred = await navigator.credentials.create({ publicKey: {
          challenge: reto,
          rp: { name: 'BloK' },
          user: { id: crypto.getRandomValues(new Uint8Array(16)), name: `BloK · ${prefs.nombre || 'Casa'}`, displayName: `BloK · ${prefs.nombre || 'Casa'}` },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
          authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
          attestation: 'none',
          timeout: 60000,
        } });
        prefs.faceId = bytesAClave(new Uint8Array(cred.rawId));
        guardarPrefs();
        verificado = true; // crear la llave ya pidió Face ID (userVerification: required)
      } else {
        const a = await navigator.credentials.get({ publicKey: {
          challenge: reto,
          allowCredentials: [{ type: 'public-key', id: claveABytes(prefs.faceId), transports: ['internal'] }],
          userVerification: 'required',
          timeout: 60000,
        } });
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
      cliente.publish(base() + 'camara/cmd', 'sirena:faceid:' + (prefs.quienSoy || ''), { qos: 1 });
      try { if (navigator.vibrate) navigator.vibrate([60, 80, 60]); } catch (e) { /* nada */ }
      nota('Listo: sirena y alertas desactivadas hasta que no quede nadie a la vista.');
    } catch (e) {
      console.warn('Face ID:', e && e.name, e && e.message); // para revisar en Safari si alguna vez falla
      nota(e && e.name === 'NotAllowedError'
        ? 'Face ID cancelado: la sirena sigue activa.'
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

  function botonFaceID() {
    const s = sirenaCamara();
    if (!camaraEnLinea() || !(s === 'aviso' || s === 'alarma' || alertaActiva())) return '';
    return `<div class="acciones">${boton({ accion: 'faceid', texto: 'Soy yo: desactivar con Face ID', tipo: 'fuerte', ic: 'escanear' })}
      <p class="ayuda">Desactiva la sirena y las alertas hasta que no quede nadie a la vista.</p></div>`;
  }

  // Alerta nueva con la app abierta: vibra y la muestra (el aviso push lo manda la PC aparte)
  function avisarCamara(a) {
    if (a.estado !== 'activa' || !a.aviso || prefs.alertaAvisada === a.id) return;
    prefs.alertaAvisada = a.id;
    guardarPrefs();
    if (Date.now() / 1000 - a.t > 600) return; // una alerta vieja que quedó guardada en el servidor
    try { if (navigator.vibrate) navigator.vibrate([500, 200, 500, 200, 900]); } catch (e) { /* sin vibración */ }
    const ocupado = st.vista === 'escanear' || !$('#hoja').hidden;
    if (!ocupado && st.vista !== 'alerta') location.hash = '#alerta';
    else if (st.vista !== 'alerta') nota('¡Persona desconocida en la cámara! Ve a Inicio → Cámara.', 'error');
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
    La tarjeta negra de la cámara: el mismo radar que la alarma (estilos.css: .heroe, .radar, @keyframes onda).
    Vigilando: anillos verdes lentos · Vio a alguien: ámbar y más rápido · Familia: verde y calmado ·
    Desconocido o sirena: la capa roja aparece con un fundido, latido rápido y golpe del centro (golpeAlarma) ·
    Apagada o sin señal: quieta. Al ser el mismo elemento entre un estado y otro, los colores se animan solos.
  */
  function heroeCamara(enlace) {
    const sir = sirenaCamara();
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
      titulo = cam.conexion ? 'Cámara apagada' : 'Buscando la cámara…';
      centro = cam.conexion ? 'wifiOff' : 'camara';
      texto = cam.conexion ? 'La PC que mira la cámara no está conectada. Enciéndela y abre «Vigilar_Casa».'
        : 'Conectando con la PC de la casa…';
    } else if (sirenaSonando()) {
      clase = 'alarma';
      centro = 'volumen';
      titulo = '¡Sirena sonando!';
      texto = 'No reconoció a nadie de la familia.';
    } else if (alertaActiva()) {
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
      const faltan = Math.max(0, Math.ceil(hasta - Date.now() / 1000));
      texto = hasta
        ? `Muéstrale tu cara a la cámara o usa Face ID: si en <strong data-hasta="${hasta}">${faltan}</strong> s no reconoce a nadie de la familia, suena la sirena.`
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
        texto = `La sirena y las alertas vuelven en <strong data-hasta="${reanuda}">${Math.max(0, Math.ceil(reanuda - Date.now() / 1000))}</strong> s, si no aparece nadie.`;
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
      texto = sir && sir !== 'apagada' && cam.ajustes.sirena
        ? `Si ve a alguien, pita y espera ${graciaSirena()} s a reconocer una cara de la familia.`
        : 'Te avisa si ve a alguien que no es de la familia.';
    }
    // Pastilla: de noche, que está en visión nocturna; si no, cuándo vio a alguien por última vez
    const noche = !!(cam.estado && cam.estado.noche) && camaraEnLinea();
    const ultimoEv = cam.historial.find((ev) => ev.t);
    const pastillaTexto = noche ? 'Visión nocturna' : ultimoEv ? `Último: ${cuando(ultimoEv.t)}` : (cam.estado && cam.estado.camara) || 'Cámara';
    const pastilla = `<span class="pastilla-vidrio">${icono(noche ? 'info' : ultimoEv ? 'reloj' : 'camara')}<span class="pastilla-texto">${esc(pastillaTexto)}</span></span>`;
    const enLinea = camaraEnLinea();
    const acciones = clase === 'alarma' || clase === 'aviso' ? '' : `<div class="heroe-acciones">
        <button type="button" class="accion" data-accion="ver-foto"${enLinea ? '' : ' disabled'}>
          <span class="accion-circulo">${icono('imagen')}</span><span>Foto de ahora</span></button>
        <a class="accion" href="#familia"><span class="accion-circulo">${icono('usuarios')}</span><span>Familia</span></a>
        <a class="accion" href="#historial"><span class="accion-circulo">${icono('historial')}</span><span>Historial</span></a>
      </div>`;
    return `<section class="heroe heroe--camara${clase ? ' heroe--' + clase : ''}">
      <div class="heroe-arriba">
        ${pastilla}
        <a class="circulo circulo--blanco" href="${alertaActiva() ? '#alerta' : enlace}" aria-label="${alertaActiva() ? 'Ver la alerta' : enlace === '#camara' ? 'Abrir la cámara' : 'Ver el historial'}">${icono('diagonal', 'ic--20')}</a>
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
    const descargar = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = nombre;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      nota('Foto descargada.');
    };
    const archivo = new File([blob], nombre, { type: 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
      navigator.share({ files: [archivo] }).catch((e) => { if (!e || e.name !== 'AbortError') descargar(); });
    } else {
      descargar();
    }
  }

  function pedirFoto() {
    if (!camaraEnLinea() || cam.instantaneaPedida) return;
    cliente.publish(base() + 'camara/cmd', 'instantanea', { qos: 1 });
    cam.instantaneaPedida = Date.now();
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
    return `<div class="acciones">${boton({ accion: 'apagar-sirena', texto: 'Apagar sirena', tipo: 'peligro', ic: 'volumenX', deshabilitado: !camaraEnLinea() })}
      <p class="ayuda">La sirena de la cámara está sonando.</p></div>`;
  }

  function vistaAlerta() {
    const a = cam.alerta;
    const partes = [volverInicio(), botonApagarSirena()];
    // Reconoció a la familia o se desactivó con Face ID: en pausa hasta que no quede nadie a la vista. También si
    // queda guardada una alerta ya cerrada: antes, al reconocerte, la pantalla mostraba esa alerta vieja
    if (!(a && a.estado === 'activa') && (sirenaCamara() === 'familia' || sirenaCamara() === 'silenciada')) {
      const quien = cam.estado && typeof cam.estado.quien === 'string' ? cam.estado.quien : '';
      partes.push(titular(quien ? `Te reconoció: ${esc(quien)}` : 'En pausa', 'Las alertas vuelven cuando no quede nadie a la vista'));
      partes.push(`<div class="principal">${heroeCamara('#camara')}</div>`);
      return partes.join('');
    }
    // Vio a alguien y espera una cara de la familia (todavía sin alerta): cuenta regresiva y Face ID
    if (sirenaCamara() === 'aviso' && !alertaActiva()) {
      // El botón va arriba, antes del radar: hay pocos segundos y tiene que verse sin bajar
      partes.push(titular('¿Eres tú?', 'La cámara vio a alguien'));
      partes.push(`<div class="principal">${botonFaceID()}${heroeCamara('#camara')}</div>`);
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
    const textos = {
      activa: 'La cámara no la reconoce como de la familia. Puede equivocarse: mira la foto antes de llamar.',
      vista: 'Alguien de la familia ya revisó esta alerta.',
      familia: `La cámara lo reconoció${a.via === 'ropa' ? ' por la ropa' : ''}: no hay peligro.`,
    };
    partes.push(titular(tituloAlerta(a), cuando(a.t)));
    partes.push(`<section class="alerta-cabeza alerta-cabeza--${esc(a.estado)}">
      <span class="alerta-icono">${icono(a.estado === 'familia' ? 'escudoCheck' : 'escudoAlerta', 'ic--20')}</span>
      <p class="alerta-texto">${textos[a.estado] || textos.activa}</p>
    </section>`);
    partes.push(botonFaceID());
    if (cam.fotoUrl) {
      partes.push(`<img class="camara-foto" src="${cam.fotoUrl}" alt="Foto de la cámara en el momento de la alerta, con la persona marcada en rojo">`);
      partes.push(boton({ accion: 'guardar-foto-alerta', texto: 'Guardar foto en la galería', tipo: 'suave', ic: 'descargar' }));
    }
    if (a.estado !== 'familia') partes.push(botonesEmergencia());
    const mas = [];
    if (a.estado === 'activa') mas.push(boton({ accion: 'alerta-vista', texto: 'Ya lo revisé, todo bien', tipo: 'suave', ic: 'check' }));
    mas.push(`<a class="enlace" href="#camara">Ver la cámara ${icono('derecha', 'ic--20')}</a>`);
    partes.push(`<section class="grupo">${mas.join('')}</section>`);
    return partes.join('');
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
            ${llego ? 'Llegó por última vez: ' + cuando(llego.t) : 'La cámara todavía no lo ha visto llegar'}</p>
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
        <p class="ayuda-lista">${local || compartida ? '' : 'Todavía no tiene foto: tómale una o elígela de la galería. '}Cuando lo escaneas con este celular, la foto sale sola del escaneo.</p>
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
      : dia >= 10 ? `${dia} muestras · pocas: un escaneo más ayuda`
      : `${dia} ${dia === 1 ? 'muestra' : 'muestras'} · muy pocas: escanéalo otra vez`;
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
            <p class="explica-titulo">¿Para qué escanear otra vez?</p>
            <p class="explica-texto">Cada escaneo <strong>suma</strong> muestras nuevas a las que ya tiene; no borra nada. Conviene si la cámara a veces no lo reconoce, si cambió su aspecto (lentes, barba, corte de pelo, gorra) o para que lo reconozca desde otros ángulos y con otra luz.</p>
          </div>
        </div>
        <button type="button" class="boton boton--suave" data-accion="escanear-otra-vez" data-nombre="${esc(p.nombre)}"${deshabilitado}>${icono('escanear', 'ic--20')}<span>Escanear otra vez</span></button>
        ${noche ? '' : '<p class="ayuda-lista">Para la noche: regístralo con la Tapo a oscuras desde la PC (Menu.bat → Registrar una cara → Tapo → Añadir). Con el celular no se puede, porque de noche la cámara ve con infrarrojo.</p>'}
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
      partes.push(aviso('wifiOff', 'La PC de la cámara no está conectada', 'Para escanear o borrar a alguien, la PC de la casa tiene que estar encendida y vigilando.'));
    }
    const f = cam.familia;
    if (f && f.length) {
      partes.push(`<section class="grupo">
        <div class="lista lista--familia">${f.map(filaFamiliar).join('')}</div>
        <p class="ayuda-lista">Si la cámara no reconoce a alguien, escanéalo otra vez: con lentes, con gorra o con otra luz. De noche la cámara ve en blanco y negro y reconoce peor.</p>
      </section>`);
    } else if (f) {
      partes.push(vacio('usuarios', 'Todavía no hay nadie',
        'Escanea la cara de cada persona de la casa con este celular. Así la cámara sabe quién es de la familia y solo avisa por desconocidos.'));
    }
    partes.push(`<div class="acciones">${boton({ accion: 'agregar-familiar', texto: 'Escanear a un familiar', tipo: 'fuerte', ic: 'escanear', deshabilitado: !camaraEnLinea() })}</div>`);
    partes.push('<p class="pie">Las fotos del escaneo viajan cifradas hasta la PC de tu casa y no se guardan: solo quedan los rasgos de la cara.</p>');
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
     Los de la alarma los firma el ESP32 con su propia clave; los de la cámara, la PC con la suya. Como cada
     suscripción push va atada a una sola clave, los de la cámara usan un segundo service worker (sw-camara.js,
     alcance ./camara/) con su propia suscripción. */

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

  // En cada conexión: si la PC lo olvidó (o es otra PC), lo vuelve a anotar
  function registrarTelefonoCamara(c) {
    if (prefs.modo !== 'real' || !prefs.avisosCamara || !prefs.camSuscripcion || !c || !c.connected) return;
    c.publish(base() + 'camara/push/alta', prefs.camSuscripcion, { qos: 1 });
  }

  function publicarAjustesCamara() {
    if (cliente && cliente.connected) {
      cliente.publish(base() + 'camara/ajustes', JSON.stringify(cam.ajustes), { qos: 1, retain: true });
      return true;
    }
    return false;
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
        <p class="ayuda-lista">Cuando ${usaAlarma() ? 'la alarma suena o ' : ''}la cámara ve a un desconocido, la app te muestra un botón para llamar a cada uno con un toque.${prefs.modo === 'real' ? ' Se comparten con tu familia.' : ''}</p>
      </section>`;
  }

  function textoSirena() {
    if (!cam.ajustes.sirena) return 'Apagada: la cámara solo te avisa al celular.';
    const tapo = (cam.estado && cam.estado.tapo) || '';
    if (tapo === 'contraseña incorrecta') return 'La PC no pudo entrar a la Tapo: revisa la contraseña de la app Tapo en Menu.bat → Configurar cámaras.';
    if (tapo.startsWith('bloqueada')) return 'La Tapo bloqueó el acceso un rato por intentos fallidos. La PC vuelve a intentar sola.';
    if (tapo !== 'conectada') return 'Conectando con la Tapo…';
    if (sirenaSonando()) return '¡Está sonando! Se calla si reconoce a alguien de la familia o con «Apagar sirena».';
    if (sirenaCamara() === 'familia') return 'En pausa: hay alguien de la familia a la vista.';
    return `Pita 1 s al ver a alguien. Si en ${graciaSirena()} s no reconoce una cara de la familia, suena como alarma.`;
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
    const opciones = [
      { valor: 'siempre', titulo: 'Siempre', texto: 'De día y de noche, esté como esté la alarma.' },
      { valor: 'armada', titulo: 'Solo con la alarma armada', texto: 'Desarmada, la cámara lo anota en el historial pero no avisa.' },
    ].map((o) => `
          <label class="fila" for="avisar-${o.valor}">
            <span class="fila-texto"><span class="fila-titulo">${o.titulo}</span><span class="fila-sub">${o.texto}</span></span>
            <input type="radio" class="opcion" name="avisar" id="avisar-${o.valor}" value="${o.valor}"${cam.ajustes.avisar === o.valor ? ' checked' : ''}${deshabilitado}>
          </label>`).join('');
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
          ${filaDispositivo()}
          ${sirenaCamara() !== null ? `<label class="fila" for="swSirenaCamara">
            <span class="fila-icono${sirenaSonando() ? ' fila-icono--peligro' : ''}">${icono('volumen')}</span>
            <span class="fila-texto"><span class="fila-titulo">Sirena de la cámara</span><span class="fila-sub">${textoSirena()}</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swSirenaCamara"${cam.ajustes.sirena ? ' checked' : ''}${deshabilitado}>
          </label>
          <label class="fila" for="swSaludoCamara">
            <span class="fila-icono">${icono('casa')}</span>
            <span class="fila-texto"><span class="fila-titulo">Saludo al reconocer</span><span class="fila-sub">${cam.ajustes.saludo ? 'La bocina dice «<em>nombre</em>, te he reconocido. Bienvenido.»' : 'Apagado: la cámara reconoce en silencio.'}</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swSaludoCamara"${cam.ajustes.saludo ? ' checked' : ''}${deshabilitado}>
          </label>
          <button type="button" class="fila" data-accion="quien-soy">
            <span class="fila-icono">${icono('escanear')}</span>
            <span class="fila-texto"><span class="fila-titulo">Face ID en este teléfono</span><span class="fila-sub">${prefs.quienSoy ? 'De ' + esc(prefs.quienSoy) + ': así sale en el historial' : 'Todavía no se ha usado'}</span></span>
            ${icono('derecha', 'ic--20 fila-flecha')}
          </button>` : ''}
        </div>
        ${usaAlarma() ? `<div class="lista" role="radiogroup" aria-label="Cuándo avisa la cámara">${opciones}
        </div>` : ''}
        <div class="lista">
          <label class="fila" for="swFamiliares">
            <span class="fila-texto"><span class="fila-titulo">Avisar cuando llega alguien de la familia</span><span class="fila-sub">Por ejemplo: «Faby está en casa».</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swFamiliares"${cam.ajustes.familiares ? ' checked' : ''}${deshabilitado}>
          </label>
        </div>
        <p class="ayuda-lista">${ayuda}</p>
      </section>`;
  }

  function hojaContactos() {
    const c = prefs.contactos;
    abrirHoja('Teléfonos de emergencia', `<form class="formulario" id="formContactos" novalidate>
      <p class="hoja-texto">Aparecen como botones para llamar cuando ${usaAlarma() ? 'suena la alarma o ' : ''}la cámara ve a un desconocido.${prefs.modo === 'real' ? ' Toda tu familia los va a ver.' : ''}</p>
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
    abrirHoja('Escanear a un familiar', `<form class="formulario" id="formFamiliar" novalidate>
      <p class="hoja-texto">Con la cámara de este celular. Tarda menos de un minuto: la persona mira al celular y gira la cabeza despacio.</p>
      <div class="campo">
        <label for="inFamiliar">Nombre</label>
        <input id="inFamiliar" name="nombre" maxlength="30" autocomplete="off" autocapitalize="words" aria-describedby="ayFamiliar errFamiliar">
        <p class="campo-ayuda" id="ayFamiliar">Así va a aparecer en los avisos: «Era Faby».</p>
        <p class="campo-error" id="errFamiliar" hidden></p>
      </div>
      <div class="formulario-botones">
        <button type="submit" class="boton boton--fuerte"><span>Empezar a escanear</span><span class="boton-circulo">${icono('escanear', 'ic--20')}</span></button>
      </div>
    </form>`);
  }

  function hojaBorrarFamiliar(id, nombre) {
    abrirHoja(`¿Borrar a ${esc(nombre)}?`, `<div class="formulario">
      <p class="hoja-texto">La cámara ya no lo va a reconocer y va a avisar si lo ve, como con cualquier desconocido. Se puede volver a escanear cuando quieras.</p>
      <div class="formulario-botones">
        <button type="button" class="boton boton--peligro" data-accion="confirmar-borrar" data-id="${esc(id)}" data-nombre="${esc(nombre)}"><span>Borrar a ${esc(nombre)}</span><span class="boton-circulo">${icono('basura', 'ic--20')}</span></button>
        <button type="button" class="boton boton--suave" data-accion="cerrar-hoja">No, dejarlo</button>
      </div>
    </div>`);
  }

  function pararCamara() {
    clearTimeout(camaraTimer);
    camaraTimer = null;
    if (camaraHls) { camaraHls.destroy(); camaraHls = null; }
    camaraEl = null;
  }

  function montarCamara() {
    const v = $('#video');
    if (!v) { pararCamara(); return; }
    if (v === camaraEl) return; // ya está enganchado a este elemento
    pararCamara();
    camaraEl = v;

    const pon = (texto) => { const e = $('#camaraEstado'); if (e) e.textContent = texto; };
    const url = camaraUrl();

    // Safari y iOS reproducen HLS sin librería
    if (v.canPlayType('application/vnd.apple.mpegurl')) {
      v.src = url;
      v.addEventListener('playing', () => pon('En vivo'), { once: true });
      v.play().catch(() => {});
      return;
    }
    if (!window.Hls || !window.Hls.isSupported()) {
      pon('Este navegador no puede reproducir el video');
      return;
    }
    const h = new window.Hls({ lowLatencyMode: true, liveSyncDurationCount: 2 });
    camaraHls = h;
    h.loadSource(url);
    h.attachMedia(v);
    h.on(window.Hls.Events.MANIFEST_PARSED, () => { pon('En vivo'); v.play().catch(() => {}); });
    h.on(window.Hls.Events.ERROR, (_, datos) => {
      if (!datos.fatal) return;
      pon('Sin señal. Reintentando…');
      pararCamara();
      camaraTimer = setTimeout(() => { if (st.vista === 'camara') montarCamara(); }, 3000);
    });
  }

  document.addEventListener('click', (e) => {
    if (!e.target.closest || !e.target.closest('#camaraReconectar')) return;
    pararCamara();
    montarCamara();
  });

  function vistaAlarma() {
    const a = st.alarma;
    const real = prefs.modo === 'real';
    const partes = [volverInicio(), titular('Alarma', textoEstado(a) + (real ? '' : ' · datos de ejemplo'))];

    if (real && st.conexion !== 'en_linea') partes.push(avisoConexion());

    if (a) {
      partes.push(`<div class="principal">${heroe(a)}${acciones(a)}</div>`);
      if (a.estado === 'alarma') partes.push(botonesEmergencia());
    } else if (real) {
      partes.push(vacio('escudo', 'Esperando a tu alarma', 'Cuando la alarma se conecte, aquí vas a ver si está vigilando.'));
    }

    if (a) partes.push(detalles(a));
    partes.push(ultimos());

    return partes.join('');
  }

  function vistaHistorial() {
    const h = todosLosEventos();
    const cabeza = titular('Historial', usaAlarma() ? 'Lo que ha pasado con tu alarma y tu cámara' : 'Lo que ha visto tu cámara');
    if (!h.length) {
      if (!usaAlarma()) {
        return cabeza + vacio('historial', 'Todavía no hay eventos',
          'Cuando la cámara vea a alguien desconocido o llegue alguien de la familia, va a aparecer aquí.');
      }
      const sinAlarma = prefs.modo === 'real' && st.conexion !== 'en_linea';
      return cabeza + vacio('historial', 'Todavía no hay eventos',
        sinAlarma ? 'Cuando la alarma se conecte, aquí vas a ver lo que ha pasado.'
                  : 'Cuando la alarma se arme o detecte movimiento, va a aparecer aquí.');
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

    const pie = prefs.modo === 'demo' ? 'Datos de ejemplo del modo demostración.'
      : usaAlarma() ? 'La alarma guarda sus últimos 15 eventos y la cámara, los últimos 30.'
      : 'La cámara guarda sus últimos 30 eventos.';

    return cabeza + grupos.map((g) => `<section class="grupo">
        <h2 class="rotulo-seccion">${esc(g.dia)}</h2>
        <div class="lista">${g.eventos.map((ev) => filaEvento(ev, false)).join('')}</div>
      </section>`).join('') + `<p class="pie">${pie}</p>`;
  }

  const SENSIBILIDADES = [
    { valor: 'alta', titulo: 'Alta', texto: 'Suena con la primera detección. Puede dar alguna falsa alarma.' },
    { valor: 'normal', titulo: 'Normal (recomendada)', texto: 'Dos detecciones seguidas, o unos segundos de movimiento.' },
    { valor: 'baja', titulo: 'Baja', texto: 'Tres detecciones seguidas. Para lugares con cortinas, sol o mascotas.' },
  ];

  function sensibilidadActual() {
    if (prefs.modo !== 'real') return prefs.sensDemo || 'normal';
    return (st.alarma && st.alarma.sens) || '';
  }

  // «hace 3 min», «hace un momento»…
  function haceTexto(ms) {
    const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    if (s < 10) return 'hace un momento';
    if (s < 60) return `hace ${s} s`;
    if (s < 3600) return `hace ${Math.round(s / 60)} min`;
    if (s < 86400) { const h = Math.round(s / 3600); return `hace ${h} ${h === 1 ? 'hora' : 'horas'}`; }
    const d = Math.round(s / 86400); return `hace ${d} ${d === 1 ? 'día' : 'días'}`;
  }

  // Ajustes → Sensores: si el sensor de calor y el radar están trabajando (se actualiza en vivo)
  function seccionSensores() {
    const a = st.alarma;
    if (prefs.modo !== 'real' || !a || a.pirN == null) return '';
    const fuera = SIN_ALARMA.includes(st.conexion);
    const estado = (vivo, n, ult) => {
      if (fuera) return 'Sin conexión con la alarma: no se puede revisar ahora.';
      if (vivo) return 'Funcionando · está viendo movimiento ahora.';
      if (n > 0) return `Funcionando · detectó ${haceTexto(ult)} · ${n} ${n === 1 ? 'vez' : 'veces'} desde que se encendió.`;
      return `No ha detectado nada desde que se encendió${a.encendida ? ' (' + haceTexto(a.encendida) + ')' : ''}. Pasa frente a él para probarlo.`;
    };
    const fila = (ic, titulo, sub) => `
          <div class="fila">
            <span class="fila-icono">${icono(ic)}</span>
            <span class="fila-texto"><span class="fila-titulo">${titulo}</span><span class="fila-sub">${sub}</span></span>
          </div>`;
    const filas = fila('persona', 'Sensor de calor', estado(a.sensor, a.pirN, a.pirUlt)) +
      (a.radarN != null ? fila('wifi', 'Radar', estado(a.radar, a.radarN, a.radarUlt)) : '');
    return `<section class="grupo">
        <h2 class="rotulo-seccion">Sensores</h2>
        <div class="lista">${filas}
        </div>
        <p class="ayuda-lista">Se actualiza en vivo: pasa frente a la alarma y mira cómo cambia. Si uno nunca detecta nada, revisa sus cables.</p>
      </section>`;
  }

  // Ajustes → Sirena: sonar o quedarse en silencio (solo si la alarma lo informa, 2.6 en adelante)
  function seccionSirena() {
    const a = st.alarma;
    if (prefs.modo !== 'real' || !a || a.conSirena == null) return '';
    const deshabilitado = st.conexion !== 'en_linea' || !!st.pendiente;
    return `<section class="grupo">
        <h2 class="rotulo-seccion">Sirena</h2>
        <div class="lista">
          <label class="fila" for="swSirena">
            <span class="fila-texto"><span class="fila-titulo">Sirena</span><span class="fila-sub">${a.conSirena
              ? 'Suena cuando detecta a alguien.'
              : 'En silencio: si detecta a alguien, la app se pone en rojo y te avisa al celular, pero no suena.'}</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swSirena"${a.conSirena ? ' checked' : ''}${deshabilitado ? ' disabled' : ''}>
          </label>
        </div>
        <p class="ayuda-lista">Apágala si quieres que la alarma te avise sin hacer ruido. Todo lo demás funciona igual. «Probar sirena» suena siempre, para revisar que funciona.</p>
      </section>`;
  }

  function seccionSensor() {
    const real = prefs.modo === 'real';
    const actual = sensibilidadActual();
    if (real && !actual) return ''; // la alarma todavía no la informa (versión vieja o sin conexión)
    const deshabilitado = real && (st.conexion !== 'en_linea' || !!st.pendiente);
    const filas = SENSIBILIDADES.map((s) => `
          <label class="fila" for="sens-${s.valor}">
            <span class="fila-texto"><span class="fila-titulo">${s.titulo}</span><span class="fila-sub">${s.texto}</span></span>
            <input type="radio" class="opcion" name="sens" id="sens-${s.valor}" value="${s.valor}"${actual === s.valor ? ' checked' : ''}${deshabilitado ? ' disabled' : ''}>
          </label>`).join('');
    // Doble confirmación (sensor de calor + radar): solo si la alarma la informa (2.2 en adelante)
    const a = st.alarma;
    const filaDoble = real && a && a.doble != null ? `
        <div class="lista">
          <label class="fila" for="swDoble">
            <span class="fila-texto"><span class="fila-titulo">Doble confirmación</span><span class="fila-sub">${a.radarN
              ? 'Suena solo si el sensor de calor y el radar ven movimiento a la vez.'
              : 'Ojo: el radar no ha detectado nada desde que se encendió la alarma. Revisa que esté conectado o apaga esto.'}</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swDoble"${a.doble ? ' checked' : ''}${deshabilitado ? ' disabled' : ''}>
          </label>
        </div>` : '';
    return `<section class="grupo">
        <h2 class="rotulo-seccion">Sensibilidad del sensor</h2>
        <div class="lista" role="radiogroup" aria-label="Sensibilidad del sensor">${filas}
        </div>${filaDoble}
        <p class="ayuda-lista">Si a veces no te detecta, súbela. Si da falsas alarmas, bájala. También ayuda que el sensor vea pasar a la gente de lado, no de frente.</p>
      </section>`;
  }

  function vistaAjustes() {
    const real = prefs.modo === 'real';
    const a = st.alarma;
    const telegram = !a ? 'Se sabrá cuando la alarma se conecte' : a.telegram ? 'Activado en la alarma' : 'Sin configurar';
    const subAvisos = !real
      ? 'En la demostración, solo con la app abierta'
      : prefs.avisos ? 'Te llegan aunque la app esté cerrada' : 'Para enterarte aunque la app esté cerrada';
    const conPush = real && prefs.avisos;
    const telefonos = a && a.avisos ? `La alarma avisa a ${a.avisos} ${a.avisos === 1 ? 'teléfono' : 'teléfonos'}. ` : '';
    const ayudaAvisos = conPush
      ? `${telefonos}${textoUltimoAviso(a)}`
      : 'Actívalos para que te llegue una notificación cuando la alarma detecte a alguien.';

    const conAlarma = usaAlarma();
    const seccionAvisosAlarma = `
      <section class="grupo">
        <h2 class="rotulo-seccion">Avisos de la alarma</h2>
        <div class="lista">
          <label class="fila" for="swAvisos">
            <span class="fila-icono">${icono('campana')}</span>
            <span class="fila-texto"><span class="fila-titulo">Avisos en este teléfono</span><span class="fila-sub">${subAvisos}</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swAvisos"${prefs.avisos ? ' checked' : ''}>
          </label>
          <div class="fila">
            <span class="fila-icono">${icono('enviar')}</span>
            <span class="fila-texto"><span class="fila-titulo">Avisos por Telegram</span><span class="fila-sub">${telegram}</span></span>
          </div>
        </div>
        ${ayudaAvisos ? `<p class="ayuda-lista">${ayudaAvisos}</p>` : ''}
        ${conPush ? boton({ accion: 'aviso-prueba', texto: 'Mandarme un aviso de prueba', tipo: 'suave', ic: 'campana', deshabilitado: !!st.pendiente }) : ''}
      </section>`;

    // Con cuentas (cuentas.js): quién entró, Face ID para entrar, invitar a la familia y, para el admin, el panel
    const info = cuentas ? cuentas.info() : null;
    const filaCuenta = (accion, ic, tituloFila, sub) => `<button type="button" class="fila" data-accion="${accion}">
            <span class="fila-icono">${icono(ic)}</span>
            <span class="fila-texto"><span class="fila-titulo">${tituloFila}</span>${sub ? `<span class="fila-sub">${sub}</span>` : ''}</span>
            ${icono('derecha', 'ic--20 fila-flecha')}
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
          ${info.esAdmin ? filaCuenta('cuenta-admin', 'usuarios', 'Administración', 'Casas, cámaras, invitaciones y pagos') : ''}
          ${filaCuenta('cuenta-salir', 'x', 'Cerrar sesión', '')}
        </div>
      </section>` : '';

    return `
      ${titular('Ajustes', conAlarma ? 'Tu alarma, tu cámara y este teléfono' : 'Tu cámara y este teléfono')}
      ${seccionCuenta}

      <section class="grupo">
        <h2 class="rotulo-seccion">Tu casa</h2>
        <div class="lista">
          <button type="button" class="fila" data-accion="nombre">
            <span class="fila-icono">${icono('casa')}</span>
            <span class="fila-texto"><span class="fila-titulo">Nombre</span><span class="fila-sub">${esc(prefs.nombre)}</span></span>
            ${icono('derecha', 'ic--20 fila-flecha')}
          </button>
          ${cuentas ? '' : `<button type="button" class="fila" data-accion="conectar">
            <span class="fila-icono">${icono(real ? 'wifi' : 'escudo')}</span>
            <span class="fila-texto"><span class="fila-titulo">Conexión</span><span class="fila-sub">${real ? 'Código ' + esc(prefs.codigo) : 'Modo demostración'}</span></span>
            ${icono('derecha', 'ic--20 fila-flecha')}
          </button>`}
          <label class="fila" for="swAlarma">
            <span class="fila-icono">${icono('escudo')}</span>
            <span class="fila-texto"><span class="fila-titulo">Alarma BloK</span><span class="fila-sub">${conAlarma ? 'Se muestra junto con la cámara' : 'Apagada: la app muestra solo la cámara'}</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swAlarma"${conAlarma ? ' checked' : ''}>
          </label>
          ${conAlarma && real && a && a.fw ? `<div class="fila">
            <span class="fila-icono">${icono('descargar')}</span>
            <span class="fila-texto"><span class="fila-titulo">Programa de la alarma</span><span class="fila-sub">Versión ${esc(a.fw)}${textoActualizacion(a) ? ' · ' + textoActualizacion(a) : ''}</span></span>
          </div>` : ''}
        </div>
        ${conAlarma && real && a && a.fw && st.conexion === 'en_linea'
          ? boton({ cmd: 'actualizar', texto: 'Buscar actualización', tipo: 'suave', ic: 'descargar',
                    deshabilitado: !!st.pendiente || (a.ota || '').startsWith('descargando') })
          : ''}
      </section>

      ${seccionCamara()}

      ${seccionEmergencias()}

      ${conAlarma ? seccionAvisosAlarma + seccionSirena() + seccionSensores() + seccionSensor() : ''}

      <section class="grupo">
        <h2 class="rotulo-seccion">Pantalla</h2>
        <div class="lista">
          <label class="fila" for="swLetra">
            <span class="fila-icono">${icono('letra')}</span>
            <span class="fila-texto"><span class="fila-titulo">Letra más grande</span><span class="fila-sub">Agranda toda la app en este teléfono</span></span>
            <input type="checkbox" role="switch" class="interruptor" id="swLetra"${prefs.letraGrande ? ' checked' : ''}>
          </label>
        </div>
      </section>

      ${real ? '' : `<section class="grupo">${boton({ accion: 'reiniciar-demo', texto: 'Reiniciar la demostración', tipo: 'suave', ic: 'reiniciar' })}</section>`}

      <p class="pie">BloK · versión ${VERSION} · prototipo</p>`;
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
    abrirHoja('Nombre de la alarma', `<form class="formulario" id="formNombre" novalidate>
      <div class="campo">
        <label for="inNombre">Nombre</label>
        <input id="inNombre" name="nombre" maxlength="24" autocomplete="off" value="${esc(prefs.nombre)}" aria-describedby="ayNombre errNombre">
        <p class="campo-ayuda" id="ayNombre">Por ejemplo: Casa, Tienda, Bodega.</p>
        <p class="campo-error" id="errNombre" hidden></p>
      </div>
      <div class="formulario-botones">
        <button type="submit" class="boton boton--fuerte"><span>Guardar nombre</span><span class="boton-circulo">${icono('adelante', 'ic--20')}</span></button>
      </div>
    </form>`);
  }

  function hojaConexion() {
    const real = prefs.modo === 'real';
    abrirHoja('Conectar BloK', `<form class="formulario" id="formConexion" novalidate>
      <p class="hoja-texto">Escribe el código y la contraseña de BloK${usaAlarma() ? ' (los de tu alarma)' : ''}. Son los mismos para toda tu familia y para la PC de la cámara.</p>
      <div class="campo">
        <label for="inCodigo">Código de la alarma</label>
        <input id="inCodigo" name="codigo" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false"
               placeholder="casa-4q8z2w" value="${esc(prefs.codigo)}" aria-describedby="ayCodigo errCodigo">
        <p class="campo-ayuda" id="ayCodigo">Letras minúsculas, números y guiones. Mínimo 6.</p>
        <p class="campo-error" id="errCodigo" hidden></p>
      </div>
      <div class="campo">
        <label for="inClave">Contraseña de la alarma</label>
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
        ${real ? '<button type="button" class="boton boton--suave" data-accion="usar-demo">Usar el modo demostración</button>' : ''}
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

  function chipDe() {
    if (prefs.modo === 'real' && !usaAlarma()) { // solo cámara: el estado que importa es el de la cámara
      if (st.conexion === 'sin_servidor') return ['punto--aviso', 'Sin internet'];
      if (st.conexion === 'sin_permiso') return ['punto--aviso', 'Revisa la contraseña'];
      if (!conectadoAlServidor()) return ['punto--cargando', 'Conectando…'];
      if (sirenaSonando()) return ['punto--peligro', '¡Sirena!'];
      if (alertaActiva()) return ['punto--peligro', '¡Desconocido!'];
      if (cam.conexion === 'en_linea') return ['punto--ok', 'Cámara en línea'];
      return cam.conexion ? ['punto--aviso', 'Cámara apagada'] : ['punto--cargando', 'Buscando la cámara…'];
    }
    switch (st.conexion) {
      case 'demo': return ['punto--accion', 'Demostración'];
      case 'en_linea': return ['punto--ok', 'En línea'];
      case 'alarma_fuera': return ['punto--aviso', 'Sin conexión'];
      case 'sin_servidor': return ['punto--aviso', 'Sin internet'];
      case 'sin_permiso': return ['punto--aviso', 'Revisa la contraseña'];
      case 'reconectando':
      case 'esperando': return ['punto--cargando', st.alarma ? 'Actualizando…' : 'Conectando…'];
      default: return ['punto--cargando', 'Conectando…'];
    }
  }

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

  function render() {
    const [clase, texto] = chipDe();
    pintar($('#chip'), `<span class="chip-cuerpo"><span class="punto ${clase}"></span>${texto}</span><span class="sr">. Toca para cambiar la conexión</span>`);

    const sonando = usaAlarma() && !!(st.alarma && st.alarma.estado === 'alarma');
    document.title = sonando ? '¡Alarma! · BloK' : alertaActiva() ? '¡Desconocido! · BloK' : 'BloK';
    $('#insigniaInicio').hidden = !sonando && !alertaActiva();
    const pestana = HIJAS.includes(st.vista) ? 'inicio' : st.vista;
    document.querySelectorAll('.pestana').forEach((p) => {
      if (p.dataset.vista === pestana) p.setAttribute('aria-current', 'page');
      else p.removeAttribute('aria-current');
    });
    $('#indicador').style.transform = `translateX(${VISTAS.indexOf(pestana) * 100}%)`;

    const html =
      st.vista === 'historial' ? vistaHistorial() :
      st.vista === 'ajustes' ? vistaAjustes() :
      st.vista === 'alarma' ? vistaAlarma() :
      st.vista === 'camara' ? vistaCamara() :
      st.vista === 'alerta' ? vistaAlerta() :
      st.vista === 'familia' ? vistaFamilia() :
      st.vista === 'escanear' ? vistaEscanear() :
      st.vista === 'perfil' ? vistaPerfil() :
      st.vista === 'dispositivo' ? vistaDispositivo() :
      st.vista === 'zona' ? vistaZona() :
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
    if (st.vista === 'camara' && videoEnCasa()) montarCamara();
    else pararCamara();
    if (st.vista === 'escanear') montarEscaner();
    else if (escaneando()) cancelarEscaneo(); // salió de la pantalla a medio escanear: no se guarda nada
  }

  /*
    Pasar de una pantalla a otra, como en iOS (skill «apple-design»): entrar a una pantalla más adentro la trae
    desde la derecha; volver, desde la izquierda. Las pestañas de abajo cambian al instante (como en iOS).
    Mismas curva y duración que el cajón de las hojas (--ease-drawer). Con «reducir movimiento», nada.
  */
  const PROFUNDIDAD = { inicio: 0, historial: 0, ajustes: 0, alarma: 1, camara: 1, alerta: 1, familia: 1, escanear: 2, perfil: 2, dispositivo: 2, zona: 3 };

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

  // Cada número nuevo de la cuenta regresiva entra desde abajo
  function actualizarCuentas() {
    const s = String(segundosRestantes(st.alarma));
    document.querySelectorAll('[data-cuenta]').forEach((el) => {
      if (el.textContent === s) return;
      el.textContent = s;
      if (!menosMovimiento.matches && el.animate) {
        el.animate(
          [{ opacity: 0.3, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' }],
          { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
        );
      }
    });
  }

  // Al entrar en alarma, el centro del radar da un golpe: el cambio de estado no pasa desapercibido
  function golpeAlarma() {
    const centro = document.querySelector('.heroe .radar-centro');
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
    if (v.startsWith('perfil=')) { // el perfil de alguien de la familia: #perfil=<id>
      st.perfilId = decodeURIComponent(v.slice(7));
      return 'perfil';
    }
    return VISTAS.includes(v) || HIJAS.includes(v) ? v : 'inicio';
  }

  window.addEventListener('hashchange', () => {
    const nueva = vistaDelEnlace();
    const cambio = nueva !== st.vista;
    st.vista = nueva;
    // Al entrar a «Zona de vigilancia»: se parte de la zona guardada y se pide una foto nueva para marcarla encima
    if (cambio && nueva === 'zona') {
      cam.zonaEdicion = null;
      setTimeout(pedirFoto, 0);
    }
    cerrarHoja(true);
    render();
    if (cambio) window.scrollTo(0, 0);
  });

  /* ---------- Toques, formularios e interruptores ---------- */

  document.addEventListener('click', (e) => {
    const lienzo = e.target.closest('#zonaLienzo');
    if (lienzo) {
      tocarZona(e, lienzo);
      return;
    }
    const el = e.target.closest('[data-cmd], [data-accion]');
    if (!el || el.disabled) return;
    if (prefs.modo === 'demo') sonido.asegurar(); // el navegador solo deja sonar después de un toque

    if (el.dataset.cmd) {
      enviar(el.dataset.cmd);
      return;
    }

    switch (el.dataset.accion) {
      case 'simular':
        demo.mover();
        break;
      case 'aviso-prueba':
        marcarPrueba().then(() => {
          enviar('aviso-prueba');
          nota('Pedido enviado. Cierra la app: en unos segundos te llega el aviso.');
        });
        break;
      case 'conectar':
        if (cuentas) { location.hash = '#ajustes'; break; }
        hojaConexion();
        break;
      case 'cuenta-admin':
        cuentas.abrirAdmin();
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
      case 'nombre':
        hojaNombre();
        break;
      case 'cerrar-hoja':
        cerrarHoja();
        break;
      case 'usar-demo':
        prefs.modo = 'demo';
        guardarPrefs();
        cerrarHoja();
        conectar();
        nota('Modo demostración activado.');
        break;
      case 'reiniciar-demo':
        sonido.detener();
        demo.reiniciar();
        demo.publicar();
        nota('La demostración volvió a empezar.');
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
      case 'apagar-sirena':
        if (cliente && cliente.connected) {
          cliente.publish(base() + 'camara/cmd', 'sirena:apagar', { qos: 1 });
          nota('Apagando la sirena…');
        } else {
          nota('Sin conexión con la PC de la cámara. Inténtalo otra vez.', 'error');
        }
        break;
      case 'alerta-vista':
        if (cam.alerta && cliente && cliente.connected) {
          cliente.publish(base() + 'camara/cmd', 'vista:' + cam.alerta.id, { qos: 1 });
          nota('Listo: la alerta queda como revisada para toda la familia.');
        } else {
          nota('Sin conexión con la PC de la cámara. Inténtalo otra vez.', 'error');
        }
        break;
      case 'instantanea':
        pedirFoto();
        break;
      case 'guardar-foto-alerta':
        guardarFoto(cam.fotoBlob, nombreFoto('alerta', cam.alerta && cam.alerta.t));
        break;
      case 'guardar-foto-ahora':
        guardarFoto(cam.instantaneaBlob, nombreFoto('camara'));
        break;
      case 'ver-foto': // desde la tarjeta de Inicio: abre la cámara y pide la foto
        if (location.hash !== '#camara') location.hash = '#camara';
        pedirFoto();
        break;
      case 'agregar-familiar': {
        const motivo = porQueNoSePuedeEscanear();
        if (motivo) nota(motivo, 'error');
        else hojaFamiliar();
        break;
      }
      case 'escanear-otra-vez':
        empezarEscaneo(el.dataset.nombre, false);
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
      case 'zona-guardar':
        if (cam.zonaEdicion && cam.zonaEdicion.puntos.length >= 3) guardarZona(true);
        break;
      case 'zona-quitar':
        guardarZona(false);
        break;
      case 'zona-deshacer':
        if (cam.zonaEdicion) cam.zonaEdicion.puntos.pop();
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
      volver de otra app o después de usar el teclado, y la barra de pestañas
      queda flotando a media pantalla. Por eso, sin teclado, la barra se pega
      al borde de abajo de lo que se ve (--desfase-abajo). Y si la pantalla
      quedó encogida, se le obliga a medirse de nuevo (curarPantalla).
  */
  const instalada = navigator.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches;
  const altoMaximo = new Map(); // ancho de la pantalla → alto más grande visto sin teclado
  let ultimaCura = 0;
  let curasSeguidas = 0;
  let desfaseAbajo = 0;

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
    const y = window.scrollY;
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
    window.scrollTo(0, y);
    if (hoja) hoja.scrollTop = yHoja;
  }

  function ajustarPantalla() {
    const vv = window.visualViewport;
    const raiz = document.documentElement;
    const tecleando = escribiendo();
    const sinZoom = !vv || Math.abs(vv.scale - 1) < 0.01;

    if (instalada && !tecleando && sinZoom) {
      const ancho = window.innerWidth;
      const maximo = Math.max(altoMaximo.get(ancho) || 0, window.innerHeight);
      altoMaximo.set(ancho, maximo);
      if (window.innerHeight >= maximo - 4) {
        curasSeguidas = 0;
      } else if (curasSeguidas < 3 && Date.now() - ultimaCura > 500) {
        curasSeguidas++;
        ultimaCura = Date.now();
        curarPantalla();
      }
    }
    if (!vv) return;

    const alto = window.innerHeight;
    const teclado = Math.max(0, Math.round(alto - vv.height - vv.offsetTop));
    // Mientras la página rebota al final del scroll, no se mueve la barra
    const y = window.scrollY;
    const rebotando = y < 0 || y + alto > document.documentElement.scrollHeight + 1;
    if (tecleando || !sinZoom) {
      desfaseAbajo = 0;
    } else if (!rebotando) {
      const d = Math.round(vv.offsetTop + vv.height - alto);
      desfaseAbajo = Math.abs(d) < 2 ? 0 : d;
    }
    raiz.style.setProperty('--teclado', `${teclado}px`);
    raiz.style.setProperty('--alto-visible', `${Math.round(vv.height)}px`);
    raiz.style.setProperty('--desfase-abajo', `${desfaseAbajo}px`);
    raiz.style.setProperty('--desfase-arriba', `${sinZoom ? Math.max(0, Math.round(vv.offsetTop)) : 0}px`);
    raiz.toggleAttribute('data-teclado', teclado > 0);
  }

  // Al volver a la app el iPhone tarda un poco en acomodarse: se mide varias veces
  let reajustes = [];
  function reajustarPronto() {
    reajustes.forEach(clearTimeout);
    reajustes = [0, 150, 400, 1000].map((ms) => setTimeout(ajustarPantalla, ms));
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', ajustarPantalla);
    window.visualViewport.addEventListener('scroll', ajustarPantalla);
  }
  window.addEventListener('resize', reajustarPronto);
  window.addEventListener('orientationchange', reajustarPronto);
  window.addEventListener('pageshow', reajustarPronto);
  window.addEventListener('focus', reajustarPronto);
  document.addEventListener('focusout', reajustarPronto);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') reajustarPronto();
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
      const nombre = input.value.trim();
      if (!nombre) {
        marcarError(input, 'errNombre', 'Escribe un nombre para la alarma.');
        input.focus();
        return;
      }
      prefs.nombre = nombre;
      guardarPrefs();
      cerrarHoja();
      render();
      nota('Nombre guardado.');
    }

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
        marcarError(inClave, 'errClave', 'Escribe la contraseña de la alarma.');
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
      empezarEscaneo(ya ? ya.nombre : nombre, false); // si ya existe, se le añaden muestras
    }
  });

  document.addEventListener('change', async (e) => {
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
    if (e.target.id === 'swLetra') {
      prefs.letraGrande = e.target.checked;
      guardarPrefs();
      aplicarLetra();
      return;
    }

    if (e.target.id === 'swSirena') {
      enviar('sirena:' + (e.target.checked ? '1' : '0'));
      nota(e.target.checked ? 'Sirena activada: va a sonar si detecta a alguien.' : 'Sirena en silencio: solo te va a avisar al celular.');
      return;
    }

    if (e.target.id === 'swDoble') {
      enviar('doble:' + (e.target.checked ? '1' : '0'));
      nota(e.target.checked ? 'Doble confirmación activada: suena con el sensor de calor y el radar.' : 'Doble confirmación apagada: suena solo con el sensor de calor.');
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
    const AJUSTE_SW = { swPrivacidad: 'privacidad', swVoltear: 'voltear', swLed: 'led' };
    if (AJUSTE_SW[e.target.id]) {
      enviarAjusteCamara(AJUSTE_SW[e.target.id], e.target.checked);
      return;
    }
    if (e.target.name === 'vision') {
      enviarAjusteCamara('vision', e.target.value);
      return;
    }

    if (e.target.id === 'swAlarma') {
      prefs.conAlarma = e.target.checked;
      // Sin alarma no existe «solo con la alarma armada»: la cámara pasa a avisar siempre
      if (!prefs.conAlarma && cam.ajustes.avisar === 'armada') {
        cam.ajustes.avisar = 'siempre';
        publicarAjustesCamara();
      }
      guardarPrefs();
      conectar(); // se vuelve a suscribir con o sin los temas de la alarma
      nota(prefs.conAlarma ? 'Alarma activada: aparece junto con la cámara.' : 'Listo: la app muestra solo la cámara.');
      return;
    }

    if (e.target.name === 'avisar' || e.target.id === 'swFamiliares' || e.target.id === 'swSirenaCamara' || e.target.id === 'swSaludoCamara') {
      if (e.target.name === 'avisar') cam.ajustes.avisar = e.target.value;
      else if (e.target.id === 'swSirenaCamara') cam.ajustes.sirena = e.target.checked;
      else if (e.target.id === 'swSaludoCamara') cam.ajustes.saludo = e.target.checked;
      else cam.ajustes.familiares = e.target.checked;
      if (!publicarAjustesCamara()) nota('Sin conexión: no se pudo guardar. Inténtalo otra vez.', 'error');
      else if (e.target.id === 'swSirenaCamara') nota(e.target.checked ? 'Sirena activada.' : 'Sirena apagada: la cámara solo te avisa al celular.');
      else if (e.target.id === 'swSaludoCamara') nota(e.target.checked ? 'Listo: la cámara te va a saludar al reconocerte.' : 'Saludo apagado: la cámara reconoce en silencio.');
      else nota(e.target.name === 'avisar'
        ? (e.target.value === 'armada' ? 'La cámara va a avisar solo con la alarma armada.' : 'La cámara va a avisar siempre.')
        : (e.target.checked ? 'Te va a avisar cuando llegue alguien de la familia.' : 'Ya no avisa cuando llega alguien de la familia.'));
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
      if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
        e.target.checked = false;
        nota(esIOS()
          ? 'En iPhone, primero agrega la app a la pantalla de inicio. Después activa los avisos desde ahí.'
          : 'Este navegador no permite avisos.', 'error');
        return;
      }
      let permiso = Notification.permission;
      if (permiso === 'default') {
        try { permiso = await Notification.requestPermission(); } catch (err) { permiso = 'denied'; }
      }
      if (permiso !== 'granted') {
        e.target.checked = false;
        nota('El teléfono no dio permiso para avisos. Puedes activarlo en los ajustes del teléfono.', 'error');
        return;
      }
      try {
        prefs.avisosCamara = true;
        await suscribirAvisosCamara();
        nota('Listo: la cámara te va a avisar aunque la app esté cerrada.');
      } catch (err) {
        prefs.avisosCamara = false;
        nota('No se pudieron activar los avisos de la cámara en este teléfono. Inténtalo otra vez.', 'error');
      }
      guardarPrefs();
      render();
      return;
    }

    if (e.target.name === 'sens') {
      const valor = e.target.value;
      if (prefs.modo !== 'real') {
        prefs.sensDemo = valor;
        guardarPrefs();
        render();
      } else {
        enviar('sens:' + valor);
      }
      nota(`Sensibilidad: ${valor}.`);
      return;
    }

    if (e.target.id !== 'swAvisos') return;

    if (!e.target.checked) {
      await desactivarAvisos();
      prefs.avisos = false;
      guardarPrefs();
      render();
      return;
    }

    const puedePush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    if (!puedePush) {
      e.target.checked = false;
      nota(esIOS()
        ? 'En iPhone, primero agrega la app a la pantalla de inicio. Después activa los avisos desde ahí.'
        : 'Este navegador no permite avisos.', 'error');
      return;
    }

    let permiso = Notification.permission;
    if (permiso === 'default') {
      try { permiso = await Notification.requestPermission(); } catch (err) { permiso = 'denied'; }
    }
    if (permiso !== 'granted') {
      prefs.avisos = false;
      guardarPrefs();
      nota('El teléfono no dio permiso para avisos. Puedes activarlo en los ajustes del teléfono.', 'error');
      render();
      return;
    }

    prefs.avisos = true;
    if (prefs.modo === 'real') {
      try {
        await suscribirAvisos();
        nota('Listo: te avisaremos aunque la app esté cerrada.');
      } catch (err) {
        prefs.avisos = false;
        nota('No se pudieron activar los avisos en este teléfono. Inténtalo otra vez.', 'error');
      }
    } else {
      nota('Listo. En la demostración los avisos llegan solo con la app abierta.');
    }
    guardarPrefs();
    render();
  });

  /*
    Al volver a la app: si estuvo fuera más de un momento, el teléfono ya cortó
    la conexión aunque la app no lo sepa. Se reconecta de una vez, sin borrar
    lo que se ve ni la orden que esté esperando.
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
  demo.reiniciar();
  st.vista = vistaDelEnlace();
  if (cuentas) {
    // En Firebase Hosting se entra con una cuenta (cuentas.js) y la conexión de la casa sale de ahí: nadie escribe
    // códigos ni contraseñas. Mientras tanto, la app no se conecta con lo que haya quedado guardado.
    prefs.modo = 'demo';
    cuentas.iniciar({
      ui: { icono, esc, boton, titular, nota },
      alEntrar: (casa) => {
        Object.assign(prefs, { modo: 'real', servidor: casa.mqtt.servidor || SERVIDOR_POR_DEFECTO, codigo: casa.mqtt.codigo,
                               clave: casa.mqtt.clave, nombre: casa.nombre, conAlarma: casa.conAlarma });
        guardarPrefs();
        conectar();
        render();
      },
      alSalir: () => {
        desconectar();
        Object.assign(prefs, { modo: 'demo', codigo: '', clave: '' });
        guardarPrefs();
        cam = camaraVacia();
        conectar();
        render();
      },
    });
  }
  conectar();

  setInterval(() => {
    if (prefs.modo === 'demo') demo.tick();
    actualizarCuentas();
    // La cuenta regresiva del aviso de la cámara (cuántos segundos quedan para mostrar la cara o usar Face ID)
    document.querySelectorAll('[data-hasta]').forEach((el) => {
      const s = String(Math.max(0, Math.ceil(Number(el.dataset.hasta) - Date.now() / 1000)));
      if (el.textContent !== s) el.textContent = s;
    });
  }, 500);

  const origenSeguro = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && origenSeguro) {
    // Si se instala una versión nueva con la app abierta, se recarga una vez para usarla ya (si no, hacía falta
    // cerrarla y abrirla). No la primera vez que se instala, ni a mitad de un escaneo.
    const teniaVersion = !!navigator.serviceWorker.controller;
    let recargando = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!teniaVersion || recargando || escaneando()) return;
      recargando = true;
      location.reload();
    });
    navigator.serviceWorker.register('sw.js').catch(() => { /* sin modo sin conexión */ });
    // Buscar versión nueva cada vez que se vuelve a la app (no solo al abrirla de cero): en iPhone, volver desde otra
    // app no la busca y el usuario seguía viendo una versión vieja. Si hay, se instala y la página se recarga sola.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      navigator.serviceWorker.getRegistration().then((r) => r && r.update()).catch(() => { /* sin internet */ });
    });

    // Avisos ya activados (o activados en una versión anterior): se asegura la
    // suscripción push. Con el permiso ya dado no hace falta tocar nada.
    if (prefs.modo === 'real' && prefs.avisos && 'PushManager' in window &&
        'Notification' in window && Notification.permission === 'granted') {
      suscribirAvisos().catch(() => { /* se reintenta la próxima vez que se abra */ });
    }
    // Los avisos de la cámara se renuevan cuando la PC manda su clave (tema camara/vapid, en recibirCamara)

    // Tocar un aviso de la cámara con la app ya abierta: el service worker pide ir a la alerta
    navigator.serviceWorker.addEventListener('message', (e) => {
      const ir = e.data && e.data.ir;
      if (typeof ir === 'string' && (VISTAS.includes(ir) || HIJAS.includes(ir))) location.hash = '#' + ir;
    });
    if (navigator.serviceWorker.startMessages) navigator.serviceWorker.startMessages();
  }
})();
