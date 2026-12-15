/*
  BloK · Administración: los documentos que se imprimen (contrato de servicio + comodato, y el recibo de pago).
  Pedido del usuario (2026-12-15): «generar los contratos y los recibos desde el admin de BloK».
  Mismo diseño y mismas condiciones que las hojas para llenar a mano (contratos/ y recibos/ en el repositorio de la PC):
  contrato de 12 meses, el proveedor firma como persona («BloK» es su nombre comercial), lenguaje sencillo.
  Aquí solo se arma el HTML con los datos que da admin.js; todo lo que viene de la base de datos se escapa.
  Lo que falta se deja como una raya para llenarlo a mano.
*/
(() => {
  'use strict';

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Un dato, o una raya para llenarlo a mano
  const dato = (v, ancho = '9em') => (v === undefined || v === null || String(v).trim() === ''
    ? `<span class="d-raya" style="--w:${ancho}"></span>`
    : `<span class="d-dato">${esc(v)}</span>`);
  const num4 = (n) => (!n ? '' : /^\d+$/.test(String(n)) ? String(n).padStart(4, '0') : String(n));
  const lempiras = (n) => `L ${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  /* ---------- Cantidad en letras (lempiras) ---------- */
  const U = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
  const D = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
  const C = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];
  const corta = (t) => t.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un');
  const cientos = (n) => {
    if (n === 100) return 'cien';
    const c = Math.floor(n / 100), r = n % 100;
    const dos = r < 30 ? U[r] : D[Math.floor(r / 10)] + (r % 10 ? ' y ' + U[r % 10] : '');
    return [C[c], dos].filter(Boolean).join(' ');
  };
  const entero = (n) => {
    if (n === 0) return 'cero';
    const mill = Math.floor(n / 1e6), miles = Math.floor(n / 1e3) % 1000, resto = n % 1000;
    const partes = [];
    if (mill) partes.push(mill === 1 ? 'un millón' : corta(cientos(mill)) + ' millones');
    if (miles) partes.push(miles === 1 ? 'mil' : corta(cientos(miles)) + ' mil');
    if (resto) partes.push(cientos(resto));
    return partes.join(' ');
  };
  function letras(monto) {
    const cent = Math.round(Number(monto) * 100);
    if (!(cent >= 0) || cent > 99999999999) return '';
    const n = Math.floor(cent / 100), c = cent % 100;
    let t = corta(entero(n));
    t = t.charAt(0).toUpperCase() + t.slice(1);
    const de = n >= 1e6 && n % 1e6 === 0 ? ' de' : '';
    return `${t}${de} ${n === 1 ? 'lempira' : 'lempiras'} con ${String(c).padStart(2, '0')}/100`;
  }

  /* ---------- Piezas ---------- */
  const SVG = {
    logo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path fill="none" stroke="#000" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="m9 12 2 2 4-4"/></svg>',
    camara: '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
    escudo: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    calendario: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    candado: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    llave: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    salir: '<path d="m16 17 5-5-5-5"/><path d="M21 12H9"/><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>',
    caja: '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7"/><path d="m7.5 4.27 9 5.15"/>',
    casa: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    cambio: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    devolver: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/>',
    tijera: '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>',
  };
  const ic = (n) => `<svg class="d-ic" viewBox="0 0 24 24" aria-hidden="true">${SVG[n]}</svg>`;
  const caja = () => '<span class="d-caja" aria-hidden="true"></span>';

  function cabeza(titulo, palabra, sub, numero, fecha) {
    return `<header class="d-cabeza">
      <span class="d-logo">${SVG.logo}</span>
      <div><h1>${esc(titulo)} <span class="d-esp">${esc(palabra)}</span></h1><p class="d-sub">${sub}</p></div>
      <div class="d-num"><span>N.º ${dato(numero, '5em')}</span><span>Fecha ${dato(fecha, '8em')}</span></div>
    </header>`;
  }
  const resumen = (items, cuatro) => `<section class="d-resumen${cuatro ? ' d-resumen--cuatro' : ''}">
      <p>En pocas <span class="d-esp">palabras</span></p>
      <ul>${items.map(([i, t]) => `<li><span class="d-icono">${ic(i)}</span>${t}</li>`).join('')}</ul>
    </section>`;
  const filaDato = (rotulo, v, ancho) => `<div class="d-campo"><span>${rotulo}</span>${dato(v, ancho || '100%')}</div>`;
  const cl = (n, titulo, cuerpo) => `<div class="d-cl"><h3><span>${n}</span>${titulo}</h3>${cuerpo}</div>`;
  const ul = (items) => `<ul>${items.map((t) => `<li>${t}</li>`).join('')}</ul>`;
  const firmas = (p, c) => `<div class="d-firmas">
      <div class="d-firma"><div class="d-linea"><span class="d-sello">Sello, si tiene</span></div><b>BloK (el proveedor)</b>
        <span>Nombre: ${dato(p.nombre, '12em')}</span><span>DNI: ${dato(p.dni, '12em')}</span></div>
      <div class="d-firma"><div class="d-linea"></div><b>El Cliente</b>
        <span>Nombre: ${dato(c.nombre, '12em')}</span><span>DNI: ${dato(c.dni, '12em')}</span></div>
    </div>`;

  /* ---------- Contrato de servicio + contrato de comodato ---------- */
  // d = { numero, fecha, lugar, proveedor: {nombre, dni, rtn, direccion, telefono, horario, juzgados, valores:{camara, router, accesorios}},
  //       cliente: {nombre, dni, telefono, correo, direccion}, plan: {nombre, camaras, monto, instalacion, dia}, instalacionFecha }
  function contrato(d) {
    const p = d.proveedor || {}, c = d.cliente || {}, pl = d.plan || {}, v = p.valores || {};
    const camaras = pl.camaras || '';
    const numero = num4(d.numero);
    const servicio = `<article class="d-hoja">
      ${cabeza('Contrato de', 'servicio', 'Vigilancia inteligente BloK, la app y su plataforma', numero, d.fecha)}
      ${resumen([
        ['camara', 'Te instalamos las cámaras y te las dejamos funcionando.'],
        ['escudo', 'BloK reconoce a tu familia. Si llega un extraño, suena la sirena y te avisa al celular.'],
        ['calendario', 'Pagas un monto fijo cada mes, por adelantado.'],
        ['candado', 'Tus videos son tuyos: llegan a tu celular y BloK no se queda con copia.'],
        ['llave', 'Si algo falla por nuestra parte, lo arreglamos sin costo.'],
        ['salir', 'Dura 12 meses. Si cancelas antes, pagas los meses que faltan. Después sigue mes a mes.'],
      ])}
      <h2>Quiénes firman</h2>
      <div class="d-partes">
        <div class="d-parte"><h3>BloK <small>(quien presta el servicio)</small></h3>
          ${filaDato('Nombre completo', p.nombre)}${filaDato('DNI', p.dni)}${filaDato('RTN, si tiene', p.rtn)}
          ${filaDato('Dirección', p.direccion)}${filaDato('Teléfono y WhatsApp', p.telefono)}</div>
        <div class="d-parte"><h3>El Cliente</h3>
          ${filaDato('Nombre completo', c.nombre)}${filaDato('DNI', c.dni)}${filaDato('Teléfono y WhatsApp', c.telefono)}${filaDato('Correo', c.correo)}</div>
      </div>
      <p class="d-nota">En este contrato, «BloK» es la persona que firma como proveedor, que presta el servicio con el nombre comercial BloK.</p>
      <div class="d-campo d-ancho"><span>Dirección donde se instala</span>${dato(c.direccion, '100%')}</div>

      <h2>El plan del Cliente</h2>
      <div class="d-plan-elegido">
        <div class="d-plan-caja"><b>${pl.nombre ? esc(pl.nombre) : 'Plan'}${camaras ? ` · ${camaras} ${camaras === 1 ? 'cámara' : 'cámaras'}` : ''}</b>
          <span class="d-precio">${pl.monto ? esc(lempiras(pl.monto)) : dato('', '5em')} <small>al mes</small></span>
          <span>${pl.instalacion ? `Instalación: ${esc(lempiras(pl.instalacion))}, una sola vez` : 'Instalación incluida'}</span></div>
        <div class="d-plan-datos">
          <div class="d-campo"><span>Fecha de instalación</span>${dato(d.instalacionFecha, '100%')}</div>
          <div class="d-campo"><span>Día de pago de cada mes</span>${dato(pl.dia, '100%')}</div>
          <div class="d-formas">Forma de pago: <span>${caja()} Transferencia</span><span>${caja()} Depósito</span><span>${caja()} Efectivo, con recibo</span></div>
        </div>
      </div>
      <p class="d-incluye">El plan trae ${camaras ? `${camaras} ${camaras === 1 ? 'cámara' : 'cámaras'} BloK, ` : ''}1 mini router, la vigilancia inteligente BloK, la app para toda la familia y el soporte técnico.</p>

      <h2>Las condiciones</h2>
      <div class="d-clausulas">
        ${cl(1, 'Lo que BloK da', `<p>BloK presta al Cliente el servicio de vigilancia inteligente BloK en la dirección de instalación. El servicio incluye:</p>${ul([
          'Instalar y configurar las cámaras y el mini router del plan, y dejarlos funcionando.',
          'La vigilancia inteligente BloK: reconoce las caras que el Cliente registra como su familia y distingue a las personas de los animales y los carros. Si ve a alguien que no reconoce, suena la sirena de la cámara y manda un aviso al celular.',
          'La app BloK para iPhone y Android, para el Cliente y las personas de su casa que él invite: avisos, historial, botones para llamar a la caseta o al 911 y para hablar por la cámara.',
          'La plataforma de BloK (sus servidores), que mantiene funcionando la app, las cuentas y los avisos, con sus actualizaciones sin costo.',
          'El soporte técnico: BloK revisa que el sistema esté vigilando. Si deja de vigilar, avisa al Cliente y lo arregla.',
        ])}<p>El equipo se presta al Cliente según el contrato de comodato que acompaña a este.</p>`)}
        ${cl(2, 'Precio y pagos', ul([
          'El Cliente paga cada mes el precio de su plan, en lempiras, por adelantado y a más tardar el día de pago indicado arriba.',
          'El primer mes se paga el día de la instalación. En el plan de 1 cámara, ese día también se paga la instalación.',
          'BloK entrega un comprobante de cada pago.',
          'Si el Cliente se atrasa más de 10 días, BloK le avisa y puede pausar la vigilancia y los avisos hasta que se ponga al día. Al pagar, el servicio vuelve sin cobro de reconexión.',
        ]))}
        ${cl(3, 'Duración y cómo cancelar', ul([
          'El contrato dura 12 meses, contados desde el día de la instalación.',
          'Si el Cliente cancela antes de cumplir los 12 meses, paga las cuotas que falten hasta completarlos.',
          'Al cumplir los 12 meses, el contrato sigue mes a mes con el mismo plan. Desde ahí el Cliente puede cancelar cuando quiera, avisando a BloK con 15 días de anticipación por WhatsApp o por escrito, sin pagar nada extra.',
          'Al terminar, el Cliente paga lo pendiente y devuelve el equipo como dice el contrato de comodato.',
        ]))}
        ${cl(4, 'Lo que pone el Cliente', ul([
          'Luz eléctrica e internet en la casa, funcionando. Sin luz o sin internet, la cámara no puede vigilar ni avisar.',
          'Un celular con la app, con internet y con los avisos activados.',
          'Registrar en la app las caras de su familia, con ayuda de BloK, y mantenerlas al día.',
          'Dejar entrar al personal de BloK, con aviso previo, para instalar, revisar o retirar el equipo.',
          'No compartir su contraseña ni sus invitaciones con personas de fuera de su casa.',
        ]))}
        ${cl(5, 'Uso correcto de las cámaras', ul([
          'Las cámaras son para cuidar la propiedad del Cliente. No se apuntan al interior de casas vecinas ni a lugares donde otras personas esperan privacidad.',
          'El Cliente avisa a visitas y trabajadores de su casa que hay cámaras.',
          'Para registrar la cara de un adulto, el Cliente cuenta con su permiso. A menores de edad los registra solo su padre, madre o responsable.',
        ]))}
        ${cl(6, 'Lo que el servicio no puede prometer', ul([
          'BloK avisa: no es un guardia ni un servicio de respuesta, y no llama sola a la policía. La app muestra los botones para que el Cliente llame a la caseta o al 911 si lo decide.',
          'La vigilancia inteligente puede equivocarse: no reconocer a alguien de la familia (por ejemplo, con poca luz) o no ver a una persona. Por eso el Cliente siempre puede revisar lo que pasó.',
          'Sin luz, sin internet, con el celular sin datos o con los avisos apagados, el servicio no puede funcionar.',
          'BloK ayuda a prevenir y a enterarse a tiempo, pero no responde por robos, daños o pérdidas en la propiedad del Cliente.',
          'Si el servicio deja de funcionar más de 2 días seguidos por una falla de BloK, BloK descuenta esos días del siguiente pago.',
        ]))}
        ${cl(7, 'Soporte y mantenimiento', ul([
          `El Cliente pide ayuda por WhatsApp al número de BloK de este contrato, en horario de ${dato(p.horario, '10em')}.`,
          'Las fallas del equipo o del sistema que no sean por mal uso se reparan sin costo, a distancia o con una visita.',
          'Las actualizaciones de la app y de la vigilancia inteligente se instalan solas y no tienen costo.',
          'Si el Cliente pide mover una cámara a otro lugar, BloK lo hace con una visita que cotiza antes.',
        ]))}
        ${cl(8, 'Privacidad: datos y videos', ul([
          'BloK guarda solo lo necesario para dar el servicio: las cuentas de la app, las fotos de las caras que la familia registra (solo para reconocerlas), el historial de los últimos eventos (quién llegó y a qué hora) y los datos de contacto del Cliente.',
          'Los videos de alarma llegan directo al celular del Cliente, protegidos. BloK no se queda con una copia.',
          'BloK no vende ni presta los datos del Cliente. Su personal técnico entra a la cuenta del Cliente solo cuando él lo pide para resolver una falla.',
          'El Cliente puede quitar personas de su familia en la app y pedir que se borren sus datos cuando quiera. Al terminar el contrato, BloK borra las caras, el historial y las cuentas en un máximo de 30 días.',
          'BloK entrega información a las autoridades solo si se lo ordena un juez o la ley.',
        ]))}
        ${cl(9, 'Cambios al servicio y al precio', '<p>BloK puede mejorar el servicio y la app. Si cambia el precio o algo importante, avisa al Cliente con 30 días de anticipación. Si el Cliente no está de acuerdo, puede cancelar sin pagar nada extra, aunque no se hayan cumplido los 12 meses.</p>')}
        ${cl(10, 'Cuándo puede terminar BloK el contrato', '<p>Si el Cliente tiene más de 30 días de atraso, usa el servicio para algo ilegal, daña el equipo a propósito o no deja revisarlo. BloK avisa por escrito antes de terminarlo. En ese caso el Cliente paga lo pendiente y, si no se han cumplido los 12 meses, las cuotas que falten.</p>')}
        ${cl(11, 'Avisos entre las partes', '<p>Valen los mensajes por WhatsApp y por correo a los números y correos de este contrato. Cada parte avisa a la otra si cambia los suyos.</p>')}
        ${cl(12, 'Leyes y desacuerdos', `<p>Este contrato se rige por las leyes de Honduras. Si hay un desacuerdo, las partes primero buscan resolverlo hablando, y el Cliente conserva todos sus derechos como consumidor. Si no hay acuerdo, se acude a los juzgados de ${dato(p.juzgados, '9em')}.</p>`)}
      </div>
      <p class="d-lugar">Firmamos dos copias iguales, una para cada parte, en ${dato(d.lugar, '9em')} el ${dato(d.fecha, '9em')}.</p>
      ${firmas(p, c)}
      <div class="d-pie"><span>BloK · Contrato de servicio N.º ${esc(numero)}</span><span>Versión 1 · diciembre de 2026</span></div>
    </article>`;

    const valor = (x) => (x ? esc(lempiras(x)) : '');
    const comodato = `<article class="d-hoja">
      ${cabeza('Contrato de', 'comodato', 'El préstamo del equipo BloK', numero, d.fecha)}
      ${resumen([
        ['caja', 'El equipo es de BloK. Te lo prestamos sin costo mientras tengas el servicio.'],
        ['casa', 'Cuídalo como si fuera tuyo y déjalo donde lo instalamos.'],
        ['cambio', 'Si falla por el uso normal, lo arreglamos o lo cambiamos gratis.'],
        ['devolver', 'Si se pierde o se daña por mal uso, se paga. Al terminar, lo devuelves.'],
      ], true)}
      <h2>Quiénes firman</h2>
      <div class="d-partes">
        <div class="d-parte"><h3>BloK <small>(presta el equipo)</small></h3>${filaDato('Nombre completo', p.nombre)}${filaDato('DNI', p.dni)}</div>
        <div class="d-parte"><h3>El Cliente <small>(recibe el equipo)</small></h3>${filaDato('Nombre completo', c.nombre)}${filaDato('DNI', c.dni)}</div>
      </div>
      <p class="d-nota">En este contrato, «BloK» es la persona que firma como proveedor, dueña del equipo, que trabaja con el nombre comercial BloK.</p>
      <div class="d-campo d-ancho"><span>Dirección donde queda instalado el equipo</span>${dato(c.direccion, '100%')}</div>

      <h2>El equipo que BloK presta</h2>
      <table class="d-tabla">
        <thead><tr><th>Equipo</th><th>Cantidad</th><th>Número de serie</th><th>Valor de reposición</th></tr></thead>
        <tbody>
          <tr><td>Cámara BloK<small>Con sirena, visión de noche y audio</small></td><td>${esc(camaras)}</td><td></td><td>${valor(v.camara)}${v.camara && camaras > 1 ? '<small>cada una</small>' : ''}</td></tr>
          <tr><td>Mini router</td><td>1</td><td></td><td>${valor(v.router)}</td></tr>
          <tr><td>Accesorios<small>Fuentes de poder, cables y soportes</small></td><td></td><td></td><td>${valor(v.accesorios)}</td></tr>
          <tr><td>&nbsp;</td><td></td><td></td><td></td></tr>
        </tbody>
      </table>
      <p class="d-nota">El valor de reposición es lo que cuesta hoy reponer cada pieza. Solo se cobra en los casos de la condición 6.</p>

      <h2>Las condiciones</h2>
      <div class="d-clausulas">
        ${cl(1, 'Qué es este contrato', '<p>BloK presta al Cliente, sin costo, el equipo de la tabla para que lo use con el servicio BloK en la dirección de instalación. Es un comodato, es decir, un préstamo de uso. El equipo sigue siendo de BloK: el pago mensual es por el servicio, no por el equipo, y el Cliente no se vuelve dueño por usarlo ni por el tiempo que pase.</p>')}
        ${cl(2, 'Cuánto dura', '<p>Mientras esté vigente el contrato de servicio con el mismo número. Termina cuando termina el servicio, por cualquier causa.</p>')}
        ${cl(3, 'Cómo se usa', '<p>Solo en la dirección de instalación y para el servicio BloK. El Cliente no puede moverlo de lugar, abrirlo, cambiar su configuración, conectarlo a otros sistemas, prestarlo, alquilarlo, venderlo ni empeñarlo, ni quitarle etiquetas o números de serie. Si quiere moverlo, lo hace BloK.</p>')}
        ${cl(4, 'Cómo se cuida', '<p>El Cliente cuida el equipo con esmero, lo mantiene conectado a la luz y protegido de golpes y de manos ajenas. Avisa a BloK en un máximo de 2 días si se daña, falla, se pierde o se lo roban.</p>')}
        ${cl(5, 'Fallas y desgaste normal', '<p>BloK repara o cambia sin costo el equipo que falle por uso normal, desgaste o defecto de fábrica. Tampoco cobra los daños por desastres naturales o descargas eléctricas, si el Cliente avisó a tiempo y no hubo mal uso.</p>')}
        ${cl(6, 'Pérdida, mal uso y robo', ul([
          'Si el equipo se pierde, o se daña por mal uso, golpes, líquidos o porque lo manipuló alguien que no es de BloK, el Cliente paga su valor de reposición.',
          'Si se lo roban, el Cliente pone la denuncia ante la Policía o el Ministerio Público, da una copia a BloK y paga la mitad del valor de reposición. Sin denuncia, paga el valor completo.',
        ]))}
        ${cl(7, 'Revisiones', '<p>El Cliente deja que BloK revise el equipo cuando haga falta, con aviso previo.</p>')}
        ${cl(8, 'Devolución', '<p>Al terminar, BloK pasa a retirar el equipo sin costo, en una fecha acordada dentro de los 10 días hábiles siguientes. El Cliente lo entrega completo y en buen estado, salvo el desgaste normal. Si no lo devuelve o falta algo, paga el valor de reposición de lo que falte.</p>')}
        ${cl(9, 'Leyes', '<p>Este contrato se rige por las normas del comodato del Código Civil de Honduras y, en lo que aplique, por el contrato de servicio.</p>')}
      </div>
      <p class="d-lugar">Firmamos dos copias iguales, una para cada parte, en ${dato(d.lugar, '9em')} el ${dato(d.fecha, '9em')}.</p>
      ${firmas(p, c)}
      <div class="d-acta"><h3>Acta de entrega</h3><p>El equipo de la tabla se entregó instalado y funcionando el ${dato(d.instalacionFecha, '9em')}.</p>
        <div class="d-firmas d-firmas--chicas"><div class="d-firma"><div class="d-linea"></div><span>Técnico de BloK</span></div><div class="d-firma"><div class="d-linea"></div><span>El Cliente</span></div></div></div>
      <div class="d-acta"><h3>Acta de devolución</h3><p>BloK recibió el equipo el ${dato('', '9em')}. &nbsp;${caja()} Completo y en buen estado &nbsp; ${caja()} Con faltantes o daños: ${dato('', '12em')}</p>
        <div class="d-firmas d-firmas--chicas"><div class="d-firma"><div class="d-linea"></div><span>Por BloK</span></div><div class="d-firma"><div class="d-linea"></div><span>El Cliente</span></div></div></div>
      <div class="d-pie"><span>BloK · Contrato de comodato N.º ${esc(numero)}</span><span>Versión 1 · diciembre de 2026</span></div>
    </article>`;

    return `<div class="doc doc-contrato">${servicio}${comodato}</div>`;
  }

  /* ---------- Recibo de pago (original para el cliente y copia para BloK, en una hoja carta) ---------- */
  // d = { numero, fecha, monto, cliente: {nombre, dni}, contrato, conceptos: [texto], metodo, referencia, proximo,
  //       proveedor: {nombre, telefono} }
  function recibo(d) {
    const p = d.proveedor || {}, c = d.cliente || {};
    const uno = (rotulo) => `<article class="d-recibo">
      <header class="d-cabeza">
        <span class="d-logo">${SVG.logo}</span>
        <div><h1>Recibo de <span class="d-esp">pago</span></h1><p class="d-sub"><span class="d-copia">${rotulo}</span></p></div>
        <div class="d-num"><span>N.º <b class="d-grande">${esc(num4(d.numero))}</b></span><span>Fecha ${dato(d.fecha, '8em')}</span></div>
      </header>
      <div class="d-cuerpo">
        <div class="d-col">
          <div class="d-campo"><span>Recibí de</span>${dato(c.nombre, '100%')}</div>
          <div class="d-dos"><div class="d-campo"><span>DNI</span>${dato(c.dni, '100%')}</div><div class="d-campo"><span>Contrato N.º</span>${dato(num4(d.contrato), '100%')}</div></div>
          <div class="d-campo"><span>Forma de pago</span>${dato([d.metodo, d.referencia].filter(Boolean).join(' · '), '100%')}</div>
        </div>
        <div class="d-total"><span class="d-et">Total recibido</span>
          <div class="d-monto"><span>L</span>${esc(Number(d.monto || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))}</div>
          <div class="d-letras">${esc(letras(d.monto))}</div></div>
      </div>
      <div class="d-concepto"><span class="d-et">Por concepto de</span>${(d.conceptos || []).map((t) => `<span class="d-item">${esc(t)}</span>`).join('') || dato('', '20em')}</div>
      <div class="d-pie-recibo">
        <div class="d-firma"><div class="d-linea"></div><b>Recibió: BloK</b><span>${dato(p.nombre, '14em')}</span></div>
        <div class="d-aviso"><span><strong>Próximo pago:</strong> ${dato(d.proximo, '9em')}</span>
          <span>WhatsApp de BloK: ${dato(p.telefono, '9em')}</span><span>Comprobante de pago. No es factura.</span></div>
      </div>
    </article>`;
    return `<div class="doc doc-recibo">${uno('Original · para el cliente')}<div class="d-corte">${ic('tijera')}Cortar aquí</div>${uno('Copia · para BloK')}</div>`;
  }

  /* ---------- Recibo como imagen (para mandarlo por WhatsApp): uno solo, sin copia ni línea para cortar ---------- */
  // Se dibuja en un lienzo (no depende de librerías y sale igual en iPhone y Android). 1080 px de ancho.
  const ESCUDO = 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z';
  async function reciboImagen(d) {
    const p = d.proveedor || {}, c = d.cliente || {};
    if (document.fonts && document.fonts.load) {
      await Promise.all(['500 40px Outfit', '600 40px Outfit', '400 40px Outfit', 'italic 64px "Instrument Serif"']
        .map((f) => document.fonts.load(f).catch(() => null)));
    }
    const W = 1080, M = 56, A = W - 2 * M;
    const lienzo = document.createElement('canvas');
    lienzo.width = W; lienzo.height = 2400;
    const x = lienzo.getContext('2d');
    const OUT = (peso, tam) => `${peso} ${tam}px Outfit, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
    const caja = (X, Y, w, h, r) => {
      x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r);
      x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath();
    };
    const lineas = (texto, ancho) => {
      const out = [];
      let linea = '';
      for (const palabra of String(texto).split(/\s+/).filter(Boolean)) {
        const prueba = linea ? linea + ' ' + palabra : palabra;
        if (linea && x.measureText(prueba).width > ancho) { out.push(linea); linea = palabra; } else linea = prueba;
      }
      if (linea) out.push(linea);
      return out;
    };
    const texto = (t, X, Y, fuente, color, alinear = 'left') => { x.font = fuente; x.fillStyle = color; x.textAlign = alinear; x.fillText(t, X, Y); };
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, lienzo.height);
    x.textBaseline = 'alphabetic';
    let y = M;

    // encabezado negro con el logo, «Recibo de pago», el número y la fecha
    const hH = 214;
    caja(M, y, A, hH, 40); x.fillStyle = '#000'; x.fill();
    x.save(); caja(M, y, A, hH, 40); x.clip();
    const g = x.createRadialGradient(W - M - 40, y + hH + 30, 0, W - M - 40, y + hH + 30, 340);
    g.addColorStop(0, 'rgba(46,217,1,0.36)'); g.addColorStop(1, 'rgba(46,217,1,0)');
    x.fillStyle = g; x.fillRect(M, y, A, hH); x.restore();
    const L = 100, lx = M + 34, ly = y + (hH - L) / 2;
    caja(lx, ly, L, L, 25); x.fillStyle = '#000'; x.fill(); x.strokeStyle = 'rgba(255,255,255,0.2)'; x.lineWidth = 2; x.stroke();
    x.save(); x.translate(lx + L / 2 - 30, ly + L / 2 - 30); x.scale(60 / 24, 60 / 24);
    x.fillStyle = '#2ed901'; x.fill(new Path2D(ESCUDO));
    x.strokeStyle = '#000'; x.lineWidth = 2.4; x.lineCap = 'round'; x.lineJoin = 'round'; x.stroke(new Path2D('m9 12 2 2 4-4')); x.restore();
    const tx = lx + L + 28;
    texto('Recibo de', tx, y + 112, OUT(500, 58), '#fff');
    const tw = x.measureText('Recibo de ').width;
    texto('pago', tx + tw, y + 112, 'italic 66px "Instrument Serif", Georgia, serif', '#2ed901');
    texto('Comprobante de pago', tx, y + 156, OUT(400, 26), '#b8b8b8');
    const der = W - M - 34;
    if (d.numero) {
      texto(num4(d.numero), der, y + 98, OUT(600, 46), '#fff', 'right');
      const nw = x.measureText(num4(d.numero)).width;
      texto('N.º', der - nw - 12, y + 98, OUT(400, 26), '#b8b8b8', 'right');
    }
    if (d.fecha) texto(d.fecha, der, y + 150, OUT(500, 28), '#fff', 'right');
    y += hH + 26;

    // el total, protagonista
    x.font = OUT(400, 30);
    const enLetras = lineas(letras(d.monto), A - 80);
    const tH = 70 + 130 + 24 + enLetras.length * 42 + 30;
    caja(M, y, A, tH, 40); x.fillStyle = '#000'; x.fill();
    texto('Total recibido', M + 40, y + 58, OUT(400, 28), '#b8b8b8');
    texto('L', M + 40, y + 182, OUT(600, 70), '#2ed901');
    const lw = x.measureText('L ').width;
    texto(Number(d.monto || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), M + 40 + lw + 6, y + 182, OUT(600, 118), '#fff');
    x.fillStyle = 'rgba(255,255,255,0.3)'; x.fillRect(M + 40, y + 212, A - 80, 2);
    enLetras.forEach((l, i) => texto(l, M + 40, y + 256 + i * 42, OUT(400, 30), '#e6e6e6'));
    y += tH + 34;

    // los datos: solo los que tienen algo (en la imagen no se deja nada para llenar a mano)
    const campo = (rotulo, valor, X, ancho) => {
      texto(rotulo, X, y + 28, OUT(400, 26), '#4f5151');
      x.font = OUT(500, 36);
      const ls = lineas(valor, ancho);
      ls.forEach((l, i) => texto(l, X, y + 76 + i * 44, OUT(500, 36), '#0a0a0a'));
      return 76 + (ls.length - 1) * 44;
    };
    const raya = (alto) => { x.fillStyle = '#e2e2e2'; x.fillRect(M, y + alto + 18, A, 2); };
    let alto = campo('Recibí de', c.nombre || '—', M, A); raya(alto); y += alto + 40;
    const dos = [['DNI', c.dni], ['Contrato N.º', num4(d.contrato)]].filter(([, v]) => v);
    if (dos.length) {
      const media = (A - 30) / 2;
      alto = Math.max(...dos.map(([r, v], i) => campo(r, v, M + i * (media + 30), media)));
      raya(alto); y += alto + 40;
    }
    const forma = [d.metodo, d.referencia].filter(Boolean).join(' · ');
    if (forma) { alto = campo('Forma de pago', forma, M, A); raya(alto); y += alto + 40; }

    // por concepto de
    x.font = OUT(500, 34);
    const conceptos = lineas((d.conceptos || []).join(' · ') || '—', A - 72);
    const cH = 56 + conceptos.length * 46 + 26;
    caja(M, y, A, cH, 30); x.fillStyle = '#ededed'; x.fill();
    texto('Por concepto de', M + 36, y + 46, OUT(400, 26), '#4f5151');
    conceptos.forEach((l, i) => texto(l, M + 36, y + 96 + i * 46, OUT(500, 34), '#0a0a0a'));
    y += cH + 36;

    // pie: próximo pago, quién recibió y el aviso
    if (d.proximo) { texto('Próximo pago:', M, y + 30, OUT(600, 30), '#0a0a0a'); const pw = x.measureText('Próximo pago: ').width; texto(d.proximo, M + pw, y + 30, OUT(400, 30), '#0a0a0a'); y += 48; }
    texto(['Recibió: BloK', p.nombre].filter(Boolean).join(' · '), M, y + 30, OUT(400, 28), '#4f5151'); y += 44;
    if (p.telefono) { texto('WhatsApp de BloK: ' + p.telefono, M, y + 30, OUT(400, 28), '#4f5151'); y += 44; }
    texto('Comprobante de pago. No es factura.', M, y + 30, OUT(400, 24), '#8a8a8a'); y += 30 + M;

    const final = document.createElement('canvas');
    final.width = W; final.height = Math.ceil(y);
    final.getContext('2d').drawImage(lienzo, 0, 0);
    return new Promise((ok, mal) => final.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo hacer la imagen'))), 'image/png'));
  }

  window.BlokDocs = { contrato, recibo, reciboImagen, letras };
})();
