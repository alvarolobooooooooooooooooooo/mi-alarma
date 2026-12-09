/*
  BloK · cuentas (Firebase)

  Entrar con Google o con correo, desbloquear con Face ID y unirse a una casa con una invitación. El panel del
  administrador es una página aparte (admin/): la app de los clientes no lo trae ni lo menciona.

  Solo se activa en Firebase Hosting (blok-seguridad.firebaseapp.com o .web.app) o, para pruebas, con
  localStorage 'blok:cuentas' = '1'. En GitHub Pages la app sigue como siempre (código y contraseña a mano).

  Datos (Firestore; las reglas están en el repositorio de la PC, firebase/firestore.rules.plantilla):
    usuarios/{uid}             nombre, correo, casas {casa: rol}
    casas/{casa}               nombre, cliente {nombre, telefono, direccion, nota}, plan {monto, dia},
                               miembros {uid: 'dueño'|'familia'}, miembrosInfo {uid: {nombre, correo}},
                               ultimoPeriodoPagado 'AAAA-MM'
    casas/{casa}/privado/mqtt  servidor, codigo, clave (solo miembros y admin)
    casas/{casa}/camaras/{id}  nombre, modelo, ip, nota, slot (tapo, tapo2…: la cámara en la PC)

  La familia (dueño o no) cambia el nombre de la casa y el de sus cámaras en Ajustes (nombrarCasa, nombrarCamaras): es
  para todos, y la PC los toma en menos de un minuto para los avisos. Las reglas no la dejan tocar nada más.
    casas/{casa}/pagos/{id}    monto, fecha, metodo, periodo 'AAAA-MM', nota
    invitaciones/{código}      casa, casaNombre, rol, creada_por, vence, usada_por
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
  let casaActual = null; // {id, nombre, rol}
  let nombreNuevo = '';  // al crear una cuenta con correo: el nombre va en el perfil desde que se crea
  let desbloqueado = false;
  let ocultaDesde = 0;
  let pedidoSoloEn = 0;  // cuándo se pidió Face ID solo por última vez (para no pedirlo dos veces seguidas)
  let capa = null;

  /* ---------- Utilidades ---------- */

  const $c = (sel) => capa.querySelector(sel);
  const ahora = () => new Date();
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

  // Las animaciones de la app (app.js): al aparecer, los bloques entran escalonados (.entrada, estilos.css); al ir
  // más adentro, la pantalla llega desde la derecha y al volver desde la izquierda (como animarPaso); con
  // «reducir movimiento», solo un fundido corto.
  const menosMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)');
  let profundidad = null;  // -1 cargando · 0 entrar, unirse, bloqueo · 1 crear cuenta, invitación

  function mostrar(html, prof = 0) {
    if (!capa) return;
    const aparece = capa.hidden || profundidad === null;
    // Recién abierta, la precarga (index.html) ya muestra esta misma pantalla: se cambia sin animación, ni se nota
    const sinCorte = aparece && prof === -1 && document.documentElement.classList.contains('cuentas-arrancando');
    capa.hidden = false;
    document.documentElement.classList.add('con-cuentas');
    capa.innerHTML = `<div class="cuentas-dentro">${html}</div>`;
    const dentro = capa.firstElementChild;
    capa.scrollTop = 0;
    if (!sinCorte) {
      if (aparece && capa.animate) capa.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease' });
      if (aparece || (profundidad < 0 && prof >= 0)) {
        dentro.classList.add('entrada');
        setTimeout(() => dentro.classList.remove('entrada'), 700);
      } else if (dentro.animate) {
        if (prof !== profundidad && !menosMovimiento.matches) {
          const desde = prof > profundidad ? 32 : -32;
          dentro.animate([{ opacity: 0, transform: `translateX(${desde}px)` }, { opacity: 1, transform: 'translateX(0)' }],
            { duration: 340, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
        } else {
          dentro.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease' });
        }
      }
    }
    profundidad = prof;
    const foco = capa.querySelector('[autofocus]');
    if (foco && !matchMedia('(pointer: coarse)').matches) foco.focus();
  }

  function ocultar() {
    if (!capa || capa.hidden) return;
    const quitar = () => {
      capa.hidden = true;
      capa.innerHTML = '';
      profundidad = null;
      document.documentElement.classList.remove('con-cuentas', 'cuentas-arrancando');
    };
    if (!capa.animate) { quitar(); return; }
    capa.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: 'ease' }).finished.then(quitar, quitar);
  }

  // El botón de Google con su logo y sus colores (guía de marca de «Sign in with Google»)
  const G_LOGO = '<svg class="cuentas-google-g" viewBox="0 0 48 48" aria-hidden="true" focusable="false">'
    + '<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>'
    + '<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>'
    + '<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>'
    + '<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>'
    + '</svg>';
  const botonGoogle = () => `<button type="button" class="boton cuentas-google" data-c="google">${G_LOGO}<span>Continuar con Google</span></button>`;

  // El logo de BloK, el mismo de la barra de la app y del ícono del celular: escudo verde relleno con el ✓ calado.
  // Antes era el escudo de contorno, sin ✓, en un círculo («el logo no es el mismo», el usuario, 2026-12-08)
  const marca = () => `<div class="cuentas-marca" aria-hidden="true"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path fill="currentColor" d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path class="marca-check" d="m9 12 2 2 4-4"/></svg></div>`;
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

  // El logo de BloK animado (propio, no el radar de la tarjeta de la cámara): el escudo en su recuadro oscuro, como
  // el ícono de la app. estado: 'cargando' (un trazo verde recorre el borde del escudo, se estira y se encoge),
  // 'quieto' (el escudo entero), 'verificando' (Face ID: vuelve a recorrer), 'listo' (se dibuja el ✓). comoBoton:
  // tocarlo hace lo del botón principal (pedir Face ID).
  const ESCUDO_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="cuentas-escudo-base" d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" pathLength="100"/><path class="cuentas-escudo-trazo" d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" pathLength="100"/><path class="cuentas-escudo-check" d="m9 12 2 2 4-4" pathLength="100"/></svg>';
  function logoGrande(estado, comoBoton) {
    // Al compás del logo de la precarga (index.html, que empezó al cargar la página): el cambio no se nota
    const fase = estado === 'cargando' && document.timeline ? ` style="--fase: -${Math.round(document.timeline.currentTime % 1800)}ms"` : '';
    return comoBoton
      ? `<button type="button" class="cuentas-escudo cuentas-escudo--${estado}" data-c="${comoBoton}" aria-label="Entrar con Face ID"${fase}>${ESCUDO_SVG}</button>`
      : `<div class="cuentas-escudo cuentas-escudo--${estado}" aria-hidden="true"${fase}>${ESCUDO_SVG}</div>`;
  }

  function estadoLogo(estado) {
    const el = capa && capa.querySelector('.cuentas-escudo');
    if (el) el.className = `cuentas-escudo cuentas-escudo--${estado}`;
  }

  function pantallaCargando(texto) {
    mostrar(`<div class="cuentas-centro">
        ${logoGrande('cargando')}
        <p class="cuentas-nombre-marca">BloK</p>
        <p class="cuentas-cargando" role="status">${ui.esc(texto || 'Abriendo…')}</p>
      </div>`, -1);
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
    mostrar(`${marca()}${ui.titular(titulo, sub)}${aviso ? `<p class="cuentas-aviso">${ui.esc(aviso)}</p>` : ''}${formulario}`,
            modoCorreo === 'entrar' ? 0 : 1);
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

  async function alEntrarUsuario(u) {
    usuario = u;
    pantallaCargando('Entrando…');
    try {
      await asegurarPerfil(u);
    } catch (e) {
      mostrar(`${marca()}${ui.titular('No se pudo entrar', mensajeError(e))}${btn('reintentar', 'Volver a probar', 'fuerte', 'reiniciar')}${btn('salir', 'Cerrar sesión', 'suave')}`);
      return;
    }
    if (faceIdActivo() && !desbloqueado && desbloqueoReciente()) desbloqueado = true;  // la app solo se recargó
    try { sessionStorage.removeItem(SESION_OCULTA); } catch (e) { /* sin almacenamiento */ }
    if (faceIdActivo() && !desbloqueado) {
      pantallaBloqueo('', true);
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
      casaActual = { id, nombre: c.nombre || 'Casa', rol: (perfil.casas || {})[id] || (c.miembros || {})[usuario.uid] || '' };
      localStorage.setItem('blok:casa:' + usuario.uid, id);
      ocultar();
      cb.alEntrar({ ...casaActual, mqtt: mqtt.data() });
    } catch (e) {
      mostrar(`${marca()}${ui.titular('No se pudo abrir tu casa', ui.esc(mensajeError(e)))}
        ${btn('reintentar', 'Volver a probar', 'fuerte', 'reiniciar')}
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
      ${btn('rechazar-inv', 'Ahora no', 'suave')}`, 1);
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
      ${btn('copiar', 'Copiar el enlace', 'suave', 'check', ` data-texto="${ui.esc(inv.enlace)}"`)}`, 1);
  }

  /* ---------- Face ID (WebAuthn: la llave queda en este teléfono) ---------- */

  const claveFaceId = () => usuario ? 'blok:faceid:' + usuario.uid : '';
  /* El desbloqueo con Face ID se recuerda en esta sesión de la app (sessionStorage: se borra al cerrarla del todo).
     Antes vivía solo en memoria: cuando la app se recargaba sola para usar una versión nueva (app.js,
     «controllerchange»), volvía a pedir Face ID, a veces justo después de usarlo (lo notó el usuario, 2026-12-03).
     Igual que antes, se vuelve a pedir si la app pasó más de BLOQUEO_TRAS_MS en segundo plano. */
  const SESION_DESBLOQUEO = 'blok:desbloqueo';
  const SESION_OCULTA = 'blok:oculta';
  function recordarDesbloqueo() {
    try { sessionStorage.setItem(SESION_DESBLOQUEO, usuario ? usuario.uid : ''); } catch (e) { /* sin almacenamiento */ }
  }
  function olvidarDesbloqueo() {
    try { sessionStorage.removeItem(SESION_DESBLOQUEO); } catch (e) { /* sin almacenamiento */ }
  }
  function desbloqueoReciente() {
    try {
      const oculta = Number(sessionStorage.getItem(SESION_OCULTA)) || 0;
      if (oculta && Date.now() - oculta > BLOQUEO_TRAS_MS) return false;
      return !!usuario && sessionStorage.getItem(SESION_DESBLOQUEO) === usuario.uid;
    } catch (e) { return false; }
  }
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
    recordarDesbloqueo();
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
    recordarDesbloqueo();
  }

  function pantallaBloqueo(aviso, probarYa) {
    const nombre = ((usuario && usuario.displayName) || (perfil && perfil.nombre) || '').trim().split(/\s+/)[0];
    mostrar(`<div class="cuentas-centro cuentas-centro--bloqueo">
        <div class="cuentas-bloqueo-arriba">
          ${logoGrande('quieto', 'desbloquear')}
          <h1 class="cuentas-bloqueo-titulo">${nombre ? `Hola, ${ui.esc(nombre)}` : 'BloK'}</h1>
          <p class="cuentas-bloqueo-sub">${casaActual ? `${ui.esc(casaActual.nombre)} · ` : ''}BloK está bloqueado. Usa Face ID para entrar.</p>
          ${aviso ? `<p class="cuentas-aviso">${ui.esc(aviso)}</p>` : ''}
        </div>
        <div class="cuentas-bloqueo-acciones">
          ${btn('desbloquear', 'Entrar con Face ID', 'fuerte', 'escanear')}
          <button type="button" class="cuentas-enlace" data-c="salir">Entrar de otra forma</button>
        </div>
      </div>`, 0);
    // Al abrir la app se pide Face ID solo (si el teléfono lo deja sin un toque; si no, queda el botón). Una sola vez
    // aunque la pantalla se vuelva a dibujar enseguida (si no, salía dos veces seguidas)
    if (probarYa && Date.now() - pedidoSoloEn > 3000) {
      pedidoSoloEn = Date.now();
      setTimeout(() => intentarDesbloqueo(true), 350);
    }
  }

  let desbloqueando = false;
  async function intentarDesbloqueo(solo) {
    if (desbloqueando) return;
    desbloqueando = true;
    try {
      estadoLogo('verificando');  // el trazo recorre el escudo mientras el teléfono verifica
      await desbloquear();
      estadoLogo('listo');        // se dibuja el ✓ y después se entra
      await new Promise((r) => setTimeout(r, menosMovimiento.matches ? 150 : 650));
      if (casaActual) ocultar();  // volvió a la app: la casa ya estaba abierta
      else await continuar();
    } catch (e) {
      estadoLogo('quieto');
      // Pedido solo al abrir: si el teléfono no lo dejó o se canceló, queda la pantalla con el botón, sin regaño
      if (!solo) pantallaBloqueo(e && e.name === 'NotAllowedError' ? 'Face ID cancelado. Vuelve a probar o entra de otra forma.' : 'No se pudo usar Face ID en este teléfono.');
    } finally {
      desbloqueando = false;
    }
  }

  // Volver a la app después de un rato: si tiene Face ID, se vuelve a pedir
  document.addEventListener('visibilitychange', () => {
    if (!activo() || !usuario || !faceIdActivo()) return;
    if (document.visibilityState === 'hidden') {
      ocultaDesde = Date.now();
      try { sessionStorage.setItem(SESION_OCULTA, String(ocultaDesde)); } catch (e) { /* sin almacenamiento */ }
      return;
    }
    if (ocultaDesde && Date.now() - ocultaDesde > BLOQUEO_TRAS_MS && capa && capa.hidden) {
      desbloqueado = false;
      olvidarDesbloqueo();
      pantallaBloqueo('', true);
    }
    ocultaDesde = 0;
    try { sessionStorage.removeItem(SESION_OCULTA); } catch (e) { /* sin almacenamiento */ }
  });

  /* ---------- Acciones de la capa ---------- */

  const acciones = {
    google: () => entrarConGoogle(),
    'modo-entrar': () => { modoCorreo = 'entrar'; pantallaEntrar(); },
    'modo-crear': () => { modoCorreo = 'crear'; pantallaEntrar(); },
    'modo-olvide': () => { modoCorreo = 'olvide'; pantallaEntrar(); },
    salir: () => cerrarSesion(),
    reintentar: () => (usuario ? alEntrarUsuario(usuario) : pantallaEntrar()),
    desbloquear: () => intentarDesbloqueo(false),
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
      const inv = await crearInvitacion(casaActual.id, casaActual.nombre, rol);
      pantallaInvitacionCreada(inv, rol, casaActual.nombre, 'cerrar-capa');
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
  };

  /* ---------- Sesión ---------- */

  async function cerrarSesion() {
    desbloqueado = false;
    olvidarDesbloqueo();
    casaActual = null;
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

  /* ---------- Nombres de la casa y de las cámaras (Ajustes) ---------- */

  // Sin internet, Firestore se queda esperando sin avisar: a los 15 s se le dice a la persona
  function conPlazo(promesa) {
    return Promise.race([promesa, new Promise((_, no) => setTimeout(
      () => no(new Error('No se pudo guardar. Revisa tu internet y vuelve a probar.')), 15000))]);
  }

  async function nombrarCasa(nombre) {
    if (!db || !casaActual) throw new Error('Tu casa todavía no está abierta. Vuelve a probar en un momento.');
    try {
      await conPlazo(db.doc('casas/' + casaActual.id).update({ nombre }));
    } catch (e) {
      throw new Error(mensajeError(e));
    }
    casaActual.nombre = nombre;
  }

  // nombres: {cámara: nombre}, con la cámara como la llama la PC (tapo, tapo2…: el «slot» de su documento). En un
  // solo envío, con la hora en la casa (camaras_cambio): así la PC las vuelve a leer ya (camaras_panel.py)
  async function nombrarCamaras(nombres) {
    if (!db || !casaActual) throw new Error('Tu casa todavía no está abierta. Vuelve a probar en un momento.');
    const casa = db.doc('casas/' + casaActual.id);
    try {
      const docs = (await conPlazo(casa.collection('camaras').get())).docs;
      const lote = db.batch();
      let cambios = 0;
      for (const [slot, nombre] of Object.entries(nombres)) {
        const d = docs.find((x) => x.data().slot === slot);
        if (!d) throw new Error('La PC de tu casa todavía no deja cambiar los nombres. Avísale a quien te instaló BloK.');
        if (d.data().nombre !== nombre) {
          lote.update(d.ref, { nombre });
          cambios += 1;
        }
      }
      if (!cambios) return;
      lote.update(casa, { camaras_cambio: firebase.firestore.FieldValue.serverTimestamp() });
      await conPlazo(lote.commit());
    } catch (e) {
      throw new Error(mensajeError(e));
    }
  }

  /* ---------- Lo que usa la app ---------- */

  window.BlokCuentas = {
    activo,
    iniciar,
    // Si se está mostrando algo de las cuentas (entrar, Face ID): app.js no recarga la página mientras tanto
    enPantalla: () => !!(capa && !capa.hidden),
    info: () => ({
      correo: usuario ? usuario.email || '' : '', nombre: usuario ? usuario.displayName || (perfil && perfil.nombre) || '' : '',
      casa: casaActual, faceId: faceIdActivo(), faceIdPosible: faceIdPosible(),
      variasCasas: Object.keys((perfil && perfil.casas) || {}).length > 1,
    }),
    activarFaceId,
    desactivarFaceId,
    invitarFamilia: () => invitar('familia'),
    nombrarCasa,
    nombrarCamaras,
    elegirCasa: () => { localStorage.removeItem('blok:casa:' + (usuario && usuario.uid)); pantallaElegirCasa(); },
    cerrarSesion,
  };
})();
