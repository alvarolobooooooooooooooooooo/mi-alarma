/*
  BloK · cuentas (Firebase)

  Entrar con Google o con correo, desbloquear con Face ID, unirse a una casa con una invitación y, para el
  administrador, el panel del negocio: casas, cámaras, miembros, invitaciones y pagos.

  Solo se activa en Firebase Hosting (blok-seguridad.firebaseapp.com o .web.app) o, para pruebas, con
  localStorage 'blok:cuentas' = '1'. En GitHub Pages la app sigue como siempre (código y contraseña a mano).

  Datos (Firestore; las reglas están en el repositorio de la PC, firebase/firestore.rules.plantilla):
    usuarios/{uid}             nombre, correo, casas {casa: rol}
    casas/{casa}               nombre, cliente {nombre, telefono, direccion, nota}, plan {monto, dia}, conAlarma,
                               miembros {uid: 'dueño'|'familia'}, miembrosInfo {uid: {nombre, correo}},
                               ultimoPeriodoPagado 'AAAA-MM'
    casas/{casa}/privado/mqtt  servidor, codigo, clave (solo miembros y admin)
    casas/{casa}/camaras/{id}  nombre, modelo, ip, nota
    casas/{casa}/pagos/{id}    monto, fecha, metodo, periodo 'AAAA-MM', nota
    invitaciones/{código}      casa, casaNombre, rol, creada_por, vence, usada_por
    config/admin               solo lo puede leer el administrador: así la app sabe si mostrar el panel
*/
(() => {
  'use strict';

  // Datos públicos del proyecto (van en toda app web con Firebase; lo que protege los datos son las reglas)
  const CONFIG = {
      "apiKey": "AIzaSyAWVmxzfOKU_zlfIqqZax_qtYJD9lctbOk",
      "authDomain": "blok-seguridad.firebaseapp.com",
      "projectId": "blok-seguridad",
      "storageBucket": "blok-seguridad.firebasestorage.app",
      "messagingSenderId": "711663318226",
      "appId": "1:711663318226:web:7efbf80019ac31962ca90b"
  };
  const HOST_APP = 'blok-seguridad.firebaseapp.com';  // el mismo dominio que el inicio de sesión (iPhone lo necesita)
  const DOMINIOS = [HOST_APP, 'blok-seguridad.web.app'];
  const SDK = ['vendor/firebase/firebase-app-compat.js', 'vendor/firebase/firebase-auth-compat.js',
               'vendor/firebase/firebase-firestore-compat.js'];
  const BLOQUEO_TRAS_MS = 5 * 60 * 1000;  // con Face ID: se vuelve a pedir si la app estuvo cerrada más que esto
  const INVITACION_DIAS = 7;
  const METODOS = ['Efectivo', 'Transferencia', 'Tigo Money', 'Otro'];

  const activo = () => DOMINIOS.includes(location.hostname) || localStorage.getItem('blok:cuentas') === '1';

  // .web.app → .firebaseapp.com: la app y el inicio de sesión de Google en el mismo dominio
  if (location.hostname === 'blok-seguridad.web.app') {
    location.replace(`https://${HOST_APP}${location.pathname}${location.search}${location.hash}`);
    return;
  }

  // ?invitacion=CÓDIGO: se recuerda hasta después de entrar (el inicio con Google puede recargar la página)
  (() => {
    const p = new URLSearchParams(location.search);
    const c = (p.get('invitacion') || '').trim().toUpperCase();
    if (c) {
      sessionStorage.setItem('blok:invitacion', c);
      p.delete('invitacion');
      history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : '') + location.hash);
    }
  })();

  let ui = null;         // ayudas de dibujo de la app (icono, esc, boton, titular, nota)
  let cb = null;         // alEntrar(casa), alSalir()
  let auth = null;
  let db = null;
  let usuario = null;    // firebase.User
  let perfil = null;     // usuarios/{uid}
  let esAdmin = false;
  let casaActual = null; // {id, nombre, rol, conAlarma}
  let nombreNuevo = '';  // al crear una cuenta con correo: el nombre va en el perfil desde que se crea
  let desbloqueado = false;
  let ocultaDesde = 0;
  let capa = null;
  let admin = { casas: [], casa: null, pagos: [], camaras: [], invitaciones: [], pila: [] };

  /* ---------- Utilidades ---------- */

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

  function cargarScript(src) {
    return new Promise((ok, mal) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = ok;
      s.onerror = () => mal(new Error('No se pudo cargar ' + src));
      document.head.appendChild(s);
    });
  }

  function codigoAzar(n = 8) {
    const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  // sin 0/O ni 1/I: se dictan por teléfono sin confusión
    const b = crypto.getRandomValues(new Uint8Array(n));
    return Array.from(b, (x) => letras[x % letras.length]).join('');
  }

  const b64u = {
    de: (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
    a: (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0)),
  };

  function mensajeError(e) {
    const c = (e && e.code) || '';
    return ({
      'auth/invalid-email': 'Ese correo no es válido.',
      'auth/user-disabled': 'Esta cuenta está desactivada.',
      'auth/user-not-found': 'No hay una cuenta con ese correo.',
      'auth/wrong-password': 'La contraseña no es correcta.',
      'auth/invalid-credential': 'El correo o la contraseña no son correctos.',
      'auth/invalid-login-credentials': 'El correo o la contraseña no son correctos.',
      'auth/email-already-in-use': 'Ya hay una cuenta con ese correo: entra con él (o con Google, si la creaste así).',
      'auth/weak-password': 'La contraseña es muy corta: usa al menos 6 caracteres.',
      'auth/too-many-requests': 'Demasiados intentos. Espera un momento y vuelve a probar.',
      'auth/network-request-failed': 'Sin conexión a internet. Revisa tu conexión y vuelve a probar.',
      'auth/popup-closed-by-user': 'Se cerró la ventana de Google antes de terminar.',
      'auth/cancelled-popup-request': 'Se cerró la ventana de Google antes de terminar.',
      'auth/account-exists-with-different-credential': 'Ese correo ya tiene una cuenta: entra con la forma que usaste la primera vez.',
      'auth/configuration-not-found': 'El inicio de sesión todavía no está activado en BloK. Avísale al administrador.',
      'auth/operation-not-allowed': 'Esta forma de entrar todavía no está activada en BloK. Avísale al administrador.',
      'permission-denied': 'No tienes permiso para esto.',
      'unavailable': 'Sin conexión con el servidor. Revisa tu internet y vuelve a probar.',
    })[c] || (e && e.message ? e.message : 'Algo falló. Vuelve a probar.');
  }

  /* ---------- Dibujo ---------- */

  function mostrar(html) {
    if (!capa) return;
    capa.hidden = false;
    document.documentElement.classList.add('con-cuentas');
    capa.innerHTML = `<div class="cuentas-dentro">${html}</div>`;
    capa.scrollTop = 0;
    const foco = capa.querySelector('[autofocus]');
    if (foco && !matchMedia('(pointer: coarse)').matches) foco.focus();
  }

  function ocultar() {
    if (!capa) return;
    capa.hidden = true;
    capa.innerHTML = '';
    document.documentElement.classList.remove('con-cuentas');
  }

  // El botón de Google con su logo y sus colores (guía de marca de «Sign in with Google»)
  const G_LOGO = '<svg class="cuentas-google-g" viewBox="0 0 48 48" aria-hidden="true" focusable="false">'
    + '<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>'
    + '<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>'
    + '<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>'
    + '<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>'
    + '</svg>';
  const botonGoogle = () => `<button type="button" class="boton cuentas-google" data-c="google">${G_LOGO}<span>Continuar con Google</span></button>`;

  const marca = () => `<div class="cuentas-marca" aria-hidden="true">${ui.icono('escudo')}</div>`;
  const error = (id) => `<p class="campo-error" id="${id}" hidden></p>`;
  function ponerError(id, texto) {
    const el = $c('#' + id);
    if (!el) { ui.nota(texto, 'error'); return; }
    el.textContent = texto;
    el.hidden = !texto;
  }
  function ocupado(form, si) {
    form.querySelectorAll('button, input, select, textarea').forEach((x) => { x.disabled = si; });
  }
  const btn = (c, texto, tipo, ic, extra = '') => tipo === 'fuerte'
    ? `<button type="button" class="boton boton--fuerte" data-c="${c}"${extra}><span>${texto}</span><span class="boton-circulo">${ui.icono(ic || 'adelante', 'ic--20')}</span></button>`
    : `<button type="button" class="boton boton--${tipo || 'suave'}" data-c="${c}"${extra}>${ic ? ui.icono(ic, 'ic--20') : ''}<span>${texto}</span></button>`;
  const enviarBtn = (texto, ic) => `<button type="submit" class="boton boton--fuerte"><span>${texto}</span><span class="boton-circulo">${ui.icono(ic || 'adelante', 'ic--20')}</span></button>`;
  const volver = (c = 'atras', texto = 'Volver') => `<button type="button" class="volver" data-c="${c}">${ui.icono('derecha')}<span>${texto}</span></button>`;
  const campo = (id, etiqueta, attrs = '', ayuda = '') => `<div class="campo">
      <label for="${id}">${etiqueta}</label>
      <input id="${id}" name="${id}" ${attrs}>
      ${ayuda ? `<p class="campo-ayuda">${ayuda}</p>` : ''}
    </div>`;

  /* ---------- Pantallas: entrar ---------- */

  let modoCorreo = 'entrar';  // entrar · crear · olvide

  function pantallaCargando(texto) {
    mostrar(`${marca()}<p class="cuentas-cargando" role="status">${ui.esc(texto || 'Abriendo BloK…')}</p>`);
  }

  function pantallaEntrar(aviso) {
    const inv = sessionStorage.getItem('blok:invitacion');
    const titulo = modoCorreo === 'crear' ? 'Crea tu cuenta' : modoCorreo === 'olvide' ? 'Recupera tu contraseña' : 'Entra a BloK';
    const sub = inv ? 'Te invitaron a una casa: entra o crea tu cuenta para unirte.'
      : 'Con tu cuenta de Google o con tu correo.';
    const formulario = modoCorreo === 'olvide' ? `
      <form class="formulario" data-form="olvide" novalidate>
        ${campo('cCorreo', 'Correo', 'type="email" autocomplete="email" inputmode="email" required autofocus')}
        ${error('errEntrar')}
        <div class="formulario-botones">${enviarBtn('Mandarme el enlace', 'enviar')}</div>
      </form>
      ${btn('modo-entrar', 'Volver a entrar', 'suave')}` : `
      ${botonGoogle()}
      <p class="cuentas-o"><span>o con tu correo</span></p>
      <form class="formulario" data-form="${modoCorreo}" novalidate>
        ${modoCorreo === 'crear' ? campo('cNombre', 'Tu nombre', 'autocomplete="name" maxlength="40" required') : ''}
        ${campo('cCorreo', 'Correo', 'type="email" autocomplete="email" inputmode="email" required')}
        ${campo('cClave', 'Contraseña', `type="password" autocomplete="${modoCorreo === 'crear' ? 'new-password' : 'current-password'}" minlength="6" required`,
                modoCorreo === 'crear' ? 'Al menos 6 caracteres.' : '')}
        ${error('errEntrar')}
        <div class="formulario-botones">${enviarBtn(modoCorreo === 'crear' ? 'Crear cuenta' : 'Entrar')}</div>
      </form>
      <div class="cuentas-enlaces">
        ${modoCorreo === 'crear' ? btn('modo-entrar', 'Ya tengo cuenta', 'suave') : btn('modo-crear', 'Crear una cuenta', 'suave')}
        ${modoCorreo === 'entrar' ? btn('modo-olvide', 'Olvidé mi contraseña', 'suave') : ''}
      </div>`;
    mostrar(`${marca()}${ui.titular(titulo, sub)}${aviso ? `<p class="cuentas-aviso">${ui.esc(aviso)}</p>` : ''}${formulario}`);
  }

  async function entrarConGoogle() {
    const prov = new firebase.auth.GoogleAuthProvider();
    prov.setCustomParameters({ prompt: 'select_account' });
    try {
      if (standalone()) {
        await auth.signInWithRedirect(prov);  // app instalada: la ventana aparte de Google no vuelve sola
        return;
      }
      await auth.signInWithPopup(prov);
    } catch (e) {
      if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(e.code)) {
        await auth.signInWithRedirect(prov);
        return;
      }
      ponerError('errEntrar', mensajeError(e));
    }
  }

  async function formEntrar(form, modo) {
    const correo = form.cCorreo.value.trim();
    const clave = form.cClave ? form.cClave.value : '';
    if (!correo || !/^\S+@\S+\.\S+$/.test(correo)) { ponerError('errEntrar', 'Escribe tu correo.'); return; }
    ocupado(form, true);
    try {
      if (modo === 'olvide') {
        await auth.sendPasswordResetEmail(correo);
        modoCorreo = 'entrar';
        pantallaEntrar('Te mandamos un correo para crear una contraseña nueva. Revisa también la carpeta de spam.');
        return;
      }
      if (clave.length < 6) { ponerError('errEntrar', 'La contraseña tiene al menos 6 caracteres.'); ocupado(form, false); return; }
      if (modo === 'crear') {
        const nombre = form.cNombre.value.trim();
        if (!nombre) { ponerError('errEntrar', 'Escribe tu nombre.'); ocupado(form, false); return; }
        // El perfil (usuarios/{uid}) lo crea alEntrarUsuario apenas existe la cuenta, ya con este nombre. Escribirlo
        // también aquí competía con esa creación y, si llegaba antes, las reglas lo rechazaban (un perfil nuevo
        // nace vacío, sin casas): «No tienes permiso».
        nombreNuevo = nombre;
        const r = await auth.createUserWithEmailAndPassword(correo, clave);
        await r.user.updateProfile({ displayName: nombre }).catch(() => {});
      } else {
        await auth.signInWithEmailAndPassword(correo, clave);
      }
    } catch (e) {
      ponerError('errEntrar', mensajeError(e));
      ocupado(form, false);
    }
  }

  /* ---------- Después de entrar ---------- */

  async function asegurarPerfil(u, nombre) {
    nombre = nombre || nombreNuevo;
    const ref = db.doc('usuarios/' + u.uid);
    const snap = await ref.get();
    if (!snap.exists) {
      await ref.set({ nombre: nombre || u.displayName || '', correo: u.email || '', casas: {},
                      creado: firebase.firestore.FieldValue.serverTimestamp() });
      perfil = { nombre: nombre || u.displayName || '', correo: u.email || '', casas: {} };
    } else {
      perfil = snap.data();
      perfil.casas = perfil.casas || {};
    }
    return perfil;
  }

  async function probarAdmin() {
    try {
      return (await db.doc('config/admin').get()).exists;
    } catch (e) {
      return false;  // las reglas solo dejan leerlo al administrador
    }
  }

  async function alEntrarUsuario(u) {
    usuario = u;
    pantallaCargando('Entrando…');
    try {
      await asegurarPerfil(u);
      esAdmin = await probarAdmin();
    } catch (e) {
      mostrar(`${marca()}${ui.titular('No se pudo entrar', mensajeError(e))}${btn('reintentar', 'Volver a probar', 'fuerte', 'reiniciar')}${btn('salir', 'Cerrar sesión', 'suave')}`);
      return;
    }
    if (faceIdActivo() && !desbloqueado) {
      pantallaBloqueo();
      return;
    }
    await continuar();
  }

  async function continuar() {
    const inv = sessionStorage.getItem('blok:invitacion');
    if (inv) {
      await pantallaInvitacion(inv);
      return;
    }
    const ids = Object.keys(perfil.casas || {});
    if (!ids.length) {
      if (esAdmin) { await abrirAdmin(); return; }
      pantallaSinCasa();
      return;
    }
    const recordada = localStorage.getItem('blok:casa:' + usuario.uid);
    if (ids.length === 1 || ids.includes(recordada)) {
      await entrarCasa(ids.includes(recordada) ? recordada : ids[0]);
      return;
    }
    await pantallaElegirCasa();
  }

  async function entrarCasa(id) {
    pantallaCargando('Conectando con tu casa…');
    try {
      const [casa, mqtt] = await Promise.all([db.doc('casas/' + id).get(), db.doc(`casas/${id}/privado/mqtt`).get()]);
      if (!casa.exists || !mqtt.exists) throw Object.assign(new Error('Tu casa todavía no está lista. Avísale al administrador.'), { code: '' });
      const c = casa.data();
      casaActual = { id, nombre: c.nombre || 'Casa', rol: (perfil.casas || {})[id] || (c.miembros || {})[usuario.uid] || '',
                     conAlarma: c.conAlarma === true };
      localStorage.setItem('blok:casa:' + usuario.uid, id);
      ocultar();
      cb.alEntrar({ ...casaActual, mqtt: mqtt.data() });
    } catch (e) {
      mostrar(`${marca()}${ui.titular('No se pudo abrir tu casa', ui.esc(mensajeError(e)))}
        ${btn('reintentar', 'Volver a probar', 'fuerte', 'reiniciar')}
        ${esAdmin ? btn('admin', 'Administración', 'suave', 'usuarios') : ''}
        ${btn('salir', 'Cerrar sesión', 'suave')}`);
    }
  }

  function pantallaSinCasa(aviso) {
    mostrar(`${marca()}${ui.titular('Únete a tu casa', 'Escribe el código de invitación que te mandaron (o abre el enlace que te compartieron).')}
      ${aviso ? `<p class="cuentas-aviso">${ui.esc(aviso)}</p>` : ''}
      <form class="formulario" data-form="codigo" novalidate>
        ${campo('cCodigo', 'Código de invitación', 'autocomplete="off" autocapitalize="characters" maxlength="12" required autofocus')}
        ${error('errCodigo')}
        <div class="formulario-botones">${enviarBtn('Unirme')}</div>
      </form>
      <p class="ayuda-lista">Entraste como ${ui.esc(usuario.email || usuario.displayName || 'tú')}.</p>
      ${btn('salir', 'Cerrar sesión', 'suave')}`);
  }

  async function pantallaElegirCasa() {
    const ids = Object.keys(perfil.casas || {});
    const casas = await Promise.all(ids.map((id) => db.doc('casas/' + id).get().then((s) => ({ id, nombre: s.exists ? s.data().nombre : id })).catch(() => ({ id, nombre: id }))));
    mostrar(`${marca()}${ui.titular('¿Qué casa quieres ver?', 'Tu cuenta está en varias casas.')}
      <div class="lista">${casas.map((c) => `<button type="button" class="fila" data-c="casa" data-id="${ui.esc(c.id)}">
        <span class="fila-icono">${ui.icono('casa')}</span>
        <span class="fila-texto"><span class="fila-titulo">${ui.esc(c.nombre)}</span><span class="fila-sub">${ui.esc(perfil.casas[c.id] === 'dueño' ? 'Dueño' : 'Familia')}</span></span>
        ${ui.icono('derecha', 'ic--20 fila-flecha')}</button>`).join('')}</div>
      ${esAdmin ? btn('admin', 'Administración', 'suave', 'usuarios') : ''}
      ${btn('salir', 'Cerrar sesión', 'suave')}`);
  }

  /* ---------- Invitaciones ---------- */

  async function pantallaInvitacion(codigo) {
    pantallaCargando('Revisando la invitación…');
    let inv = null;
    try {
      const snap = await db.doc('invitaciones/' + codigo).get();
      inv = snap.exists ? snap.data() : null;
    } catch (e) { inv = null; }
    const vencida = inv && inv.vence && inv.vence.toDate() < ahora();
    const usada = inv && inv.usada_por && inv.usada_por !== usuario.uid;
    if (!inv || vencida || usada) {
      sessionStorage.removeItem('blok:invitacion');
      const motivo = !inv ? 'Ese código no existe. Revisa que esté bien escrito.'
        : vencida ? 'Esa invitación ya venció. Pide una nueva.' : 'Esa invitación ya se usó. Pide una nueva.';
      if (Object.keys(perfil.casas || {}).length) { ui.nota(motivo, 'error'); await continuar(); return; }
      pantallaSinCasa(motivo);
      return;
    }
    if ((perfil.casas || {})[inv.casa]) {  // ya estaba en esa casa
      sessionStorage.removeItem('blok:invitacion');
      await entrarCasa(inv.casa);
      return;
    }
    mostrar(`${marca()}${ui.titular(`Te invitaron a «${ui.esc(inv.casaNombre || 'una casa')}»`,
        inv.rol === 'dueño' ? 'Como dueño: vas a ver la cámara y podrás invitar a tu familia.' : 'Como familia: vas a ver la cámara y recibir sus avisos.')}
      ${error('errInv')}
      ${btn('unirme', 'Unirme a la casa', 'fuerte', 'check', ` data-codigo="${ui.esc(codigo)}"`)}
      ${btn('rechazar-inv', 'Ahora no', 'suave')}`);
  }

  async function canjear(codigo) {
    codigo = codigo.trim().toUpperCase();
    const invRef = db.doc('invitaciones/' + codigo);
    const inv = (await invRef.get()).data();
    if (!inv) throw Object.assign(new Error('Ese código no existe. Revisa que esté bien escrito.'), { code: '' });
    const ts = firebase.firestore.FieldValue.serverTimestamp();
    const lote = db.batch();
    lote.update(invRef, { usada_por: usuario.uid, usada_en: ts });
    lote.update(db.doc('casas/' + inv.casa), {
      ['miembros.' + usuario.uid]: inv.rol,
      ['miembrosInfo.' + usuario.uid]: { nombre: usuario.displayName || perfil.nombre || '', correo: usuario.email || '' },
      ultimaInvitacion: codigo,
    });
    lote.set(db.doc('usuarios/' + usuario.uid), { casas: { [inv.casa]: inv.rol }, casaNueva: inv.casa }, { merge: true });
    await lote.commit();
    perfil.casas = { ...(perfil.casas || {}), [inv.casa]: inv.rol };
    sessionStorage.removeItem('blok:invitacion');
    localStorage.setItem('blok:casa:' + usuario.uid, inv.casa);
    return inv;
  }

  async function crearInvitacion(casaId, casaNombre, rol) {
    const codigo = codigoAzar();
    const vence = new Date(Date.now() + INVITACION_DIAS * 864e5);
    await db.doc('invitaciones/' + codigo).set({
      casa: casaId, casaNombre, rol, creada_por: usuario.uid,
      creada: firebase.firestore.FieldValue.serverTimestamp(),
      vence: firebase.firestore.Timestamp.fromDate(vence), usada_por: null, usada_en: null,
    });
    return { codigo, vence, enlace: `https://${HOST_APP}/?invitacion=${codigo}` };
  }

  function pantallaInvitacionCreada(inv, rol, casaNombre, volverA) {
    const texto = `Te invito a BloK (${casaNombre}). Abre este enlace y entra con tu cuenta: ${inv.enlace}\nCódigo: ${inv.codigo}`;
    mostrar(`${volver(volverA)}${ui.titular('Invitación lista', `Para ${rol === 'dueño' ? 'el dueño' : 'la familia'} de ${ui.esc(casaNombre)} · vence el ${fechaCorta(inv.vence)}`)}
      <section class="cuentas-codigo" aria-label="Código de invitación"><span>${ui.esc(inv.codigo)}</span></section>
      <p class="ayuda-lista">Sirve una sola vez. Quien la abra entra con su cuenta de Google o su correo y queda unido a la casa.</p>
      ${btn('compartir', 'Compartir por WhatsApp u otra app', 'fuerte', 'enviar', ` data-texto="${ui.esc(texto)}"`)}
      ${btn('copiar', 'Copiar el enlace', 'suave', 'check', ` data-texto="${ui.esc(inv.enlace)}"`)}`);
  }

  /* ---------- Face ID (WebAuthn: la llave queda en este teléfono) ---------- */

  const claveFaceId = () => usuario ? 'blok:faceid:' + usuario.uid : '';
  const faceIdActivo = () => !!(usuario && localStorage.getItem(claveFaceId()));
  const faceIdPosible = () => !!(window.PublicKeyCredential && navigator.credentials && window.isSecureContext);

  async function activarFaceId() {
    if (!faceIdPosible()) throw new Error('Este navegador no permite Face ID. Abre BloK desde el ícono de la pantalla de inicio.');
    const cred = await navigator.credentials.create({ publicKey: {
      rp: { name: 'BloK', id: location.hostname },
      user: { id: new TextEncoder().encode(usuario.uid), name: usuario.email || usuario.uid,
              displayName: usuario.displayName || perfil.nombre || 'BloK' },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
      timeout: 60000,
    } });
    localStorage.setItem(claveFaceId(), b64u.de(cred.rawId));
    desbloqueado = true;
  }

  function desactivarFaceId() {
    if (usuario) localStorage.removeItem(claveFaceId());
  }

  async function desbloquear() {
    const id = localStorage.getItem(claveFaceId());
    await navigator.credentials.get({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: 'public-key', id: b64u.a(id), transports: ['internal'] }],
      userVerification: 'required',
      rpId: location.hostname,
      timeout: 60000,
    } });
    desbloqueado = true;
  }

  function pantallaBloqueo(aviso) {
    mostrar(`${marca()}${ui.titular('BloK', 'Desbloquea con Face ID para entrar.')}
      ${aviso ? `<p class="cuentas-aviso">${ui.esc(aviso)}</p>` : ''}
      ${btn('desbloquear', 'Entrar con Face ID', 'fuerte', 'escanear')}
      ${btn('salir', 'Entrar de otra forma', 'suave')}`);
  }

  // Volver a la app después de un rato: si tiene Face ID, se vuelve a pedir
  document.addEventListener('visibilitychange', () => {
    if (!activo() || !usuario || !faceIdActivo()) return;
    if (document.visibilityState === 'hidden') { ocultaDesde = Date.now(); return; }
    if (ocultaDesde && Date.now() - ocultaDesde > BLOQUEO_TRAS_MS && capa && capa.hidden) {
      desbloqueado = false;
      pantallaBloqueo();
    }
    ocultaDesde = 0;
  });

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
    const snap = await db.collection('casas').get();
    admin.casas = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es'));
  }

  async function abrirAdmin() {
    admin.pila = [];
    pantallaCargando('Abriendo la administración…');
    try {
      await cargarCasas();
      pantallaAdmin();
    } catch (e) {
      mostrar(`${marca()}${ui.titular('No se pudo abrir', ui.esc(mensajeError(e)))}${btn('admin', 'Volver a probar', 'fuerte', 'reiniciar')}${btn('cerrar-admin', 'Salir', 'suave')}`);
    }
  }

  function pantallaAdmin() {
    admin.pila = ['inicio'];
    const casas = admin.casas;
    const estados = casas.map(estadoPago);
    const atrasadas = estados.filter((e) => e.tono === 'peligro').length;
    const porVencer = estados.filter((e) => e.tono === 'aviso').length;
    const mensual = casas.reduce((s, c) => s + (Number(c.plan && c.plan.monto) || 0), 0);
    const tieneCasa = Object.keys((perfil && perfil.casas) || {}).length > 0;
    mostrar(`
      ${tieneCasa ? volver('cerrar-admin', 'Mi casa') : ''}
      ${ui.titular('Administración', `${casas.length} ${casas.length === 1 ? 'casa' : 'casas'} · ${lempiras(mensual)} al mes`)}
      <section class="cuentas-resumen">
        <div class="cuentas-dato"><span class="cuentas-dato-valor">${casas.length}</span><span class="cuentas-dato-rotulo">Casas</span></div>
        <div class="cuentas-dato${porVencer ? ' cuentas-dato--aviso' : ''}"><span class="cuentas-dato-valor">${porVencer}</span><span class="cuentas-dato-rotulo">Por vencer</span></div>
        <div class="cuentas-dato${atrasadas ? ' cuentas-dato--peligro' : ''}"><span class="cuentas-dato-valor">${atrasadas}</span><span class="cuentas-dato-rotulo">Atrasadas</span></div>
      </section>
      ${btn('nueva-casa', 'Nueva casa', 'fuerte', 'casa')}
      <section class="grupo">
        <h2 class="rotulo-seccion">Casas</h2>
        ${casas.length ? `<div class="lista">${casas.map((c, i) => `<button type="button" class="fila" data-c="ver-casa" data-id="${ui.esc(c.id)}">
          <span class="fila-icono">${ui.icono('casa')}</span>
          <span class="fila-texto"><span class="fila-titulo">${ui.esc(c.nombre || c.id)}</span>
            <span class="fila-sub">${ui.esc([c.cliente && c.cliente.nombre, Object.keys(c.miembros || {}).length + ' en la app'].filter(Boolean).join(' · '))}</span></span>
          <span class="cuentas-pastilla cuentas-pastilla--${estados[i].tono || 'nada'}">${ui.esc(estados[i].texto)}</span>
          ${ui.icono('derecha', 'ic--20 fila-flecha')}</button>`).join('')}</div>`
        : '<p class="ayuda-lista">Todavía no hay casas. Crea la primera con «Nueva casa».</p>'}
      </section>
      ${btn('salir', 'Cerrar sesión', 'suave')}`);
  }

  async function abrirCasa(id) {
    pantallaCargando('Abriendo la casa…');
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
    } catch (e) {
      ui.nota(mensajeError(e), 'error');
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
      ${ui.titular(c.nombre || c.id, ui.esc([cliente.nombre, cliente.telefono].filter(Boolean).join(' · ')) || 'Sin datos del cliente')}

      <section class="grupo">
        <h2 class="rotulo-seccion">Servicio</h2>
        <div class="lista">
          <div class="fila"><span class="fila-icono">${ui.icono('reloj')}</span>
            <span class="fila-texto"><span class="fila-titulo">${c.plan && c.plan.monto ? lempiras(c.plan.monto) + ' al mes' : 'Sin mensualidad'}</span>
            <span class="fila-sub">${c.plan && c.plan.monto ? 'Cobro el día ' + ui.esc(c.plan.dia || 1) : 'Edita la casa para ponerla'}${c.ultimoPeriodoPagado ? ' · pagado hasta ' + nombreMes(c.ultimoPeriodoPagado) : ''}</span></span>
            <span class="cuentas-pastilla cuentas-pastilla--${est.tono || 'nada'}">${ui.esc(est.texto)}</span></div>
          ${cliente.direccion ? `<div class="fila"><span class="fila-icono">${ui.icono('casa')}</span><span class="fila-texto"><span class="fila-titulo">Dirección</span><span class="fila-sub">${ui.esc(cliente.direccion)}</span></span></div>` : ''}
          ${cliente.nota ? `<div class="fila"><span class="fila-icono">${ui.icono('info')}</span><span class="fila-texto"><span class="fila-titulo">Nota</span><span class="fila-sub">${ui.esc(cliente.nota)}</span></span></div>` : ''}
          <div class="fila"><span class="fila-icono">${ui.icono('wifi')}</span>
            <span class="fila-texto"><span class="fila-titulo">Conexión (EMQX)</span><span class="fila-sub">${c.mqtt ? 'Código ' + ui.esc(c.mqtt.codigo) : 'Falta: sin esto la app no se conecta'}</span></span></div>
        </div>
        ${btn('nuevo-pago', 'Registrar pago', 'fuerte', 'check')}
        ${btn('editar-casa', 'Editar la casa', 'suave', 'letra')}
      </section>

      <section class="grupo">
        <h2 class="rotulo-seccion">Pagos</h2>
        ${admin.pagos.length ? `<div class="lista">${admin.pagos.map((p) => `<div class="fila">
          <span class="fila-icono">${ui.icono('check')}</span>
          <span class="fila-texto"><span class="fila-titulo">${lempiras(p.monto)} · ${ui.esc(nombreMes(p.periodo || periodo(p.fecha.toDate())))}</span>
          <span class="fila-sub">${fechaCorta(p.fecha)} · ${ui.esc(p.metodo || '')}${p.nota ? ' · ' + ui.esc(p.nota) : ''}</span></span>
          <button type="button" class="cuentas-quitar" data-c="borrar-pago" data-id="${ui.esc(p.id)}" aria-label="Borrar este pago">${ui.icono('basura', 'ic--20')}</button></div>`).join('')}</div>`
        : '<p class="ayuda-lista">Todavía no hay pagos registrados.</p>'}
      </section>

      <section class="grupo">
        <h2 class="rotulo-seccion">Cámaras</h2>
        ${admin.camaras.length ? `<div class="lista">${admin.camaras.map((k) => `<div class="fila">
          <span class="fila-icono">${ui.icono('camara')}</span>
          <span class="fila-texto"><span class="fila-titulo">${ui.esc(k.nombre || 'Cámara')}</span>
          <span class="fila-sub">${ui.esc([k.modelo, k.ip, k.nota].filter(Boolean).join(' · ') || 'Sin detalles')}</span></span>
          <button type="button" class="cuentas-quitar" data-c="borrar-camara" data-id="${ui.esc(k.id)}" aria-label="Quitar esta cámara">${ui.icono('basura', 'ic--20')}</button></div>`).join('')}</div>`
        : '<p class="ayuda-lista">Todavía no hay cámaras anotadas.</p>'}
        ${btn('nueva-camara', 'Agregar cámara', 'suave', 'camara')}
      </section>

      <section class="grupo">
        <h2 class="rotulo-seccion">En la app</h2>
        ${miembros.length ? `<div class="lista">${miembros.map(([uid, rol]) => `<div class="fila">
          <span class="fila-icono">${ui.icono('usuarios')}</span>
          <span class="fila-texto"><span class="fila-titulo">${ui.esc((info[uid] && (info[uid].nombre || info[uid].correo)) || 'Sin nombre')}</span>
          <span class="fila-sub">${ui.esc([rol === 'dueño' ? 'Dueño' : 'Familia', info[uid] && info[uid].correo].filter(Boolean).join(' · '))}</span></span>
          <button type="button" class="cuentas-quitar" data-c="quitar-miembro" data-id="${ui.esc(uid)}" aria-label="Quitar de la casa">${ui.icono('x', 'ic--20')}</button></div>`).join('')}</div>`
        : '<p class="ayuda-lista">Nadie se ha unido todavía. Manda una invitación al dueño.</p>'}
        ${admin.invitaciones.length ? `<p class="ayuda-lista">Invitaciones sin usar: ${admin.invitaciones.map((i) => `<strong>${ui.esc(i.id)}</strong> (${i.rol === 'dueño' ? 'dueño' : 'familia'}, vence ${fechaCorta(i.vence)})`).join(', ')}</p>` : ''}
        ${btn('invitar-dueno', 'Invitar al dueño', 'fuerte', 'enviar')}
        ${btn('invitar-familia', 'Invitar a la familia', 'suave', 'usuarios')}
      </section>

      ${btn('borrar-casa', 'Borrar esta casa', 'peligro', 'basura')}`);
  }

  function pantallaCasaForm(c) {
    const nueva = !c;
    c = c || { plan: { monto: '', dia: 1 }, cliente: {}, conAlarma: false };
    const cl = c.cliente || {};
    const m = c.mqtt || {};
    mostrar(`${volver(nueva ? 'admin-inicio' : 'ver-casa-actual')}
      ${ui.titular(nueva ? 'Nueva casa' : 'Editar la casa', nueva ? 'Los datos del cliente, la mensualidad y la conexión.' : ui.esc(c.nombre || ''))}
      <form class="formulario" data-form="casa" novalidate>
        ${campo('fNombre', 'Nombre de la casa', `maxlength="40" required value="${ui.esc(c.nombre || '')}" autofocus`, 'Como la vas a reconocer: «Casa López, Col. Kennedy».')}
        ${campo('fCliente', 'Nombre del cliente', `maxlength="60" value="${ui.esc(cl.nombre || '')}"`)}
        ${campo('fTelefono', 'Teléfono', `type="tel" inputmode="tel" maxlength="20" value="${ui.esc(cl.telefono || '')}"`)}
        ${campo('fDireccion', 'Dirección', `maxlength="120" value="${ui.esc(cl.direccion || '')}"`)}
        ${campo('fMonto', 'Mensualidad (lempiras)', `type="number" inputmode="decimal" min="0" step="any" value="${ui.esc((c.plan && c.plan.monto) || '')}"`)}
        ${campo('fDia', 'Día de cobro (1 a 28)', `type="number" inputmode="numeric" min="1" max="28" value="${ui.esc((c.plan && c.plan.dia) || 1)}"`)}
        ${campo('fCodigo', 'Código de conexión (usuario en EMQX)', `maxlength="40" autocapitalize="off" autocomplete="off" value="${ui.esc(m.codigo || '')}"`, 'El mismo que pusiste en EMQX y en la PC para esta casa.')}
        ${campo('fClave', 'Contraseña de conexión (EMQX)', `type="password" maxlength="80" autocomplete="new-password" value="${ui.esc(m.clave || '')}"`)}
        ${campo('fServidor', 'Servidor', `maxlength="120" autocapitalize="off" value="${ui.esc(m.servidor || 'wss://d0f1e1f1.ala.us-east-1.emqxsl.com:8084/mqtt')}"`)}
        ${campo('fNota', 'Nota', `maxlength="200" value="${ui.esc(cl.nota || '')}"`, 'Por ejemplo: cámara del muro de afuera.')}
        <label class="fila cuentas-interruptor" for="fAlarma">
          <span class="fila-texto"><span class="fila-titulo">Tiene la alarma BloK</span><span class="fila-sub">Si no, la app muestra solo la cámara</span></span>
          <input type="checkbox" role="switch" class="interruptor" id="fAlarma"${c.conAlarma ? ' checked' : ''}>
        </label>
        ${error('errCasa')}
        <div class="formulario-botones">${enviarBtn(nueva ? 'Crear la casa' : 'Guardar')}</div>
      </form>`);
  }

  async function guardarCasa(form) {
    const nombre = form.fNombre.value.trim();
    if (!nombre) { ponerError('errCasa', 'Escribe el nombre de la casa.'); return; }
    const dia = Math.min(Math.max(parseInt(form.fDia.value, 10) || 1, 1), 28);
    const monto = Math.max(0, parseFloat(form.fMonto.value) || 0);
    const datos = {
      nombre,
      cliente: { nombre: form.fCliente.value.trim(), telefono: form.fTelefono.value.trim(),
                 direccion: form.fDireccion.value.trim(), nota: form.fNota.value.trim() },
      plan: { monto, dia }, conAlarma: form.fAlarma.checked,
    };
    const mqtt = { codigo: form.fCodigo.value.trim(), clave: form.fClave.value, servidor: form.fServidor.value.trim() };
    ocupado(form, true);
    try {
      const nueva = !admin.pila.includes('editar');
      const ref = nueva ? db.collection('casas').doc() : db.doc('casas/' + admin.casa.id);
      const lote = db.batch();
      if (nueva) lote.set(ref, { ...datos, miembros: {}, miembrosInfo: {}, creada: firebase.firestore.FieldValue.serverTimestamp() });
      else lote.update(ref, datos);
      if (mqtt.codigo && mqtt.clave) lote.set(db.doc(`casas/${ref.id}/privado/mqtt`), mqtt);
      await lote.commit();
      ui.nota(nueva ? 'Casa creada.' : 'Cambios guardados.');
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
      ${ui.titular('Registrar pago', ui.esc(c.nombre || ''))}
      <form class="formulario" data-form="pago" novalidate>
        ${campo('pMonto', 'Monto (lempiras)', `type="number" inputmode="decimal" min="0" step="any" required value="${ui.esc((c.plan && c.plan.monto) || '')}" autofocus`)}
        ${campo('pPeriodo', 'Mes que paga', `type="month" required value="${sig}"`)}
        ${campo('pFecha', 'Fecha del pago', `type="date" required value="${hoy.toISOString().slice(0, 10)}"`)}
        <div class="campo"><label for="pMetodo">Cómo pagó</label>
          <select id="pMetodo" name="pMetodo">${METODOS.map((x) => `<option>${x}</option>`).join('')}</select></div>
        ${campo('pNota', 'Nota', 'maxlength="120"', 'Por ejemplo: número de transferencia.')}
        ${error('errPago')}
        <div class="formulario-botones">${enviarBtn('Guardar pago', 'check')}</div>
      </form>`);
  }

  async function guardarPago(form) {
    const monto = parseFloat(form.pMonto.value);
    const per = form.pPeriodo.value;
    const fecha = form.pFecha.value ? new Date(form.pFecha.value + 'T12:00:00') : null;
    if (!(monto > 0)) { ponerError('errPago', 'Escribe el monto.'); return; }
    if (!/^\d{4}-\d{2}$/.test(per)) { ponerError('errPago', 'Elige el mes que paga.'); return; }
    if (!fecha || isNaN(fecha)) { ponerError('errPago', 'Elige la fecha del pago.'); return; }
    ocupado(form, true);
    try {
      const c = admin.casa;
      const ref = db.doc('casas/' + c.id);
      const lote = db.batch();
      lote.set(ref.collection('pagos').doc(), { monto, periodo: per, fecha: firebase.firestore.Timestamp.fromDate(fecha),
                                                metodo: form.pMetodo.value, nota: form.pNota.value.trim(),
                                                registrado: firebase.firestore.FieldValue.serverTimestamp() });
      if (!c.ultimoPeriodoPagado || per > c.ultimoPeriodoPagado) lote.update(ref, { ultimoPeriodoPagado: per });
      await lote.commit();
      ui.nota(`Pago de ${lempiras(monto)} guardado.`);
      await abrirCasa(c.id);
    } catch (e) {
      ponerError('errPago', mensajeError(e));
      ocupado(form, false);
    }
  }

  function pantallaCamaraForm() {
    mostrar(`${volver('ver-casa-actual')}
      ${ui.titular('Agregar cámara', ui.esc(admin.casa.nombre || ''))}
      <form class="formulario" data-form="camara" novalidate>
        ${campo('kNombre', 'Nombre', 'maxlength="40" required autofocus', 'Por ejemplo: Muro de afuera.')}
        ${campo('kModelo', 'Modelo', 'maxlength="40" value="Tapo C100"')}
        ${campo('kIp', 'IP en la casa', 'maxlength="40" autocapitalize="off" inputmode="decimal"', 'La que le dio el mini router (por ejemplo 192.168.10.199).')}
        ${campo('kNota', 'Nota', 'maxlength="120"')}
        ${error('errCamara')}
        <div class="formulario-botones">${enviarBtn('Agregar', 'check')}</div>
      </form>`);
  }

  async function guardarCamara(form) {
    const nombre = form.kNombre.value.trim();
    if (!nombre) { ponerError('errCamara', 'Escribe un nombre.'); return; }
    ocupado(form, true);
    try {
      await db.collection(`casas/${admin.casa.id}/camaras`).add({
        nombre, modelo: form.kModelo.value.trim(), ip: form.kIp.value.trim(), nota: form.kNota.value.trim(),
        creada: firebase.firestore.FieldValue.serverTimestamp(),
      });
      await abrirCasa(admin.casa.id);
    } catch (e) {
      ponerError('errCamara', mensajeError(e));
      ocupado(form, false);
    }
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
    ui.nota('Casa borrada.');
    await abrirAdmin();
  }

  /* ---------- Acciones de la capa ---------- */

  const acciones = {
    google: () => entrarConGoogle(),
    'modo-entrar': () => { modoCorreo = 'entrar'; pantallaEntrar(); },
    'modo-crear': () => { modoCorreo = 'crear'; pantallaEntrar(); },
    'modo-olvide': () => { modoCorreo = 'olvide'; pantallaEntrar(); },
    salir: () => cerrarSesion(),
    reintentar: () => (usuario ? alEntrarUsuario(usuario) : pantallaEntrar()),
    desbloquear: async () => {
      try {
        await desbloquear();
        if (casaActual) ocultar();  // volvió a la app: la casa ya estaba abierta
        else await continuar();
      } catch (e) {
        pantallaBloqueo(e && e.name === 'NotAllowedError' ? 'Face ID cancelado. Vuelve a probar o entra de otra forma.' : 'No se pudo usar Face ID en este teléfono.');
      }
    },
    casa: (b) => entrarCasa(b.dataset.id),
    unirme: async (b) => {
      b.disabled = true;
      try {
        const inv = await canjear(b.dataset.codigo);
        ui.nota(`Listo: ya estás en «${inv.casaNombre || 'tu casa'}».`);
        await entrarCasa(inv.casa);
      } catch (e) {
        ponerError('errInv', mensajeError(e));
        b.disabled = false;
      }
    },
    'rechazar-inv': async () => { sessionStorage.removeItem('blok:invitacion'); await continuar(); },
    admin: () => abrirAdmin(),
    'admin-inicio': () => abrirAdmin(),
    'cerrar-admin': async () => { ocultar(); if (!casaActual) await continuar(); },
    'nueva-casa': () => { admin.pila = ['inicio', 'nueva']; pantallaCasaForm(null); },
    'ver-casa': (b) => abrirCasa(b.dataset.id),
    'ver-casa-actual': () => abrirCasa(admin.casa.id),
    'editar-casa': () => { admin.pila = ['inicio', 'casa', 'editar']; pantallaCasaForm(admin.casa); },
    'nuevo-pago': () => pantallaPagoForm(),
    'nueva-camara': () => pantallaCamaraForm(),
    'borrar-pago': async (b) => {
      if (!confirm('¿Borrar este pago?')) return;
      await db.doc(`casas/${admin.casa.id}/pagos/${b.dataset.id}`).delete();
      const quedan = admin.pagos.filter((p) => p.id !== b.dataset.id).map((p) => p.periodo).filter(Boolean).sort();
      await db.doc('casas/' + admin.casa.id).update({ ultimoPeriodoPagado: quedan.length ? quedan[quedan.length - 1] : firebase.firestore.FieldValue.delete() });
      await abrirCasa(admin.casa.id);
    },
    'borrar-camara': async (b) => {
      if (!confirm('¿Quitar esta cámara de la lista?')) return;
      await db.doc(`casas/${admin.casa.id}/camaras/${b.dataset.id}`).delete();
      await abrirCasa(admin.casa.id);
    },
    'quitar-miembro': (b) => quitarMiembro(b.dataset.id).catch((e) => ui.nota(mensajeError(e), 'error')),
    'borrar-casa': () => borrarCasa().catch((e) => ui.nota(mensajeError(e), 'error')),
    'invitar-dueno': () => invitar('dueño'),
    'invitar-familia': () => invitar('familia'),
    compartir: async (b) => {
      const texto = b.dataset.texto;
      if (navigator.share) {
        try { await navigator.share({ text: texto }); } catch (e) { /* cancelado */ }
      } else {
        await navigator.clipboard.writeText(texto).catch(() => {});
        ui.nota('Copiado: pégalo en WhatsApp.');
      }
    },
    copiar: async (b) => {
      await navigator.clipboard.writeText(b.dataset.texto).then(() => ui.nota('Enlace copiado.')).catch(() => ui.nota('No se pudo copiar.', 'error'));
    },
    'cerrar-capa': () => ocultar(),
  };

  async function invitar(rol) {
    try {
      const desdeAdmin = !!(admin.casa && !capa.hidden && admin.pila.length);
      const casa = desdeAdmin ? admin.casa : casaActual;
      const inv = await crearInvitacion(casa.id, casa.nombre, rol);
      pantallaInvitacionCreada(inv, rol, casa.nombre, desdeAdmin ? 'ver-casa-actual' : 'cerrar-capa');
    } catch (e) {
      ui.nota(mensajeError(e), 'error');
    }
  }

  const formularios = {
    entrar: (f) => formEntrar(f, 'entrar'),
    crear: (f) => formEntrar(f, 'crear'),
    olvide: (f) => formEntrar(f, 'olvide'),
    codigo: async (f) => {
      const codigo = f.cCodigo.value.trim().toUpperCase();
      if (!codigo) { ponerError('errCodigo', 'Escribe el código.'); return; }
      sessionStorage.setItem('blok:invitacion', codigo);
      await pantallaInvitacion(codigo);
    },
    casa: (f) => guardarCasa(f),
    pago: (f) => guardarPago(f),
    camara: (f) => guardarCamara(f),
  };

  /* ---------- Sesión ---------- */

  async function cerrarSesion() {
    desbloqueado = false;
    casaActual = null;
    esAdmin = false;
    perfil = null;
    try { await auth.signOut(); } catch (e) { /* sin internet: igual se sale */ }
    cb.alSalir();
    modoCorreo = 'entrar';
    pantallaEntrar();
  }

  async function iniciar(opciones) {
    ui = opciones.ui;
    cb = opciones;
    capa = document.createElement('div');
    capa.id = 'cuentas';
    capa.className = 'cuentas';
    capa.setAttribute('role', 'dialog');
    capa.setAttribute('aria-modal', 'true');
    capa.setAttribute('aria-label', 'Cuenta de BloK');
    document.body.appendChild(capa);
    capa.addEventListener('click', (e) => {
      const b = e.target.closest('[data-c]');
      if (!b || b.disabled || !acciones[b.dataset.c]) return;
      e.preventDefault();
      Promise.resolve(acciones[b.dataset.c](b)).catch((err) => ui.nota(mensajeError(err), 'error'));
    });
    capa.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target;
      if (formularios[f.dataset.form]) Promise.resolve(formularios[f.dataset.form](f)).catch((err) => ui.nota(mensajeError(err), 'error'));
    });
    pantallaCargando();
    try {
      for (const src of SDK) await cargarScript(src);
      firebase.initializeApp(CONFIG);
      auth = firebase.auth();
      auth.languageCode = 'es';
      db = firebase.firestore();
      await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
      auth.getRedirectResult().catch((e) => { if (!usuario) pantallaEntrar(mensajeError(e)); });
    } catch (e) {
      mostrar(`${marca()}${ui.titular('No se pudo abrir BloK', 'Revisa tu internet y vuelve a abrir la app.')}`);
      return;
    }
    auth.onAuthStateChanged((u) => {
      if (u) {
        if (!usuario || usuario.uid !== u.uid) alEntrarUsuario(u);
      } else {
        usuario = null;
        perfil = null;
        pantallaEntrar();
      }
    });
  }

  /* ---------- Lo que usa la app ---------- */

  window.BlokCuentas = {
    activo,
    iniciar,
    info: () => ({
      correo: usuario ? usuario.email || '' : '', nombre: usuario ? usuario.displayName || (perfil && perfil.nombre) || '' : '',
      casa: casaActual, esAdmin, faceId: faceIdActivo(), faceIdPosible: faceIdPosible(),
      variasCasas: Object.keys((perfil && perfil.casas) || {}).length > 1,
    }),
    activarFaceId,
    desactivarFaceId,
    abrirAdmin,
    invitarFamilia: () => invitar('familia'),
    elegirCasa: () => { localStorage.removeItem('blok:casa:' + (usuario && usuario.uid)); pantallaElegirCasa(); },
    cerrarSesion,
  };
})();
