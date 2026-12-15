/*
  BloK · Administración: página propia del administrador (blok-seguridad.firebaseapp.com/admin/), aparte de la app
  de los clientes. Solo entra la cuenta del administrador: las reglas de Firestore solo le dejan leer config/admin y
  ver todas las casas (firebase/firestore.rules.plantilla, en el repositorio de la PC). Cualquier otra cuenta ve
  «Esta cuenta no tiene acceso» y nada más.

  Casas (cliente, mensualidad, día de cobro y estado del pago), pagos, cámaras, quién está en la app e invitaciones.
  Contratos y recibos (pedido del usuario, 2026-12-15): cada casa saca su contrato de servicio + comodato y cada pago su
  recibo, listos para imprimir (documentos.js los arma). Los números (contrato 0001…, recibo 0001…) y los datos del
  proveedor van en usuarios/{uid del admin}.documentos: las reglas no dejan al panel escribir en config/.
  Mismo dominio que la app (así el inicio con Google funciona bien en el iPhone); con su propio ícono si se agrega a
  la pantalla de inicio (admin/manifest.webmanifest).
*/
(() => {
  'use strict';

  // Datos públicos del proyecto (los mismos de cuentas.js; lo que protege los datos son las reglas)
  const CONFIG = {
      "apiKey": "AIzaSyAWVmxzfOKU_zlfIqqZax_qtYJD9lctbOk",
      "authDomain": "blok-seguridad.firebaseapp.com",
      "projectId": "blok-seguridad",
      "storageBucket": "blok-seguridad.firebasestorage.app",
      "messagingSenderId": "711663318226",
      "appId": "1:711663318226:web:7efbf80019ac31962ca90b"
  };
  const METODOS = ['Efectivo', 'Transferencia', 'Tigo Money', 'Otro'];
  const HOST_APP = 'blok-seguridad.firebaseapp.com';
  const INVITACION_DIAS = 7;
  // Los planes (pedido del usuario, 2026-12-14): cuántas cámaras da cada uno. La PC usa los mismos
  // (camaras_panel.PLANES): no agrega más cámaras de las del plan. Una casa de antes, sin plan elegido, no tiene
  // límite. Sin grabación de todo el día: el usuario la quitó el mismo día («me va a matar el disco duro y ya graba lo
  // importante»); los videos de la alarma siguen igual en todos los planes.
  const PLANES = {
    basico: { nombre: 'Básico', camaras: 1 },
    plus: { nombre: 'Plus', camaras: 2 },
    pro: { nombre: 'Pro', camaras: 3 },
  };
  // Instalación del plan de 1 cámara (la landing: «+ L 700 de instalación, una sola vez»; en los otros va incluida)
  const INSTALACION = 700;
  const CONCEPTOS = {
    mensualidad: 'Mensualidad',
    instalacion: 'Instalación',
    ambos: 'Mensualidad e instalación',
    otro: 'Otro',
  };
  const planDe = (c) => (c && c.plan && PLANES[c.plan.tipo] ? c.plan.tipo : '');
  const textoPlan = (t) => `${PLANES[t].nombre} · ${PLANES[t].camaras} ${PLANES[t].camaras === 1 ? 'cámara' : 'cámaras'}`;

  let auth = null;
  let db = null;
  let usuario = null;
  let capa = null;
  let admin = { casas: [], casa: null, pagos: [], camaras: [], invitaciones: [], pila: [], perfil: null };
  let conCorreo = false;  // la pantalla de entrada muestra también el formulario con correo

  /* ---------- Piezas de dibujo (las mismas de la app) ---------- */

  const I = {
    escudo: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
    casa: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    usuarios: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    camara: '<path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    basura: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    enviar: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
    reloj: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    wifi: '<path d="M12 20h.01"/><path d="M2 8.82a15 15 0 0 1 20 0"/><path d="M5 12.859a10 10 0 0 1 14 0"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/>',
    letra: '<path d="M12 4v16"/><path d="M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2"/><path d="M9 20h6"/>',
    derecha: '<path d="m9 18 6-6-6-6"/>',
    adelante: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    reiniciar: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    doc: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
    imprimir: '<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
    escanear: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01"/><path d="M15 9h.01"/>',
  };

  function icono(nombre, clase) {
    return `<svg class="ic${clase ? ' ' + clase : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${I[nombre] || I.info}</svg>`;
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function titular(titulo, sub) {
    return `<section class="titular"><h1 class="titular-texto">${esc(titulo)}</h1>${sub ? `<p class="titular-sub">${sub}</p>` : ''}</section>`;
  }
  let notaTimer = 0;
  function nota(texto, tipo) {
    const el = document.getElementById('nota');
    el.textContent = texto;
    el.className = 'nota' + (tipo === 'error' ? ' nota--error' : '');
    el.dataset.visible = '';
    clearTimeout(notaTimer);
    notaTimer = setTimeout(() => { delete el.dataset.visible; }, tipo === 'error' ? 6000 : 3500);
  }
  const ui = { icono, esc, titular, nota };

  const $c = (sel) => capa.querySelector(sel);
  const ahora = () => new Date();
  const periodo = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre',
                 'noviembre', 'diciembre'];
  const nombreMes = (p) => { const [a, m] = p.split('-').map(Number); return `${MESES[m - 1]} ${a}`; };
  const lempiras = (n) => `L ${Number(n || 0).toLocaleString('es-HN', { maximumFractionDigits: 2 })}`;
  const fechaCorta = (ts) => {
    const d = ts && ts.toDate ? ts.toDate() : ts instanceof Date ? ts : null;
    return d ? d.toLocaleDateString('es-HN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  };
  const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  function codigoAzar(n = 8) {
    const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  // sin 0/O ni 1/I: se dictan por teléfono sin confusión
    const b = crypto.getRandomValues(new Uint8Array(n));
    return Array.from(b, (x) => letras[x % letras.length]).join('');
  }

  function mensajeError(e) {
    const c = (e && e.code) || '';
    return ({
      'auth/invalid-email': 'Ese correo no es válido.',
      'auth/invalid-credential': 'El correo o la contraseña no son correctos.',
      'auth/invalid-login-credentials': 'El correo o la contraseña no son correctos.',
      'auth/too-many-requests': 'Demasiados intentos. Espera un momento y vuelve a probar.',
      'auth/network-request-failed': 'Sin conexión a internet. Revisa tu conexión y vuelve a probar.',
      'auth/popup-closed-by-user': 'Se cerró la ventana de Google antes de terminar.',
      'auth/cancelled-popup-request': 'Se cerró la ventana de Google antes de terminar.',
      'permission-denied': 'No tienes permiso para esto.',
      'unavailable': 'Sin conexión con el servidor. Revisa tu internet y vuelve a probar.',
    })[c] || (e && e.message ? e.message : 'Algo falló. Vuelve a probar.');
  }

  /* ---------- Animaciones (las de la app: entrada escalonada y deslizar al ir y volver) ---------- */

  const menosMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)');
  let profundidad = null;  // 0 casas · 1 una casa · 2 formulario o invitación; -1 cargando o entrar

  function mostrar(html, prof = 0) {
    const primera = profundidad === null;
    capa.innerHTML = `<div class="cuentas-dentro">${html}</div>`;
    const dentro = capa.firstElementChild;
    capa.scrollTop = 0;
    window.scrollTo(0, 0);
    if (primera || (profundidad < 0 && prof >= 0)) {
      dentro.classList.add('entrada');  // estilos.css: los bloques entran escalonados (solo al abrir)
      setTimeout(() => dentro.classList.remove('entrada'), 700);
    } else if (prof !== profundidad && dentro.animate) {
      if (menosMovimiento.matches) {
        dentro.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease' });
      } else {
        const desde = prof > profundidad ? 32 : -32;  // más adentro: desde la derecha; volver: desde la izquierda
        dentro.animate([{ opacity: 0, transform: `translateX(${desde}px)` }, { opacity: 1, transform: 'translateX(0)' }],
          { duration: 340, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
      }
    } else if (dentro.animate) {
      dentro.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease' });
    }
    profundidad = prof;
    document.body.classList.toggle('con-doc', !!capa.querySelector('.doc'));
    const foco = capa.querySelector('[autofocus]');
    if (foco && !matchMedia('(pointer: coarse)').matches) foco.focus();
  }

  const marca = () => `<div class="cuentas-marca" aria-hidden="true">${icono('escudo')}</div>`;
  const error = (id) => `<p class="campo-error" id="${id}" hidden></p>`;
  function ponerError(id, texto) {
    const el = $c('#' + id);
    if (!el) { nota(texto, 'error'); return; }
    el.textContent = texto;
    el.hidden = !texto;
  }
  function ocupado(form, si) {
    form.querySelectorAll('button, input, select, textarea').forEach((x) => { x.disabled = si; });
  }
  const btn = (c, texto, tipo, ic, extra = '') => tipo === 'fuerte'
    ? `<button type="button" class="boton boton--fuerte" data-c="${c}"${extra}><span>${texto}</span><span class="boton-circulo">${icono(ic || 'adelante', 'ic--20')}</span></button>`
    : `<button type="button" class="boton boton--${tipo || 'suave'}" data-c="${c}"${extra}>${ic ? icono(ic, 'ic--20') : ''}<span>${texto}</span></button>`;
  const enviarBtn = (texto, ic) => `<button type="submit" class="boton boton--fuerte"><span>${texto}</span><span class="boton-circulo">${icono(ic || 'adelante', 'ic--20')}</span></button>`;
  const volver = (c = 'atras', texto = 'Volver') => `<button type="button" class="volver" data-c="${c}">${icono('derecha')}<span>${texto}</span></button>`;
  const campo = (id, etiqueta, attrs = '', ayuda = '') => `<div class="campo">
      <label for="${id}">${etiqueta}</label>
      <input id="${id}" name="${id}" ${attrs}>
      ${ayuda ? `<p class="campo-ayuda">${ayuda}</p>` : ''}
    </div>`;
  const G_LOGO = '<svg class="cuentas-google-g" viewBox="0 0 48 48" aria-hidden="true" focusable="false">'
    + '<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>'
    + '<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>'
    + '<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>'
    + '<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>'
    + '</svg>';

  /* ---------- Entrar (solo el administrador) ---------- */

  // El logo animado de cuentas.js (un trazo verde recorre el borde del escudo)
  function pantallaCargando(texto) {
    mostrar(`<div class="cuentas-centro">
        <div class="cuentas-escudo cuentas-escudo--cargando" aria-hidden="true"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="cuentas-escudo-base" d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" pathLength="100"/><path class="cuentas-escudo-trazo" d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" pathLength="100"/><path class="cuentas-escudo-check" d="m9 12 2 2 4-4" pathLength="100"/></svg></div>
        <p class="cuentas-nombre-marca">BloK</p>
        <p class="cuentas-cargando" role="status">${esc(texto || 'Abriendo la administración…')}</p>
      </div>`, -1);
  }

  function pantallaEntrar(aviso) {
    mostrar(`${marca()}${titular('Administración de BloK', 'Solo para la cuenta del administrador.')}
      ${aviso ? `<p class="cuentas-aviso">${esc(aviso)}</p>` : ''}
      <button type="button" class="boton cuentas-google" data-c="google">${G_LOGO}<span>Continuar con Google</span></button>
      ${conCorreo ? `<p class="cuentas-o"><span>o con tu correo</span></p>
      <form class="formulario" data-form="entrar" novalidate>
        ${campo('cCorreo', 'Correo', 'type="email" autocomplete="email" inputmode="email" required')}
        ${campo('cClave', 'Contraseña', 'type="password" autocomplete="current-password" required')}
        ${error('errEntrar')}
        <div class="formulario-botones">${enviarBtn('Entrar')}</div>
      </form>` : btn('con-correo', 'Entrar con correo', 'suave')}
      ${error('errGoogle')}`, -1);
  }

  async function entrarConGoogle() {
    const prov = new firebase.auth.GoogleAuthProvider();
    prov.setCustomParameters({ prompt: 'select_account' });
    try {
      if (standalone()) { await auth.signInWithRedirect(prov); return; }
      await auth.signInWithPopup(prov);
    } catch (e) {
      if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(e.code)) {
        await auth.signInWithRedirect(prov);
        return;
      }
      ponerError('errGoogle', mensajeError(e));
    }
  }

  async function alEntrar(u) {
    usuario = u;
    pantallaCargando('Revisando la cuenta…');
    let esAdmin = false;
    try {
      esAdmin = (await db.doc('config/admin').get()).exists;
    } catch (e) {
      esAdmin = false;  // las reglas solo dejan leerlo al administrador
    }
    if (!esAdmin) {
      mostrar(`${marca()}${titular('Esta cuenta no tiene acceso', esc(u.email || ''))}
        <p class="ayuda-lista">La administración es solo para la cuenta del administrador.</p>
        ${btn('salir', 'Cerrar sesión', 'fuerte', 'x')}`, -1);
      return;
    }
    await abrirAdmin();
  }

  /* ---------- Panel de administración ---------- */

  function estadoPago(c) {
    const monto = c.plan && Number(c.plan.monto);
    if (!monto) return { texto: 'Sin mensualidad', tono: '' };
    const hoy = ahora();
    if ((c.ultimoPeriodoPagado || '') >= periodo(hoy)) return { texto: 'Al día', tono: 'ok' };
    const dia = Math.min(Math.max(Number(c.plan.dia) || 1, 1), 28);
    const vence = new Date(hoy.getFullYear(), hoy.getMonth(), dia, 23, 59);
    if (hoy <= vence) return { texto: `Vence el ${dia}`, tono: 'aviso' };
    const dias = Math.floor((hoy - vence) / 864e5) + 1;
    return { texto: `Atrasada ${dias} ${dias === 1 ? 'día' : 'días'}`, tono: 'peligro' };
  }

  async function cargarCasas() {
    const [snap, lote] = await Promise.all([db.collection('casas').get(), db.doc('config/lote').get().catch(() => null)]);
    admin.casas = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es'));
    admin.lote = lote && lote.exists ? lote.data() : null;
  }

  // Los datos del proveedor y los últimos números de contrato y recibo: en el perfil del admin (usuarios/{uid})
  async function cargarPerfil() {
    const s = await db.doc('usuarios/' + usuario.uid).get().catch(() => null);
    admin.perfil = s && s.exists ? { existe: true, ...(s.data().documentos || {}) } : { existe: false };
  }
  const proveedor = () => (admin.perfil && admin.perfil.proveedor) || {};

  // Cómo va el alta automática de una casa (la hace la PC: aprovisionar.py; escribe casas/{id}.alta)
  function textoAlta(c) {
    const a = c.alta || {};
    if (a.estado === 'vigilando') return '';
    if (a.estado === 'falta_camara') return 'Falta su cámara';
    if (a.estado === 'esperando') return 'Esperando conexión';
    return 'La PC le asigna la conexión';
  }

  async function abrirAdmin() {
    admin.pila = [];
    dejarDeEscucharCamaras();
    if (profundidad === null || profundidad < 0) pantallaCargando('Abriendo la administración…');  // navegando: la pantalla de ahora se queda hasta que llegan los datos
    try {
      await Promise.all([cargarCasas(), cargarPerfil()]);
      pantallaAdmin();
    } catch (e) {
      mostrar(`${marca()}${titular('No se pudo abrir', esc(mensajeError(e)))}${btn('admin-inicio', 'Volver a probar', 'fuerte', 'reiniciar')}${btn('salir', 'Cerrar sesión', 'suave')}`, 0);
    }
  }

  function pantallaAdmin() {
    admin.pila = ['inicio'];
    const casas = admin.casas;
    const estados = casas.map(estadoPago);
    const atrasadas = estados.filter((e) => e.tono === 'peligro').length;
    const porVencer = estados.filter((e) => e.tono === 'aviso').length;
    const mensual = casas.reduce((s, c) => s + (Number(c.plan && c.plan.monto) || 0), 0);
    mostrar(`
      ${titular('Administración', `${casas.length} ${casas.length === 1 ? 'casa' : 'casas'} · ${lempiras(mensual)} al mes`)}
      <section class="cuentas-resumen">
        <div class="cuentas-dato"><span class="cuentas-dato-valor">${casas.length}</span><span class="cuentas-dato-rotulo">Casas</span></div>
        <div class="cuentas-dato${porVencer ? ' cuentas-dato--aviso' : ''}"><span class="cuentas-dato-valor">${porVencer}</span><span class="cuentas-dato-rotulo">Por vencer</span></div>
        <div class="cuentas-dato${atrasadas ? ' cuentas-dato--peligro' : ''}"><span class="cuentas-dato-valor">${atrasadas}</span><span class="cuentas-dato-rotulo">Atrasadas</span></div>
      </section>
      ${avisoLote()}
      ${btn('nueva-casa', 'Nueva casa', 'fuerte', 'casa')}
      <section class="grupo">
        <h2 class="rotulo-seccion">Casas</h2>
        ${casas.length ? `<div class="lista">${casas.map((c, i) => `<button type="button" class="fila" data-c="ver-casa" data-id="${esc(c.id)}">
          <span class="fila-icono">${icono('casa')}</span>
          <span class="fila-texto"><span class="fila-titulo">${esc(c.nombre || c.id)}</span>
            <span class="fila-sub">${esc([c.cliente && c.cliente.nombre, planDe(c) ? 'Plan ' + PLANES[planDe(c)].nombre : '', Object.keys(c.miembros || {}).length + ' en la app', textoAlta(c)].filter(Boolean).join(' · '))}</span></span>
          <span class="cuentas-pastilla cuentas-pastilla--${estados[i].tono || 'nada'}">${esc(estados[i].texto)}</span>
          ${icono('derecha', 'ic--20 fila-flecha')}</button>`).join('')}</div>`
        : '<p class="ayuda-lista">Todavía no hay casas. Crea la primera con «Nueva casa».</p>'}
      </section>
      <section class="grupo">
        <h2 class="rotulo-seccion">Contratos y recibos</h2>
        <div class="lista"><button type="button" class="fila" data-c="datos-docs">
          <span class="fila-icono">${icono('doc')}</span>
          <span class="fila-texto"><span class="fila-titulo">Tus datos para contratos y recibos</span>
            <span class="fila-sub">${esc(proveedor().nombre ? [proveedor().nombre, proveedor().telefono].filter(Boolean).join(' · ') : 'Tu nombre, DNI y WhatsApp: salen en cada contrato y recibo')}</span></span>
          ${icono('derecha', 'ic--20 fila-flecha')}</button></div>
        <p class="ayuda-lista">El contrato sale en cada casa y el recibo en cada pago.</p>
      </section>
      <section class="grupo">
        <h2 class="rotulo-seccion">Guías</h2>
        <div class="lista guia-temas"><button type="button" class="fila" data-c="guia-camara" data-desde="admin-inicio">
          <span class="fila-icono">${icono('camara')}</span>
          <span class="fila-texto"><span class="fila-titulo">Cómo agregar una cámara</span>
            <span class="fila-sub">Tapo C310 · paso a paso</span></span>
          ${icono('derecha', 'ic--20 fila-flecha')}</button></div>
      </section>
      ${btn('salir', 'Cerrar sesión', 'suave')}`, 0);
  }

  // Pocas credenciales de conexión en el lote de la PC (credenciales.py): hay que generar otro e importarlo en EMQX
  function avisoLote() {
    const l = admin.lote;
    if (!l || !l.aviso) return '';
    const texto = l.libres
      ? `Quedan ${l.libres} para casas nuevas. Genera otro lote en la PC (Menú → Casas) e impórtalo en EMQX.`
      : 'Las casas nuevas no pueden conectarse hasta que generes otro lote en la PC (Menú → Casas) y lo importes en EMQX.';
    return `<section class="aviso">
        <span class="aviso-icono">${icono('wifi', 'ic--20')}</span>
        <div class="aviso-cuerpo"><h2 class="aviso-titulo">${l.libres ? 'Quedan pocas credenciales de conexión' : 'No quedan credenciales de conexión'}</h2>
        <p class="aviso-texto">${esc(texto)}</p></div>
      </section>`;
  }

  async function abrirCasa(id) {
    if (admin.recibo) { guardarCambiosRecibo(); admin.recibo = null; }
    if (profundidad === null || profundidad < 0) pantallaCargando('Abriendo la casa…');  // navegando: la pantalla de ahora se queda hasta que llegan los datos
    try {
      const ref = db.doc('casas/' + id);
      const [casa, pagos, camaras, invs, mqtt] = await Promise.all([
        ref.get(), ref.collection('pagos').orderBy('fecha', 'desc').limit(24).get(),
        ref.collection('camaras').get(), db.collection('invitaciones').where('casa', '==', id).get(),
        db.doc(`casas/${id}/privado/mqtt`).get(),
      ]);
      if (!casa.exists) { await abrirAdmin(); return; }
      admin.casa = { id, ...casa.data(), mqtt: mqtt.exists ? mqtt.data() : null };
      admin.pagos = pagos.docs.map((d) => ({ id: d.id, ...d.data() }));
      admin.camaras = camaras.docs.map((d) => ({ id: d.id, ...d.data() }));
      admin.invitaciones = invs.docs.map((d) => ({ id: d.id, ...d.data() }))
        .filter((i) => !i.usada_por && i.vence && i.vence.toDate() > ahora());
      pantallaCasa();
      escucharCamaras(id);
    } catch (e) {
      nota(mensajeError(e), 'error');
      await abrirAdmin();
    }
  }

  function pantallaCasa() {
    const c = admin.casa;
    const est = estadoPago(c);
    const miembros = Object.entries(c.miembros || {});
    const info = c.miembrosInfo || {};
    const cliente = c.cliente || {};
    mostrar(`${volver('admin-inicio', 'Casas')}
      ${titular(c.nombre || c.id, esc([cliente.nombre, cliente.telefono].filter(Boolean).join(' · ')) || 'Sin datos del cliente')}

      <section class="grupo">
        <h2 class="rotulo-seccion">Servicio</h2>
        <div class="lista">
          <div class="fila"><span class="fila-icono">${icono('reloj')}</span>
            <span class="fila-texto"><span class="fila-titulo">${c.plan && c.plan.monto ? lempiras(c.plan.monto) + ' al mes' : 'Sin mensualidad'}</span>
            <span class="fila-sub">${c.plan && c.plan.monto ? 'Cobro el día ' + esc(c.plan.dia || 1) : 'Edita la casa para ponerla'}${c.ultimoPeriodoPagado ? ' · pagado hasta ' + nombreMes(c.ultimoPeriodoPagado) : ''}</span></span>
            <span class="cuentas-pastilla cuentas-pastilla--${est.tono || 'nada'}">${esc(est.texto)}</span></div>
          <div class="fila"><span class="fila-icono">${icono('camara')}</span>
            <span class="fila-texto"><span class="fila-titulo">${planDe(c) ? 'Plan ' + esc(textoPlan(planDe(c))) : 'Sin plan elegido'}</span>
            <span class="fila-sub">${planDe(c) ? 'Las cámaras de más no se pueden agregar' : 'Sin límite de cámaras. Elígelo en «Editar la casa».'}</span></span></div>
          ${cliente.direccion ? `<div class="fila"><span class="fila-icono">${icono('casa')}</span><span class="fila-texto"><span class="fila-titulo">Dirección</span><span class="fila-sub">${esc(cliente.direccion)}</span></span></div>` : ''}
          ${cliente.nota ? `<div class="fila"><span class="fila-icono">${icono('info')}</span><span class="fila-texto"><span class="fila-titulo">Nota</span><span class="fila-sub">${esc(cliente.nota)}</span></span></div>` : ''}
          <div class="fila"><span class="fila-icono">${icono('wifi')}</span>
            <span class="fila-texto"><span class="fila-titulo">Conexión</span><span class="fila-sub">${esc([c.mqtt ? 'Código ' + c.mqtt.codigo : '',
              (c.alta && c.alta.texto) || (c.mqtt ? '' : 'La PC le asigna la conexión sola en un minuto (tiene que estar vigilando).')].filter(Boolean).join(' · '))}</span></span></div>
        </div>
        ${btn('nuevo-pago', 'Registrar pago', 'fuerte', 'check')}
        ${btn('editar-casa', 'Editar la casa', 'suave', 'letra')}
      </section>

      <section class="grupo">
        <h2 class="rotulo-seccion">Contrato</h2>
        <div class="lista"><button type="button" class="fila" data-c="ver-contrato">
          <span class="fila-icono">${icono('doc')}</span>
          <span class="fila-texto"><span class="fila-titulo">Contrato y comodato${c.contrato && c.contrato.numero ? ' N.º ' + esc(String(c.contrato.numero).padStart(4, '0')) : ''}</span>
            <span class="fila-sub">${esc(c.contrato && c.contrato.inicio ? 'Instalada el ' + fechaLarga(c.contrato.inicio) + ' · 12 meses' : 'Listo para imprimir con los datos de esta casa')}</span></span>
          ${icono('derecha', 'ic--20 fila-flecha')}</button></div>
      </section>

      <section class="grupo">
        <h2 class="rotulo-seccion">Pagos</h2>
        ${admin.pagos.length ? `<div class="lista">${admin.pagos.map((p) => `<div class="fila">
          <span class="fila-icono">${icono('check')}</span>
          <span class="fila-texto"><span class="fila-titulo">${lempiras(p.monto)} · ${esc(conceptoCorto(p))}</span>
          <span class="fila-sub">${fechaCorta(p.fecha)} · ${esc(p.metodo || '')}${p.nota ? ' · ' + esc(p.nota) : ''}${p.recibo ? ' · recibo ' + esc(String(p.recibo).padStart(4, '0')) : ''}</span></span>
          <button type="button" class="cuentas-quitar" data-c="ver-recibo" data-id="${esc(p.id)}" aria-label="Recibo de este pago">${icono('doc', 'ic--20')}</button>
          <button type="button" class="cuentas-quitar" data-c="borrar-pago" data-id="${esc(p.id)}" aria-label="Borrar este pago">${icono('basura', 'ic--20')}</button></div>`).join('')}</div>`
        : '<p class="ayuda-lista">Todavía no hay pagos registrados.</p>'}
      </section>

      <section class="grupo" id="grupoCamaras">${htmlCamaras()}</section>

      <section class="grupo">
        <h2 class="rotulo-seccion">En la app</h2>
        ${miembros.length ? `<div class="lista">${miembros.map(([uid, rol]) => `<div class="fila">
          <span class="fila-icono">${icono('usuarios')}</span>
          <span class="fila-texto"><span class="fila-titulo">${esc((info[uid] && (info[uid].nombre || info[uid].correo)) || 'Sin nombre')}</span>
          <span class="fila-sub">${esc([rol === 'dueño' ? 'Dueño' : 'Familia', info[uid] && info[uid].correo].filter(Boolean).join(' · '))}</span></span>
          <button type="button" class="cuentas-quitar" data-c="quitar-miembro" data-id="${esc(uid)}" aria-label="Quitar de la casa">${icono('x', 'ic--20')}</button></div>`).join('')}</div>`
        : '<p class="ayuda-lista">Nadie se ha unido todavía. Manda una invitación al dueño.</p>'}
        ${admin.invitaciones.length ? `<p class="ayuda-lista">Invitaciones sin usar: ${admin.invitaciones.map((i) => `<strong>${esc(i.id)}</strong> (${i.rol === 'dueño' ? 'dueño' : 'familia'}, vence ${fechaCorta(i.vence)})`).join(', ')}</p>` : ''}
        ${btn('invitar-dueno', 'Invitar al dueño', 'fuerte', 'enviar')}
        ${btn('invitar-familia', 'Invitar a la familia', 'suave', 'usuarios')}
      </section>

      ${btn('borrar-casa', 'Borrar esta casa', 'peligro', 'basura')}`, 1);
  }

  function pantallaCasaForm(c) {
    const nueva = !c;
    c = c || { plan: { monto: '', dia: 1, tipo: 'basico' }, cliente: {} };
    const cl = c.cliente || {};
    const tipo = planDe(c);
    mostrar(`${volver(nueva ? 'admin-inicio' : 'ver-casa-actual')}
      ${titular(nueva ? 'Nueva casa' : 'Editar la casa', nueva ? 'Los datos del cliente y la mensualidad. La conexión la asigna la PC sola.' : esc(c.nombre || ''))}
      <form class="formulario" data-form="casa" novalidate>
        ${campo('fNombre', 'Nombre de la casa', `maxlength="40" required value="${esc(c.nombre || '')}" autofocus`, 'Como la ve la familia en BloK y en los avisos: «Casa López». Ellos también lo pueden cambiar (Ajustes de la app); el cliente se sigue viendo abajo.')}
        ${campo('fCliente', 'Nombre del cliente', `maxlength="60" value="${esc(cl.nombre || '')}"`)}
        ${campo('fTelefono', 'Teléfono', `type="tel" inputmode="tel" maxlength="20" value="${esc(cl.telefono || '')}"`)}
        ${campo('fDni', 'DNI del cliente', `maxlength="20" inputmode="numeric" value="${esc(cl.dni || '')}"`, 'Para el contrato.')}
        ${campo('fCorreo', 'Correo del cliente', `type="email" inputmode="email" maxlength="80" value="${esc(cl.correo || '')}"`)}
        ${campo('fDireccion', 'Dirección', `maxlength="120" value="${esc(cl.direccion || '')}"`)}
        ${campo('fInicio', 'Fecha de instalación', `type="date" value="${esc((c.contrato && c.contrato.inicio) || '')}"`, 'Ese día empieza el contrato de 12 meses.')}
        <div class="campo"><label for="fPlan">Plan</label>
          <select id="fPlan" name="fPlan">${tipo ? '' : '<option value="" selected>Sin elegir (sin límite de cámaras)</option>'}${Object.keys(PLANES).map((k) => `<option value="${k}"${k === tipo ? ' selected' : ''}>${esc(textoPlan(k))}</option>`).join('')}</select>
          <p class="campo-ayuda">Cuántas cámaras puede tener la casa: las de más no se pueden agregar.</p></div>
        ${campo('fMonto', 'Mensualidad (lempiras)', `type="number" inputmode="decimal" min="0" step="any" value="${esc((c.plan && c.plan.monto) || '')}"`)}
        ${campo('fDia', 'Día de cobro (1 a 28)', `type="number" inputmode="numeric" min="1" max="28" value="${esc((c.plan && c.plan.dia) || 1)}"`)}
        ${campo('fNota', 'Nota', `maxlength="200" value="${esc(cl.nota || '')}"`, 'Por ejemplo: cámara del muro de afuera.')}
        ${error('errCasa')}
        <div class="formulario-botones">${enviarBtn(nueva ? 'Crear la casa' : 'Guardar')}</div>
      </form>`, 2);
  }

  async function guardarCasa(form) {
    const nombre = form.fNombre.value.trim();
    if (!nombre) { ponerError('errCasa', 'Escribe el nombre de la casa.'); return; }
    const dia = Math.min(Math.max(parseInt(form.fDia.value, 10) || 1, 1), 28);
    const monto = Math.max(0, parseFloat(form.fMonto.value) || 0);
    const tipo = PLANES[form.fPlan.value] ? form.fPlan.value : '';
    const nueva = !admin.pila.includes('editar');
    const antes = nueva ? '' : planDe(admin.casa);
    if (!nueva && tipo && tipo !== antes) {
      // Un plan con menos cámaras de las que ya tiene: primero se quita una (la PC nunca deja de vigilar una sola)
      const tiene = admin.camaras.filter((k) => !k.quitar).length;
      if (tiene > PLANES[tipo].camaras) {
        ponerError('errCasa', `Esta casa tiene ${tiene} cámaras y el plan ${PLANES[tipo].nombre} es de ${PLANES[tipo].camaras}. Quita ${tiene - PLANES[tipo].camaras === 1 ? 'una' : tiene - PLANES[tipo].camaras} primero (abajo, en «Cámaras»).`);
        return;
      }
    }
    const datos = {
      nombre,
      cliente: { nombre: form.fCliente.value.trim(), telefono: form.fTelefono.value.trim(), dni: form.fDni.value.trim(),
                 correo: form.fCorreo.value.trim(), direccion: form.fDireccion.value.trim(), nota: form.fNota.value.trim() },
      plan: tipo ? { monto, dia, tipo } : { monto, dia },
    };
    // La fecha de instalación va en contrato (junto a su número, que se pone al sacar el contrato por primera vez)
    const inicio = /^\d{4}-\d{2}-\d{2}$/.test(form.fInicio.value) ? form.fInicio.value : '';
    if (nueva) datos.contrato = { inicio };
    else datos['contrato.inicio'] = inicio;
    // Con otro plan, la PC vuelve a mirar las cámaras de la casa ya (una que esperaba lugar se agrega sola)
    if (!nueva && tipo !== antes) datos.camaras_cambio = firebase.firestore.FieldValue.serverTimestamp();
    ocupado(form, true);
    try {
      const ref = nueva ? db.collection('casas').doc() : db.doc('casas/' + admin.casa.id);
      const lote = db.batch();
      if (nueva) lote.set(ref, { ...datos, miembros: {}, miembrosInfo: {}, creada: firebase.firestore.FieldValue.serverTimestamp() });
      else lote.update(ref, datos);
      await lote.commit();
      nota(nueva ? 'Casa creada.' : 'Cambios guardados.');
      await abrirCasa(ref.id);
    } catch (e) {
      ponerError('errCasa', mensajeError(e));
      ocupado(form, false);
    }
  }

  function pantallaPagoForm() {
    const c = admin.casa;
    const hoy = ahora();
    const sig = c.ultimoPeriodoPagado ? (() => { const [a, m] = c.ultimoPeriodoPagado.split('-').map(Number); return periodo(new Date(a, m, 1)); })() : periodo(hoy);
    mostrar(`${volver('ver-casa-actual')}
      ${titular('Registrar pago', esc(c.nombre || ''))}
      <form class="formulario" data-form="pago" novalidate>
        <div class="campo"><label for="pConcepto">Qué paga</label>
          <select id="pConcepto" name="pConcepto">${Object.entries(CONCEPTOS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select>
          <p class="campo-ayuda">La instalación se cobra en el plan de 1 cámara: ${lempiras(INSTALACION)}, una sola vez.</p></div>
        ${campo('pMonto', 'Monto (lempiras)', `type="number" inputmode="decimal" min="0" step="any" required value="${esc((c.plan && c.plan.monto) || '')}" autofocus`)}
        <div id="pMes">${campo('pPeriodo', 'Mes que paga', `type="month" required value="${sig}"`)}</div>
        ${campo('pFecha', 'Fecha del pago', `type="date" required value="${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}"`)}
        <div class="campo"><label for="pMetodo">Cómo pagó</label>
          <select id="pMetodo" name="pMetodo">${METODOS.map((x) => `<option>${x}</option>`).join('')}</select></div>
        ${campo('pNota', 'Nota', 'maxlength="120"', 'Por ejemplo: número de transferencia.')}
        ${error('errPago')}
        <div class="formulario-botones">${enviarBtn('Guardar y sacar el recibo', 'check')}</div>
      </form>`, 2);
  }

  async function guardarPago(form) {
    const concepto = CONCEPTOS[form.pConcepto.value] ? form.pConcepto.value : 'mensualidad';
    const conMes = concepto === 'mensualidad' || concepto === 'ambos';
    const monto = parseFloat(form.pMonto.value);
    const per = form.pPeriodo.value;
    const fecha = form.pFecha.value ? new Date(form.pFecha.value + 'T12:00:00') : null;
    if (!(monto > 0)) { ponerError('errPago', 'Escribe el monto.'); return; }
    if (conMes && !/^\d{4}-\d{2}$/.test(per)) { ponerError('errPago', 'Elige el mes que paga.'); return; }
    if (!fecha || isNaN(fecha)) { ponerError('errPago', 'Elige la fecha del pago.'); return; }
    ocupado(form, true);
    try {
      const c = admin.casa;
      const ref = db.doc('casas/' + c.id);
      const pagoRef = ref.collection('pagos').doc();
      const perfilRef = db.doc('usuarios/' + usuario.uid);
      // En una transacción: el pago se guarda con el número de recibo que sigue (así nunca se repite)
      await db.runTransaction(async (t) => {
        const perfil = await t.get(perfilRef);
        const casa = await t.get(ref);
        const datos = { monto, concepto, fecha: firebase.firestore.Timestamp.fromDate(fecha), metodo: form.pMetodo.value,
                        nota: form.pNota.value.trim(), registrado: firebase.firestore.FieldValue.serverTimestamp() };
        if (conMes) datos.periodo = per;
        if (perfil.exists) {
          datos.recibo = (((perfil.data().documentos || {}).ultimoRecibo) || 0) + 1;
          t.update(perfilRef, { 'documentos.ultimoRecibo': datos.recibo });
        }
        t.set(pagoRef, datos);
        const ultimo = casa.exists ? casa.data().ultimoPeriodoPagado : '';
        if (conMes && (!ultimo || per > ultimo)) t.update(ref, { ultimoPeriodoPagado: per });
      });
      nota(`Pago de ${lempiras(monto)} guardado.`);
      await abrirCasa(c.id);
      await verRecibo(pagoRef.id);
    } catch (e) {
      ponerError('errPago', mensajeError(e));
      ocupado(form, false);
    }
  }

  // Qué paga, según el concepto: el monto se pone solo y el mes solo se pide si es mensualidad
  function ajustarPago(form) {
    const c = admin.casa;
    const con = form.pConcepto.value;
    const mensual = Number(c.plan && c.plan.monto) || 0;
    form.querySelector('#pMes').hidden = !(con === 'mensualidad' || con === 'ambos');
    const monto = { mensualidad: mensual, instalacion: INSTALACION, ambos: mensual + INSTALACION, otro: 0 }[con];
    form.pMonto.value = monto || '';
  }

  /* ---------- Contratos y recibos (documentos.js los arma; aquí se juntan los datos y se ponen los números) ---------- */

  const fechaLarga = (v) => {
    const d = v && v.toDate ? v.toDate() : v instanceof Date ? v
      : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v + 'T12:00:00') : null;
    return d ? d.toLocaleDateString('es-HN', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  };
  const num4 = (n) => String(n).padStart(4, '0');
  const textoCamaras = (n) => `${n} ${n === 1 ? 'cámara' : 'cámaras'}`;

  function conceptoCorto(p) {
    const mes = p.periodo ? nombreMes(p.periodo) : '';
    if (p.concepto === 'instalacion') return 'Instalación';
    if (p.concepto === 'ambos') return `Instalación y ${mes}`;
    if (p.concepto === 'otro') return p.nota || 'Otro';
    return mes || nombreMes(periodo(p.fecha.toDate()));
  }

  // El número que sigue (contrato o recibo), en una transacción con el perfil del admin. Si el documento ya tiene
  // número, se queda con ese. Sin perfil (el admin nunca entró a la app), sale sin número.
  async function ponerNumero(contador, ref, clave) {
    const perfilRef = db.doc('usuarios/' + usuario.uid);
    const n = await db.runTransaction(async (t) => {
      const perfil = await t.get(perfilRef);
      const doc = await t.get(ref);
      const ya = doc.exists && clave.split('.').reduce((o, k) => (o ? o[k] : undefined), doc.data());
      if (ya) return ya;
      if (!perfil.exists || !doc.exists) return null;
      const sig = (((perfil.data().documentos || {})[contador]) || 0) + 1;
      t.update(perfilRef, { ['documentos.' + contador]: sig });
      t.update(ref, { [clave]: sig });
      return sig;
    });
    if (n && admin.perfil) admin.perfil[contador] = Math.max(admin.perfil[contador] || 0, n);
    return n;
  }

  // Al borrar un pago o una casa, su número se libera si era el último que salió (pedido del usuario, 2026-12-15:
  // «borré un recibo porque estaba mal y aun así me sale como N.º 2»): el contador baja al número más alto que queda
  // y el siguiente vuelve a tomar ese número. Uno borrado de en medio queda como un hueco, así los números nunca se
  // repiten ni se desordenan. Se llama después de borrar (lo borrado ya no cuenta).
  async function liberarNumeros(recibos, contratos) {
    const mayor = (xs) => Math.max(0, ...xs.map(Number).filter((x) => x > 0));
    const recibo = mayor(recibos), contrato = mayor(contratos);
    if (!recibo && !contrato) return;
    const casas = (await db.collection('casas').get()).docs;
    let quedaRecibo = 0, quedaContrato = 0;
    if (recibo) {
      const ultimos = await Promise.all(casas.map((c) => c.ref.collection('pagos').orderBy('recibo', 'desc').limit(1).get()));
      ultimos.forEach((q) => q.docs.forEach((d) => { quedaRecibo = Math.max(quedaRecibo, Number(d.data().recibo) || 0); }));
    }
    casas.forEach((c) => { quedaContrato = Math.max(quedaContrato, Number(((c.data() || {}).contrato || {}).numero) || 0); });
    const perfilRef = db.doc('usuarios/' + usuario.uid);
    const cambios = await db.runTransaction(async (t) => {
      const perfil = await t.get(perfilRef);
      if (!perfil.exists) return {};
      const doc = perfil.data().documentos || {};
      const c = {};
      // Solo si el contador sigue en el número borrado (si mientras tanto salió otro, se deja como está)
      if (recibo && doc.ultimoRecibo === recibo && quedaRecibo < recibo) c.ultimoRecibo = quedaRecibo;
      if (contrato && doc.ultimoContrato === contrato && quedaContrato < contrato) c.ultimoContrato = quedaContrato;
      if (Object.keys(c).length) t.update(perfilRef, Object.fromEntries(Object.entries(c).map(([k, v]) => ['documentos.' + k, v])));
      return c;
    });
    if (admin.perfil) Object.assign(admin.perfil, cambios);
  }

  function datosContrato(c) {
    const pv = proveedor(), cl = c.cliente || {}, ct = c.contrato || {}, tipo = planDe(c);
    return {
      numero: ct.numero, fecha: fechaLarga(ct.inicio), instalacionFecha: fechaLarga(ct.inicio), lugar: pv.ciudad,
      proveedor: { ...pv, juzgados: pv.ciudad },
      cliente: { nombre: cl.nombre, dni: cl.dni, telefono: cl.telefono, correo: cl.correo, direccion: cl.direccion },
      plan: { nombre: tipo ? 'Plan ' + PLANES[tipo].nombre : '', camaras: tipo ? PLANES[tipo].camaras : '',
              monto: c.plan && c.plan.monto, dia: c.plan && c.plan.monto ? c.plan.dia : '',
              instalacion: tipo === 'basico' ? INSTALACION : 0 },
    };
  }

  function proximoPago(c, p) {
    if (!p.periodo || !(p.concepto === undefined || p.concepto === 'mensualidad' || p.concepto === 'ambos')) return '';
    const [a, m] = p.periodo.split('-').map(Number);
    const dia = Math.min(Math.max(Number(c.plan && c.plan.dia) || 1, 1), 28);
    return fechaLarga(new Date(a, m, dia, 12));  // m viene de 1 a 12: new Date(a, m) ya es el mes siguiente
  }

  function datosRecibo(c, p) {
    const pv = proveedor(), cl = c.cliente || {}, tipo = planDe(c);
    const con = p.concepto || 'mensualidad';
    const conceptos = [];
    if (con === 'mensualidad' || con === 'ambos') {
      conceptos.push(`Mensualidad de ${p.periodo ? nombreMes(p.periodo) : ''}`.trim());
      if (tipo) conceptos.push(`Plan ${PLANES[tipo].nombre} (${textoCamaras(PLANES[tipo].camaras)})`);
    }
    if (con === 'instalacion' || con === 'ambos') conceptos.push('Instalación');
    if (con === 'otro') conceptos.push(p.nota || 'Otro');
    return {
      numero: p.recibo, fecha: fechaLarga(p.fecha), monto: p.monto, contrato: c.contrato && c.contrato.numero,
      cliente: { nombre: cl.nombre, dni: cl.dni }, conceptos, metodo: p.metodo, referencia: con === 'otro' ? '' : p.nota,
      proximo: proximoPago(c, p), proveedor: { nombre: pv.nombre, telefono: pv.telefono },
    };
  }

  function pantallaDocumento(titulo, sub, html, faltan) {
    const casa = admin.casa;
    mostrar(`${volver('ver-casa-actual', esc(casa.nombre || 'La casa'))}
      ${titular(titulo, esc(sub))}
      <div class="doc-barra">${btn('imprimir', 'Imprimir o guardar PDF', 'fuerte', 'imprimir')}</div>
      ${faltan.length ? `<p class="ayuda-lista">Sale con una raya para llenarlo a mano: ${esc(faltan.join(', '))}. Lo puedes completar en «Editar la casa» o en «Tus datos para contratos y recibos».</p>` : ''}
      ${!admin.perfil || !admin.perfil.existe ? '<p class="ayuda-lista">Sin número: entra una vez a la app BloK con esta misma cuenta y vuelve a abrirlo.</p>' : ''}
      ${html}`, 2);
  }

  async function verContrato() {
    let c = admin.casa;
    if (!(c.contrato && c.contrato.numero)) {
      const n = await ponerNumero('ultimoContrato', db.doc('casas/' + c.id), 'contrato.numero');
      if (n) c = admin.casa = { ...c, contrato: { ...(c.contrato || {}), numero: n } };
    }
    const d = datosContrato(c), pv = d.proveedor, cl = d.cliente;
    const faltan = [[!pv.nombre, 'tu nombre'], [!pv.dni, 'tu DNI'], [!pv.telefono, 'tu WhatsApp'], [!pv.ciudad, 'la ciudad'],
                    [!cl.nombre, 'el nombre del cliente'], [!cl.dni, 'su DNI'], [!cl.direccion, 'la dirección'],
                    [!(c.contrato && c.contrato.inicio), 'la fecha de instalación'], [!d.plan.monto, 'la mensualidad']]
      .filter(([f]) => f).map(([, t]) => t);
    pantallaDocumento(`Contrato N.º ${d.numero ? num4(d.numero) : '—'}`, 'Servicio y comodato · 5 páginas tamaño carta', window.BlokDocs.contrato(d), faltan);
  }

  /* El recibo (pedido del usuario, 2026-12-15): «Para enviar» es una imagen para mandarla por WhatsApp desde el
     teléfono; «Para imprimir», el original y la copia en una hoja con la línea para cortar. Antes se puede completar o
     corregir (DNI, referencia…): el recibo cambia mientras se escribe y queda así guardado en el pago (reciboDatos). */
  const CAMPOS_RECIBO = [['nombre', 'Recibí de'], ['dni', 'DNI del cliente'], ['contrato', 'Contrato N.º'], ['metodo', 'Forma de pago'],
                         ['referencia', 'Referencia o banco'], ['concepto', 'Por concepto de'], ['proximo', 'Próximo pago']];
  const valoresRecibo = (d) => ({ nombre: d.cliente.nombre || '', dni: d.cliente.dni || '', contrato: d.contrato ? num4(d.contrato) : '',
                                  metodo: d.metodo || '', referencia: d.referencia || '', concepto: (d.conceptos || []).join(' · '),
                                  proximo: d.proximo || '' });
  const conCambios = (base, v) => ({ ...base, cliente: { ...base.cliente, nombre: v.nombre, dni: v.dni }, contrato: v.contrato,
                                     metodo: v.metodo, referencia: v.referencia, conceptos: v.concepto ? [v.concepto] : [], proximo: v.proximo });
  const MODO_RECIBO = 'blok-admin-modo-recibo';
  const modoGuardado = () => { try { return localStorage.getItem(MODO_RECIBO) === 'imprimir' ? 'imprimir' : 'virtual'; } catch (e) { return 'virtual'; } };

  async function verRecibo(id) {
    const c = admin.casa;
    let p = admin.pagos.find((x) => x.id === id);
    if (!p) { nota('No se encontró ese pago.', 'error'); return; }
    if (!p.recibo) {
      const n = await ponerNumero('ultimoRecibo', db.doc(`casas/${c.id}/pagos/${id}`), 'recibo');
      if (n) { p = { ...p, recibo: n }; admin.pagos = admin.pagos.map((x) => (x.id === id ? p : x)); }
    }
    const base = datosRecibo(c, p);
    const valores = { ...valoresRecibo(base), ...(p.reciboDatos || {}) };
    admin.recibo = { id, pago: p, base, valores, d: conCambios(base, valores), modo: modoGuardado(), archivo: null, url: '', cambiado: false };
    pantallaRecibo();
  }

  function pantallaRecibo() {
    const r = admin.recibo, virtual = r.modo === 'virtual', pv = proveedor();
    const faltan = [[!r.valores.nombre, 'el nombre del cliente'], [!pv.nombre, 'tu nombre'], [!pv.telefono, 'tu WhatsApp']]
      .filter(([f]) => f).map(([, t]) => t);
    mostrar(`${volver('ver-casa-actual', esc(admin.casa.nombre || 'La casa'))}
      ${titular(`Recibo N.º ${r.d.numero ? num4(r.d.numero) : '—'}`, esc(`${lempiras(r.pago.monto)} · ${conceptoCorto(r.pago)}`))}
      <div class="segmentos" role="radiogroup" aria-label="Cómo vas a dar el recibo" style="--n: 2">
        <label class="segmento"><input type="radio" name="modoRecibo" value="virtual"${virtual ? ' checked' : ''}><span>Para enviar</span></label>
        <label class="segmento"><input type="radio" name="modoRecibo" value="imprimir"${virtual ? '' : ' checked'}><span>Para imprimir</span></label>
      </div>
      <p class="ayuda-lista">${virtual ? 'Una imagen del recibo para mandarla por WhatsApp u otra app.' : 'El original para el cliente y la copia para ti, en una hoja carta con una línea para cortar.'}</p>
      <details class="recibo-editar"${faltan.length || r.abierto ? ' open' : ''}>
        <summary>${icono('letra', 'ic--20')}<span>Completar o corregir el recibo</span></summary>
        <form class="formulario" data-form="recibo" novalidate>
          ${CAMPOS_RECIBO.map(([k, et]) => campo('r_' + k, et, `maxlength="120" autocomplete="off" data-k="${k}" value="${esc(r.valores[k] || '')}"`)).join('')}
          <p class="campo-ayuda">El recibo cambia mientras escribes y queda así guardado en este pago. El monto es el del pago registrado.</p>
        </form>
      </details>
      ${faltan.length ? `<p class="ayuda-lista">Falta: ${esc(faltan.join(', '))}.${!pv.nombre || !pv.telefono ? ' Tus datos se ponen en «Tus datos para contratos y recibos».' : ''}</p>` : ''}
      ${!admin.perfil || !admin.perfil.existe ? '<p class="ayuda-lista">Sin número: entra una vez a la app BloK con esta misma cuenta y vuelve a abrirlo.</p>' : ''}
      <div id="reciboVista">${virtual ? '<img class="recibo-imagen" alt="El recibo, como imagen para enviar">' : window.BlokDocs.recibo(r.d)}</div>
      <div class="doc-barra doc-barra--fija">${virtual ? btn('compartir-recibo', 'Compartir por WhatsApp u otra app', 'fuerte', 'enviar') : btn('imprimir', 'Imprimir o guardar PDF', 'fuerte', 'imprimir')}</div>`, 2);
    if (virtual) prepararImagen();
  }

  function cambiarRecibo(form) {
    const r = admin.recibo;
    if (!r) return;
    form.querySelectorAll('input[data-k]').forEach((i) => { r.valores[i.dataset.k] = i.value.trim(); });
    r.d = conCambios(r.base, r.valores);
    r.cambiado = true;
    r.abierto = true;
    if (r.modo === 'virtual') prepararImagen();
    else { const v = capa.querySelector('#reciboVista'); if (v) v.innerHTML = window.BlokDocs.recibo(r.d); }
  }

  function cambiarModoRecibo(modo) {
    const r = admin.recibo;
    if (!r) return;
    r.modo = modo === 'imprimir' ? 'imprimir' : 'virtual';
    try { localStorage.setItem(MODO_RECIBO, r.modo); } catch (e) { /* sin almacenamiento: no se recuerda */ }
    pantallaRecibo();
  }

  // La imagen se prepara apenas cambia algo: así «Compartir» la manda al instante (el iPhone solo deja compartir
  // justo después del toque, sin esperas de por medio)
  let imagenTimer = 0, imagenVuelta = 0;
  const nombreArchivo = (r) => `Recibo BloK${r.d.numero ? ' ' + num4(r.d.numero) : ''}.png`;
  function prepararImagen() {
    const r = admin.recibo;
    r.archivo = null;
    clearTimeout(imagenTimer);
    const vuelta = ++imagenVuelta;
    imagenTimer = setTimeout(async () => {
      try {
        const blob = await window.BlokDocs.reciboImagen(r.d);
        if (vuelta !== imagenVuelta || admin.recibo !== r) return;
        if (r.url) URL.revokeObjectURL(r.url);
        r.url = URL.createObjectURL(blob);
        r.archivo = new File([blob], nombreArchivo(r), { type: 'image/png' });
        const img = capa.querySelector('.recibo-imagen');
        if (img) img.src = r.url;
      } catch (e) {
        nota('No se pudo preparar la imagen del recibo.', 'error');
      }
    }, 200);
  }

  async function compartirRecibo() {
    const r = admin.recibo;
    if (!r) return;
    guardarCambiosRecibo();
    if (!r.archivo) {
      const blob = await window.BlokDocs.reciboImagen(r.d);
      r.archivo = new File([blob], nombreArchivo(r), { type: 'image/png' });
      if (!r.url) r.url = URL.createObjectURL(blob);
    }
    if (navigator.canShare && navigator.canShare({ files: [r.archivo] })) {
      try { await navigator.share({ files: [r.archivo] }); } catch (e) {
        if (e && e.name !== 'AbortError') nota('No se pudo compartir. Vuelve a probar.', 'error');
      }
      return;
    }
    // En una computadora sin «Compartir»: se descarga la imagen para adjuntarla en WhatsApp
    const a = document.createElement('a');
    a.href = r.url;
    a.download = r.archivo.name;
    document.body.append(a);
    a.click();
    a.remove();
    nota('Se descargó la imagen del recibo: adjúntala en WhatsApp.');
  }

  // Lo que se completó en el recibo se guarda en el pago (al compartir, imprimir o volver)
  function guardarCambiosRecibo() {
    const r = admin.recibo;
    if (!r || !r.cambiado) return;
    r.cambiado = false;
    const datos = { ...r.valores };
    db.doc(`casas/${admin.casa.id}/pagos/${r.id}`).update({ reciboDatos: datos })
      .then(() => { admin.pagos = admin.pagos.map((x) => (x.id === r.id ? { ...x, reciboDatos: datos } : x)); })
      .catch(() => { r.cambiado = true; });
  }

  function pantallaDatosDocs() {
    const pv = proveedor(), v = pv.valores || {};
    const val = (x) => esc(x || '');
    mostrar(`${volver('admin-inicio', 'Casas')}
      ${titular('Tus datos para contratos y recibos', 'Salen en cada contrato y recibo. Firmas como persona: «BloK» es tu nombre comercial.')}
      ${admin.perfil && !admin.perfil.existe ? '<p class="cuentas-aviso">Primero entra una vez a la app BloK con esta misma cuenta: ahí se guardan estos datos.</p>' : ''}
      <form class="formulario" data-form="docs" novalidate>
        ${campo('dNombre', 'Tu nombre completo', `maxlength="80" required value="${val(pv.nombre)}" autofocus`)}
        ${campo('dDni', 'Tu DNI', `maxlength="20" inputmode="numeric" value="${val(pv.dni)}"`)}
        ${campo('dRtn', 'RTN, si tienes', `maxlength="20" inputmode="numeric" value="${val(pv.rtn)}"`)}
        ${campo('dDireccion', 'Tu dirección', `maxlength="120" value="${val(pv.direccion)}"`)}
        ${campo('dTelefono', 'Tu teléfono y WhatsApp', `type="tel" inputmode="tel" maxlength="20" value="${val(pv.telefono)}"`)}
        ${campo('dHorario', 'Horario de soporte', `maxlength="60" value="${val(pv.horario)}"`, 'Por ejemplo: lunes a sábado, de 8 a. m. a 6 p. m.')}
        ${campo('dCiudad', 'Ciudad', `maxlength="40" value="${val(pv.ciudad)}"`, 'Donde se firman los contratos y, si hay un desacuerdo, la de sus juzgados. Por ejemplo: Tegucigalpa.')}
        ${campo('dVCamara', 'Valor de reposición de una cámara (lempiras)', `type="number" inputmode="decimal" min="0" step="any" value="${val(v.camara)}"`)}
        ${campo('dVRouter', 'Valor de reposición del mini router (lempiras)', `type="number" inputmode="decimal" min="0" step="any" value="${val(v.router)}"`)}
        ${campo('dVAccesorios', 'Valor de reposición de los accesorios (lempiras)', `type="number" inputmode="decimal" min="0" step="any" value="${val(v.accesorios)}"`, 'Solo se cobra si el equipo se pierde, se daña por mal uso o se lo roban (condición 6 del comodato).')}
        ${error('errDocs')}
        <div class="formulario-botones">${enviarBtn('Guardar', 'check')}</div>
      </form>`, 1);
  }

  async function guardarDatosDocs(form) {
    const t = (x) => x.value.trim();
    const n = (x) => { const v = parseFloat(x.value); return v > 0 ? v : 0; };
    if (!t(form.dNombre)) { ponerError('errDocs', 'Escribe tu nombre completo.'); return; }
    const pv = { nombre: t(form.dNombre), dni: t(form.dDni), rtn: t(form.dRtn), direccion: t(form.dDireccion),
                 telefono: t(form.dTelefono), horario: t(form.dHorario), ciudad: t(form.dCiudad),
                 valores: { camara: n(form.dVCamara), router: n(form.dVRouter), accesorios: n(form.dVAccesorios) } };
    ocupado(form, true);
    try {
      await db.doc('usuarios/' + usuario.uid).update({ 'documentos.proveedor': pv });
      admin.perfil = { ...(admin.perfil || {}), existe: true, proveedor: pv };
      nota('Datos guardados.');
      await abrirAdmin();
    } catch (e) {
      ponerError('errDocs', e && e.code === 'not-found' ? 'Primero entra una vez a la app BloK con esta misma cuenta, y vuelve a probar.' : mensajeError(e));
      ocupado(form, false);
    }
  }

  /* ---------- Cámaras: se agregan aquí con su nombre y su IP, y la PC hace lo demás ---------- */
  // El panel escribe nombre, ip, nota y editada (y quitar: true para quitarla). La PC (camaras_panel.py, cada minuto)
  // prueba la cámara con la cuenta BloK guardada en la PC, la anota con su sirena y escribe estado, texto, slot,
  // modelo y mac. Las claves nunca pasan por aquí. En la casa se marca camaras_cambio: así la PC sabe que tiene que
  // leer sus cámaras (leerlas todas cada minuto costaría con muchas casas).
  const ESTADOS_CAMARA = {
    lista: { texto: 'Vigilando', tono: 'ok' },
    esperando: { texto: 'Esperando', tono: 'aviso' },
    error: { texto: 'Revisar', tono: 'peligro' },
    quitando: { texto: 'Quitando', tono: 'nada' },
  };
  const numeroCamara = (k) => (k.slot ? Number(k.slot.slice(4)) || 1 : 999);
  const msCreada = (k) => (k.creada && k.creada.toMillis ? k.creada.toMillis() : Date.now());
  const camarasOrdenadas = () => admin.camaras.slice()
    .sort((a, b) => numeroCamara(a) - numeroCamara(b) || msCreada(a) - msCreada(b));
  const estadoCamara = (k) => ESTADOS_CAMARA[k.quitar ? 'quitando' : k.estado] || ESTADOS_CAMARA.esperando;
  const enLaPc = () => admin.camaras.filter((k) => k.slot && !k.quitar).length;
  // El plan de la casa ya tiene todas sus cámaras (contando las que la PC todavía está agregando)
  const planLleno = () => {
    const t = planDe(admin.casa);
    return t && admin.camaras.filter((k) => !k.quitar).length >= PLANES[t].camaras ? PLANES[t] : null;
  };
  // Lo que escribe la PC: la primera oración dice qué pasa (en la lista); lo demás, qué hacer (en su pantalla)
  function partirTexto(texto) {
    const s = String(texto || '');
    const i = s.indexOf('. ');
    return i < 0 ? [s, ''] : [s.slice(0, i + 1), s.slice(i + 2)];
  }
  const ipValida = (ip) => /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/.test(ip);

  function htmlCamaras() {
    const lista = camarasOrdenadas();
    const varias = enLaPc() > 1;
    return `<h2 class="rotulo-seccion">Cámaras</h2>
      ${lista.length ? `<div class="lista">${lista.map((k) => {
        const e = estadoCamara(k);
        const sub = [k.modelo, k.ip, varias && k.slot ? `Cámara ${numeroCamara(k)}` : '',
                     k.estado !== 'lista' || k.quitar ? partirTexto(k.texto)[0] : ''].filter(Boolean).join(' · ');
        return `<button type="button" class="fila" data-c="ver-camara" data-id="${esc(k.id)}">
          <span class="fila-icono">${icono('camara')}</span>
          <span class="fila-texto"><span class="fila-titulo">${esc(k.nombre || 'Cámara')}</span>
            <span class="fila-sub">${esc(sub)}</span></span>
          <span class="cuentas-pastilla cuentas-pastilla--${e.tono}">${e.texto}</span>
          ${icono('derecha', 'ic--20 fila-flecha')}</button>`;
      }).join('')}</div>`
      : '<p class="ayuda-lista">Todavía no tiene cámaras. Agrégala con su nombre y su IP: la PC hace lo demás.</p>'}
      ${planLleno() ? `<p class="ayuda-lista">El plan ${esc(planLleno().nombre)} es de ${planLleno().camaras} ${planLleno().camaras === 1 ? 'cámara' : 'cámaras'}: para agregar otra, cámbiale el plan en «Editar la casa».</p>`
        : btn('nueva-camara', 'Agregar cámara', 'suave', 'camara')}
      ${enlaceGuia('ver-casa-actual', 'Cómo agregar una cámara, paso a paso')}`;
  }

  /* ---------- Guía: cómo agregar una cámara (pedido del usuario 2026-12-11: «la guía fácil, en mi panel») ---------- */

  const enlaceGuia = (desde, texto) => `<button type="button" class="enlace" data-c="guia-camara" data-desde="${desde}">${texto}</button>`;
  const PROF_GUIA = { 'admin-inicio': 1, 'ver-casa-actual': 2, 'nueva-camara': 3 };

  // Una fila de la guía: el círculo lleva el número del paso o un ícono
  const filaGuia = (marca, titulo, texto) => `<div class="fila">
      <span class="fila-icono">${typeof marca === 'number' ? `<span class="guia-num">${marca}</span>` : icono(marca)}</span>
      <span class="fila-texto"><span class="fila-titulo">${titulo}</span><span class="fila-sub">${texto}</span></span></div>`;

  function pantallaGuiaCamara(desde) {
    if (!PROF_GUIA[desde] || (desde !== 'admin-inicio' && !admin.casa)) desde = 'admin-inicio';
    const casa = desde === 'admin-inicio' ? null : admin.casa;
    mostrar(`${volver(desde)}
      ${titular('Cómo agregar una cámara', 'Tapo C310 · unos 10 minutos')}
      <section class="aviso">
        <span class="aviso-icono">${icono('info', 'ic--20')}</span>
        <div class="aviso-cuerpo"><h2 class="aviso-titulo">No tienes que estar en la PC</h2>
        <p class="aviso-texto">Se hace desde cualquier casa con el celular. La PC solo tiene que estar encendida y vigilando: ella prueba la cámara sola y aquí te dice si quedó.</p></div>
      </section>

      <section class="grupo">
        <h2 class="rotulo-seccion">Antes, ten a mano</h2>
        <div class="lista guia-pasos">
          ${filaGuia('camara', 'La cámara y su cargador', 'Conectada a la corriente donde va a quedar.')}
          ${filaGuia('usuarios', 'Tu celular con la app Tapo', 'Con <strong>tu</strong> cuenta Tapo, la misma de las otras cámaras: la sirena usa la contraseña de esa cuenta.')}
          ${filaGuia('wifi', 'El mini router (Cudy) de esa casa', 'Encendido y con internet. Si la casa es nueva y aún no tiene Cudy, primero se configura el Cudy.')}
          ${filaGuia('escudo', 'La cuenta BloK de las cámaras', 'El usuario y la contraseña de siempre. Ya están guardados en la PC.')}
        </div>
      </section>

      <section class="grupo">
        <h2 class="rotulo-seccion">Paso a paso</h2>
        <div class="lista guia-pasos guia-pasos--numeros">
          ${filaGuia(1, 'Agrégala en la app Tapo', 'Toca <strong>«+»</strong> → Tapo C310 y sigue los pasos. Cuando pida WiFi, elige la del <strong>mini router de esa casa</strong>, no la del cliente.')}
          ${filaGuia(2, 'Apaga la actualización automática', 'En la cámara → Ajustes → <strong>Actualización de firmware</strong>: apaga «Actualización automática». BloK está probado con la versión 1.9.2.')}
          ${filaGuia(3, 'Ponle la cuenta BloK', 'Ajustes → Ajustes avanzados → <strong>Cuenta de la cámara</strong>: el usuario y la contraseña BloK de siempre.')}
          ${filaGuia(4, 'Copia su IP', 'Ajustes → <strong>Información del dispositivo</strong> → Dirección IP. Se ve así: 192.168.10.120.')}
          ${filaGuia(5, 'Déjale esa IP fija en el Cudy', 'Recomendado. Desde el celular, en la WiFi del Cudy y con los datos móviles apagados, abre <strong>http://</strong> y la IP del Cudy (por ejemplo http://192.168.10.1). En <strong>«IP/MAC Binding»</strong>, ata esa IP a la cámara. Si un día cambia, la PC la busca sola por su MAC.')}
          ${filaGuia(6, 'Agrégala aquí, en el panel', 'Abre la casa → <strong>«Agregar cámara»</strong>. Escribe un nombre (Entrada, Sala, Patio…) y la IP. Nada más: la PC hace lo demás.')}
          ${filaGuia(7, 'Espera «Vigilando»', 'En menos de un minuto la PC la prueba. Cuando diga <strong>Vigilando</strong>, ya aparece en la app de la familia con su nombre.')}
        </div>
      </section>

      <section class="grupo">
        <h2 class="rotulo-seccion">Si dice «Revisar»</h2>
        <div class="lista guia-pasos">
          ${filaGuia('wifi', '«No contesta en…»', 'Que esté prendida y en la WiFi del Cudy de esa casa, y que la IP sea la de «Información del dispositivo». La PC vuelve a probar cada minuto.')}
          ${filaGuia('escudo', '«…no acepta la cuenta BloK»', 'Repite el paso 3 y vuelve a guardarla aquí.')}
          ${filaGuia('reloj', '«Falta guardar en la PC la cuenta de las cámaras»', 'Solo la primera vez, en la PC: Menú → Casas → «Cuenta de las cámaras BloK». Después se agrega sola.')}
          ${filaGuia('casa', '«Esa cámara ya está en otra casa»', 'Ya estaba agregada. Para pasarla a esta casa, quítala primero de la otra.')}
          ${filaGuia('info', 'Aviso «Firmware de la cámara sin probar»', 'Trae otra versión: la sirena podría no sonar. Pruébala antes de dejarla en la casa.')}
        </div>
      </section>
      ${casa ? btn('nueva-camara', `Agregar la cámara en ${esc(casa.nombre || 'esta casa')}`, 'fuerte', 'adelante') : ''}`,
    PROF_GUIA[desde]);
  }

  function htmlEstadoCamara(k) {
    const e = estadoCamara(k);
    const datos = [k.modelo, k.firmware ? 'firmware ' + k.firmware : '', k.mac ? 'MAC ' + k.mac.toUpperCase() : '',
                   k.slot ? (k.slot === 'tapo' ? 'Cámara 1 de la casa' : 'Cámara ' + numeroCamara(k)) : '']
      .filter(Boolean).join(' · ');
    const ic = e.tono === 'ok' ? 'check' : e.tono === 'peligro' ? 'info' : 'reloj';
    const [titulo, resto] = partirTexto(k.texto || 'Esperando a la PC…');
    const sub = [resto, datos].filter(Boolean).join(' · ');
    return `<div class="lista"><div class="fila"><span class="fila-icono">${icono(ic)}</span>
        <span class="fila-texto"><span class="fila-titulo">${esc(titulo)}</span>
        ${sub ? `<span class="fila-sub">${esc(sub)}</span>` : ''}</span>
        <span class="cuentas-pastilla cuentas-pastilla--${e.tono}">${e.texto}</span></div></div>`;
  }

  function pantallaCamaraForm(k) {
    const nueva = !k;
    k = k || {};
    // La cámara 1 atiende lo de la casa (familia, avisos): con otras, la PC no la quita (camaras_panel.py)
    const primeraConOtras = k.slot === 'tapo' && enLaPc() > 1;
    mostrar(`${volver('ver-casa-actual')}
      ${titular(nueva ? 'Agregar cámara' : (k.nombre || 'Cámara'), esc(admin.casa.nombre || ''))}
      ${nueva ? `<section class="aviso">
          <span class="aviso-icono">${icono('info', 'ic--20')}</span>
          <div class="aviso-cuerpo"><h2 class="aviso-titulo">Antes, con la app Tapo</h2>
          <p class="aviso-texto">1. Conéctala al WiFi del mini router de esta casa.<br>2. En la cámara → Ajustes → Ajustes avanzados → Cuenta de la cámara, pon la cuenta BloK de siempre.<br>3. Copia su IP: Ajustes → Información del dispositivo.</p>
          ${enlaceGuia('nueva-camara', 'Ver la guía completa')}</div>
        </section>` : `<section class="grupo" id="estadoCamara">${htmlEstadoCamara(k)}</section>`}
      <form class="formulario" data-form="camara" data-id="${esc(k.id || '')}" novalidate>
        ${campo('kNombre', 'Nombre', `maxlength="30" required value="${esc(k.nombre || '')}"${nueva ? ' autofocus' : ''}`, 'Como la va a ver la familia en BloK: Entrada, Sala, Patio… Ellos también lo pueden cambiar en la app.')}
        ${campo('kIp', 'IP en la casa', `maxlength="15" required autocapitalize="off" autocomplete="off" spellcheck="false" inputmode="decimal" value="${esc(k.ip || '')}"`, 'Por ejemplo 192.168.10.120.')}
        ${campo('kNota', 'Nota', `maxlength="120" value="${esc(k.nota || '')}"`, 'Solo para ti: dónde está, qué mira…')}
        ${error('errCamara')}
        <div class="formulario-botones">${enviarBtn(nueva ? 'Agregar' : 'Guardar', 'check')}</div>
      </form>
      ${nueva || k.quitar ? '' : primeraConOtras
        ? '<p class="ayuda-lista">Es la cámara 1 de la casa (atiende a la familia y los avisos): para quitarla, quita primero las otras. Para cambiarla por otra cámara, cámbiale la IP.</p>'
        : btn('quitar-camara', 'Quitar la cámara', 'peligro', 'basura', ` data-id="${esc(k.id)}"`)}`, 2);
  }

  async function guardarCamara(form) {
    const id = form.dataset.id;
    const nombre = form.kNombre.value.trim().replace(/\s+/g, ' ');
    const ip = form.kIp.value.trim();
    if (!nombre) { ponerError('errCamara', 'Escribe un nombre.'); return; }
    if (!ipValida(ip)) { ponerError('errCamara', 'Escribe la IP como 192.168.10.120.'); return; }
    const otra = admin.camaras.find((k) => k.id !== id && !k.quitar && k.ip === ip);
    if (otra) { ponerError('errCamara', `Esa IP ya es de «${otra.nombre}».`); return; }
    ocupado(form, true);
    try {
      const casa = admin.casa;
      const col = db.collection(`casas/${casa.id}/camaras`);
      const ref = id ? col.doc(id) : col.doc();
      const ahoraTs = firebase.firestore.FieldValue.serverTimestamp();
      const datos = { nombre, ip, nota: form.kNota.value.trim(), editada: ahoraTs };
      const antes = id ? admin.camaras.find((k) => k.id === id) : null;
      const lote = db.batch();
      if (!id) lote.set(ref, { ...datos, creada: ahoraTs, estado: 'esperando', texto: 'Esperando a la PC (menos de un minuto)…' });
      else if (antes && antes.ip !== ip) lote.update(ref, { ...datos, estado: 'esperando', texto: 'La PC revisa la IP nueva (menos de un minuto)…' });
      else lote.update(ref, datos);
      lote.update(db.doc('casas/' + casa.id), { camaras_cambio: ahoraTs });
      await lote.commit();
      nota(id ? 'Guardado: la PC lo toma en menos de un minuto.' : 'Cámara agregada: la PC la revisa en menos de un minuto.');
      await abrirCasa(casa.id);
    } catch (e) {
      ponerError('errCamara', mensajeError(e));
      ocupado(form, false);
    }
  }

  async function quitarCamara(id) {
    const k = admin.camaras.find((x) => x.id === id);
    const casa = admin.casa;
    if (!k || !confirm(`¿Quitar «${k.nombre || 'la cámara'}» de ${casa.nombre}? La PC deja de vigilarla y desaparece de la app de la familia.`)) return;
    const ahoraTs = firebase.firestore.FieldValue.serverTimestamp();
    const lote = db.batch();
    lote.update(db.doc(`casas/${casa.id}/camaras/${id}`), { quitar: true, editada: ahoraTs, estado: 'esperando', texto: 'La PC la quita en menos de un minuto…' });
    lote.update(db.doc('casas/' + casa.id), { camaras_cambio: ahoraTs });
    await lote.commit();
    nota('La PC la quita en menos de un minuto.');
    await abrirCasa(casa.id);
  }

  // Mientras se ve la casa (o una cámara), lo que la PC va escribiendo aparece solo
  let escuchaCamaras = null;
  function dejarDeEscucharCamaras() {
    if (escuchaCamaras) { escuchaCamaras(); escuchaCamaras = null; }
  }
  function escucharCamaras(id) {
    dejarDeEscucharCamaras();
    escuchaCamaras = db.collection(`casas/${id}/camaras`).onSnapshot((snap) => {
      if (!admin.casa || admin.casa.id !== id) return;
      admin.camaras = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const grupo = capa.querySelector('#grupoCamaras');
      if (grupo) grupo.innerHTML = htmlCamaras();
      const estado = capa.querySelector('#estadoCamara');
      const form = capa.querySelector('form[data-form="camara"]');
      const k = estado && form && admin.camaras.find((x) => x.id === form.dataset.id);
      if (k) estado.innerHTML = htmlEstadoCamara(k);
    }, () => { /* sin permiso (se cerró la sesión) o sin internet: se vuelve a escuchar al abrir la casa */ });
  }

  async function quitarMiembro(uid) {
    const c = admin.casa;
    const quien = (c.miembrosInfo && c.miembrosInfo[uid] && (c.miembrosInfo[uid].nombre || c.miembrosInfo[uid].correo)) || 'esta persona';
    if (!confirm(`¿Quitar a ${quien} de ${c.nombre}? Ya no va a poder ver la cámara.`)) return;
    const del = firebase.firestore.FieldValue.delete();
    const lote = db.batch();
    lote.update(db.doc('casas/' + c.id), { ['miembros.' + uid]: del, ['miembrosInfo.' + uid]: del });
    lote.update(db.doc('usuarios/' + uid), { ['casas.' + c.id]: del });
    await lote.commit();
    await abrirCasa(c.id);
  }

  async function borrarCasa() {
    const c = admin.casa;
    const escrito = prompt(`Esto borra «${c.nombre}», sus cámaras, pagos y accesos. Para confirmar, escribe BORRAR`);
    if ((escrito || '').trim().toUpperCase() !== 'BORRAR') return;
    const ref = db.doc('casas/' + c.id);
    const lote = db.batch();
    admin.pagos.forEach((p) => lote.delete(ref.collection('pagos').doc(p.id)));
    admin.camaras.forEach((k) => lote.delete(ref.collection('camaras').doc(k.id)));
    admin.invitaciones.forEach((i) => lote.delete(db.doc('invitaciones/' + i.id)));
    Object.keys(c.miembros || {}).forEach((uid) => lote.update(db.doc('usuarios/' + uid), { ['casas.' + c.id]: firebase.firestore.FieldValue.delete() }));
    lote.delete(db.doc(`casas/${c.id}/privado/mqtt`));
    lote.delete(ref);
    await lote.commit();
    await liberarNumeros(admin.pagos.map((p) => p.recibo || 0), [(c.contrato && c.contrato.numero) || 0]).catch(() => null);
    nota('Casa borrada.');
    await abrirAdmin();
  }


  async function invitar(rol) {
    try {
      const casa = admin.casa;
      const codigo = codigoAzar();
      const vence = new Date(Date.now() + INVITACION_DIAS * 864e5);
      await db.doc('invitaciones/' + codigo).set({
        casa: casa.id, casaNombre: casa.nombre, rol, creada_por: usuario.uid,
        creada: firebase.firestore.FieldValue.serverTimestamp(),
        vence: firebase.firestore.Timestamp.fromDate(vence), usada_por: null, usada_en: null,
      });
      const enlace = `https://${HOST_APP}/?invitacion=${codigo}`;
      const texto = `Te invito a BloK (${casa.nombre}). Abre este enlace y entra con tu cuenta: ${enlace}\nCódigo: ${codigo}`;
      mostrar(`${volver('ver-casa-actual', esc(casa.nombre))}${titular('Invitación lista', `Para ${rol === 'dueño' ? 'el dueño' : 'la familia'} de ${esc(casa.nombre)} · vence el ${fechaCorta(vence)}`)}
        <section class="cuentas-codigo" aria-label="Código de invitación"><span>${esc(codigo)}</span></section>
        <p class="ayuda-lista">Sirve una sola vez. Quien la abra entra con su cuenta de Google o su correo y queda unido a la casa.</p>
        ${btn('compartir', 'Compartir por WhatsApp u otra app', 'fuerte', 'enviar', ` data-texto="${esc(texto)}"`)}
        ${btn('copiar', 'Copiar el enlace', 'suave', 'check', ` data-texto="${esc(enlace)}"`)}`, 2);
    } catch (e) {
      nota(mensajeError(e), 'error');
    }
  }

  /* ---------- Acciones ---------- */

  const acciones = {
    google: () => entrarConGoogle(),
    'con-correo': () => { conCorreo = true; pantallaEntrar(); },
    salir: async () => { dejarDeEscucharCamaras(); try { await auth.signOut(); } catch (e) { /* sin internet */ } },
    'admin-inicio': () => abrirAdmin(),
    'nueva-casa': () => { admin.pila = ['inicio', 'nueva']; pantallaCasaForm(null); },
    'ver-casa': (b) => abrirCasa(b.dataset.id),
    'ver-casa-actual': () => { guardarCambiosRecibo(); admin.recibo = null; return abrirCasa(admin.casa.id); },
    'editar-casa': () => { admin.pila = ['inicio', 'casa', 'editar']; pantallaCasaForm(admin.casa); },
    'nuevo-pago': () => pantallaPagoForm(),
    'ver-contrato': () => verContrato(),
    'ver-recibo': (b) => verRecibo(b.dataset.id),
    'datos-docs': () => pantallaDatosDocs(),
    imprimir: () => { if (admin.recibo) guardarCambiosRecibo(); window.print(); },
    'compartir-recibo': () => compartirRecibo(),
    'nueva-camara': () => {
      const lleno = planLleno();
      if (lleno) { nota(`El plan ${lleno.nombre} es de ${lleno.camaras} ${lleno.camaras === 1 ? 'cámara' : 'cámaras'}: cámbiale el plan primero.`, 'error'); return; }
      pantallaCamaraForm(null);
    },
    'guia-camara': (b) => pantallaGuiaCamara(b.dataset.desde),
    'ver-camara': (b) => {
      const k = admin.camaras.find((x) => x.id === b.dataset.id);
      if (k) pantallaCamaraForm(k);
    },
    'quitar-camara': (b) => quitarCamara(b.dataset.id),
    'borrar-pago': async (b) => {
      const pago = admin.pagos.find((p) => p.id === b.dataset.id);
      if (!confirm(pago && pago.recibo ? `¿Borrar este pago y su recibo N.º ${num4(pago.recibo)}?` : '¿Borrar este pago?')) return;
      await db.doc(`casas/${admin.casa.id}/pagos/${b.dataset.id}`).delete();
      const quedan = admin.pagos.filter((p) => p.id !== b.dataset.id).map((p) => p.periodo).filter(Boolean).sort();
      await db.doc('casas/' + admin.casa.id).update({ ultimoPeriodoPagado: quedan.length ? quedan[quedan.length - 1] : firebase.firestore.FieldValue.delete() });
      if (pago && pago.recibo) await liberarNumeros([pago.recibo], []).catch(() => null);  // (el pago ya se borró)
      await abrirCasa(admin.casa.id);
    },
    'quitar-miembro': (b) => quitarMiembro(b.dataset.id).catch((e) => nota(mensajeError(e), 'error')),
    'borrar-casa': () => borrarCasa().catch((e) => nota(mensajeError(e), 'error')),
    'invitar-dueno': () => invitar('dueño'),
    'invitar-familia': () => invitar('familia'),
    compartir: async (b) => {
      const texto = b.dataset.texto;
      if (navigator.share) {
        try { await navigator.share({ text: texto }); } catch (e) { /* cancelado */ }
      } else {
        await navigator.clipboard.writeText(texto).catch(() => {});
        nota('Copiado: pégalo en WhatsApp.');
      }
    },
    copiar: async (b) => {
      await navigator.clipboard.writeText(b.dataset.texto).then(() => nota('Enlace copiado.')).catch(() => nota('No se pudo copiar.', 'error'));
    },
  };

  const formularios = {
    entrar: async (f) => {
      ocupado(f, true);
      try {
        await auth.signInWithEmailAndPassword(f.cCorreo.value.trim(), f.cClave.value);
      } catch (e) {
        ponerError('errEntrar', mensajeError(e));
        ocupado(f, false);
      }
    },
    casa: (f) => guardarCasa(f),
    pago: (f) => guardarPago(f),
    docs: (f) => guardarDatosDocs(f),
    recibo: () => {},  // Enter en un campo del recibo: no hace nada (el recibo ya cambia mientras se escribe)
    camara: (f) => guardarCamara(f),
  };

  /* ---------- Arranque ---------- */

  async function iniciar() {
    capa = document.getElementById('admin');
    capa.addEventListener('click', (e) => {
      const b = e.target.closest('[data-c]');
      if (!b || b.disabled || !acciones[b.dataset.c]) return;
      e.preventDefault();
      Promise.resolve(acciones[b.dataset.c](b)).catch((err) => nota(mensajeError(err), 'error'));
    });
    capa.addEventListener('change', (e) => {
      if (e.target.id === 'pConcepto') ajustarPago(e.target.form);
      if (e.target.name === 'modoRecibo') cambiarModoRecibo(e.target.value);
    });
    capa.addEventListener('input', (e) => {
      const f = e.target.closest('form[data-form="recibo"]');
      if (f) cambiarRecibo(f);
    });
    capa.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target;
      if (formularios[f.dataset.form]) Promise.resolve(formularios[f.dataset.form](f)).catch((err) => nota(mensajeError(err), 'error'));
    });
    pantallaCargando();
    try {
      firebase.initializeApp(CONFIG);
      auth = firebase.auth();
      auth.languageCode = 'es';
      db = firebase.firestore();
      await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
      auth.getRedirectResult().catch((e) => { if (!usuario) pantallaEntrar(mensajeError(e)); });
    } catch (e) {
      mostrar(`${marca()}${titular('No se pudo abrir', 'Revisa tu internet y vuelve a abrir la página.')}`, -1);
      return;
    }
    auth.onAuthStateChanged((u) => {
      if (u) {
        if (!usuario || usuario.uid !== u.uid) alEntrar(u);
      } else {
        usuario = null;
        conCorreo = false;
        pantallaEntrar();
      }
    });
  }

  iniciar();
})();
