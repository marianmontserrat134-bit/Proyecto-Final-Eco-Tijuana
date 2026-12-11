let usuarioActual = null;
let solicitudesActuales = [];
let fechaCalendario = new Date();
let fechaSeleccionada = null;
let toastTimer;

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);

function escapar(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, caracter => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[caracter]));
}

async function api(url, opciones = {}) {
  const respuesta = await fetch(url, opciones);
  const tipo = respuesta.headers.get('content-type') || '';
  if (!respuesta.ok) {
    let mensaje = 'Ocurrió un error.';
    if (tipo.includes('application/json')) {
      const datos = await respuesta.json();
      mensaje = datos.error || mensaje;
    } else {
      mensaje = await respuesta.text();
    }
    throw new Error(mensaje);
  }
  if (tipo.includes('application/json')) return respuesta.json();
  return respuesta;
}

function mostrarToast(mensaje) {
  const toast = $('#toast');
  if (!toast) return;
  toast.textContent = mensaje;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3400);
}

function cambiarSeccion(nombre) {
  
    if (usuarioActual?.tipo_usuario === 'admin' && nombre === 'recoleccion') {
    nombre = 'administracion';
  }

  if (nombre !== 'inicio' && !usuarioActual) {
    window.location.href = '/login';
    return;
  }
  if (nombre === 'administracion' && usuarioActual?.tipo_usuario !== 'admin') {
    mostrarToast('Esta sección es exclusiva del administrador.');
    return;
  }
  $$('.page-section').forEach(seccion => seccion.classList.remove('active-section'));
  const destino = $(`#section-${nombre}`);
  if (destino) destino.classList.add('active-section');
  $$('.nav-link').forEach(boton => boton.classList.toggle('active', boton.dataset.section === nombre));
  $('#mainNav')?.classList.remove('open');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (nombre === 'materiales') cargarMateriales();
  if (nombre === 'recoleccion') cargarRecoleccion();
  if (nombre === 'ubicaciones') cargarCentros();
  if (nombre === 'aprende') cargarPreguntas();
  if (nombre === 'administracion') cargarAdministracion();
}

async function cargarNavbar() {
  try {
    const respuesta = await fetch('/navbar.html');
    $('#navbarContainer').innerHTML = await respuesta.text();
    $('#menuToggle').addEventListener('click', () => $('#mainNav').classList.toggle('open'));
    $$('.nav-link').forEach(boton => boton.addEventListener('click', () => cambiarSeccion(boton.dataset.section)));
    $('#loginLink').classList.toggle('hidden', !!usuarioActual);
    $('#logoutButton').classList.toggle('hidden', !usuarioActual);
    $('#userGreeting').textContent = usuarioActual ? `Hola, ${usuarioActual.nombre_usuario}` : '';
   $$('.admin-only').forEach(elemento => elemento.classList.toggle('hidden', usuarioActual?.tipo_usuario !== 'admin'));

    if (usuarioActual?.tipo_usuario === 'admin') {
      const enlaceRecoleccion = $('[data-section="recoleccion"]');
      const enlaceAdministracion = $('[data-section="administracion"]');

      enlaceRecoleccion.textContent = 'Administración';
      enlaceRecoleccion.dataset.section = 'administracion';
      enlaceAdministracion.classList.add('hidden');
    }

    $('#logoutButton').addEventListener('click', async () => {
      try {
        await fetch('/logout', { method: 'POST' });
        window.location.href = '/';
      } catch { mostrarToast('No se pudo cerrar la sesión.'); }
    });
  } catch (error) { console.error('No se pudo cargar la navegación', error); }
}

async function cargarUsuario() {
  try { usuarioActual = await api('/api/me'); }
  catch { usuarioActual = null; }
}

async function cargarMateriales() {
  if (!usuarioActual) return;
  try {
    const materiales = await api('/api/materiales');
    $('#materialsGrid').innerHTML = materiales.map((m, i) => `
      <article class="material-card"><div class="material-symbol">${['♧','▤','▧','◇','◉','⚙'][i % 6]}</div>
      <h3>${escapar(m.nombre)}</h3><p>${escapar(m.descripcion || 'Material reciclable.')}</p>
      <small>Recomendación: ${escapar(m.instrucciones || 'Consulta las indicaciones del centro receptor.')}</small>${usuarioActual?.tipo_usuario === 'admin' ? `<button class="table-action delete-material" data-id="${m.id}">Eliminar material</button>` : ''}</article>`).join('') || '<p>No hay materiales disponibles.</p>';
    $('#requestMaterial').innerHTML = '<option value="">Selecciona un material</option>' + materiales.map(m => `<option value="${m.id}">${escapar(m.nombre)}</option>`).join('');
    $$('.delete-material').forEach(b => b.addEventListener('click', async () => { if (!confirm('¿Eliminar este material? Si tiene solicitudes relacionadas, MySQL impedirá eliminarlo.')) return; try { const r = await api(`/api/materiales/${b.dataset.id}`, { method: 'DELETE' }); mostrarToast(r.mensaje); cargarMateriales(); } catch (e) { mostrarToast(e.message); } }));
    $('#centerMaterials').innerHTML = materiales.map(m => `<option value="${m.id}">${escapar(m.nombre)}</option>`).join('');
  } catch (error) { mostrarToast(error.message); }
}

async function cargarRecoleccion() {
  if (!usuarioActual) return;
  try {
    await cargarMateriales();
    solicitudesActuales = await api('/api/solicitudes');
    renderizarSolicitudes();
    renderizarCalendario();
  } catch (error) { mostrarToast(error.message); }
}

function renderizarSolicitudes() {
  const contenedor = $('#myRequests');
  if (!solicitudesActuales.length) {
    contenedor.innerHTML = '<p class="detail-empty">Todavía no tienes solicitudes registradas.</p>';
    return;
  }
  contenedor.innerHTML = solicitudesActuales.map(s => `
    <div class="request-item"><div><strong>${escapar(s.material)} · ${Number(s.cantidad).toLocaleString('es-MX')} kg</strong>
    <small>${escapar(s.colonia)} · ${s.fecha_programada ? `Fecha: ${escapar(s.fecha_programada)}` : 'Sin fecha programada'}</small></div>
    <span class="status-pill status-${escapar(s.estado)}">${escapar(s.estado)}</span></div>`).join('');
}

function renderizarCalendario() {
  const anio = fechaCalendario.getFullYear();
  const mes = fechaCalendario.getMonth();
  $('#calendarMonth').textContent = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric' }).format(fechaCalendario);
  const primerDia = new Date(anio, mes, 1).getDay();
  const diasMes = new Date(anio, mes + 1, 0).getDate();
  const diasPrevios = new Date(anio, mes, 0).getDate();
  const hoy = new Date();
  const hoyClave = `${hoy.getFullYear()}-${String(hoy.getMonth()+1).padStart(2,'0')}-${String(hoy.getDate()).padStart(2,'0')}`;
  let html = '';
  for (let i = 0; i < 42; i++) {
    let numero, fecha, otro = false;
    if (i < primerDia) { numero = diasPrevios - primerDia + i + 1; fecha = new Date(anio, mes - 1, numero); otro = true; }
    else if (i >= primerDia + diasMes) { numero = i - primerDia - diasMes + 1; fecha = new Date(anio, mes + 1, numero); otro = true; }
    else { numero = i - primerDia + 1; fecha = new Date(anio, mes, numero); }
    const clave = `${fecha.getFullYear()}-${String(fecha.getMonth()+1).padStart(2,'0')}-${String(fecha.getDate()).padStart(2,'0')}`;
    const eventos = solicitudesActuales.filter(s => s.fecha_programada === clave);
    const clases = [otro ? 'other-month' : '', clave === hoyClave ? 'today' : '', clave === fechaSeleccionada ? 'selected' : '', eventos.some(e=>e.estado==='Programada') ? 'has-scheduled' : '', eventos.some(e=>e.estado==='Pendiente') ? 'has-pending' : '', eventos.some(e=>e.estado==='Recolectada') ? 'has-done' : ''].filter(Boolean).join(' ');
    html += `<button class="calendar-day ${clases}" data-date="${clave}" type="button">${numero}</button>`;
  }
  $('#calendarDays').innerHTML = html;
  $$('.calendar-day').forEach(boton => boton.addEventListener('click', () => {
    fechaSeleccionada = boton.dataset.date;
    renderizarCalendario();
    mostrarDetalleFecha(fechaSeleccionada);
  }));
  if (fechaSeleccionada) mostrarDetalleFecha(fechaSeleccionada);
}

function mostrarDetalleFecha(fecha) {
  const eventos = solicitudesActuales.filter(s => s.fecha_programada === fecha);
  if (!eventos.length) {
    $('#calendarDetails').innerHTML = `<span class="detail-empty">No hay recolecciones programadas para ${fecha}.</span>`;
    return;
  }
  $('#calendarDetails').innerHTML = eventos.map(s => `<div class="calendar-event"><div><strong>${escapar(s.material)} · ${Number(s.cantidad)} kg</strong><small>${escapar(s.direccion)} · ${escapar(s.estado)}</small></div><span class="status-pill status-${escapar(s.estado)}">${escapar(s.estado)}</span></div>`).join('');
}

$('#requestForm').addEventListener('submit', async event => {
  event.preventDefault();
  const datos = Object.fromEntries(new FormData(event.target).entries());
  try {
    const resultado = await api('/api/solicitudes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
    mostrarToast(resultado.mensaje);
    event.target.reset();
    await cargarRecoleccion();
  } catch (error) { mostrarToast(error.message); }
});

$('#prevMonth').addEventListener('click', () => { fechaCalendario.setMonth(fechaCalendario.getMonth()-1); renderizarCalendario(); });
$('#nextMonth').addEventListener('click', () => { fechaCalendario.setMonth(fechaCalendario.getMonth()+1); renderizarCalendario(); });
$('#refreshRequests').addEventListener('click', cargarRecoleccion);

async function cargarCentros() {
  if (!usuarioActual) return;
  try {
    const q = encodeURIComponent($('#centerSearch').value || '');
    const centros = await api(`/api/centros?q=${q}`);
    $('#centersGrid').innerHTML = centros.map(c => `
      <article class="center-card"><div class="center-icon">⌖</div><div><h3>${escapar(c.nombre)}</h3>
      <p>${escapar(c.direccion)}, ${escapar(c.colonia)}, Tijuana.</p>
      <div class="center-meta">${c.telefono ? `Tel. ${escapar(c.telefono)}<br>` : ''}${c.horario ? `Horario: ${escapar(c.horario)}<br>` : ''}${escapar(c.descripcion || 'Confirma directamente los materiales y condiciones de recepción.')}</div>
      <div class="material-tags">${(c.materiales || 'Materiales por confirmar').split(', ').map(m => `<span class="material-tag">${escapar(m)}</span>`).join('')}</div>${usuarioActual?.tipo_usuario === 'admin' ? `<button class="table-action delete-center" data-id="${c.id}">Eliminar centro</button>` : ''}</div></article>`).join('') || '<p>No se encontraron centros. El administrador puede registrar ubicaciones.</p>';
    $$('.delete-center').forEach(b => b.addEventListener('click', async () => { if (!confirm('¿Eliminar este centro del directorio?')) return; try { const r = await api(`/api/centros/${b.dataset.id}`, { method: 'DELETE' }); mostrarToast(r.mensaje); cargarCentros(); } catch (e) { mostrarToast(e.message); } }));
  } catch (error) { mostrarToast(error.message); }
}
let buscarCentroTimer;
$('#centerSearch').addEventListener('keyup', () => { clearTimeout(buscarCentroTimer); buscarCentroTimer = setTimeout(cargarCentros, 180); });

$('#centerForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  const datos = Object.fromEntries(new FormData(form).entries());
  datos.materiales = [...form.elements.materiales.selectedOptions].map(o => Number(o.value));
  try {
    const resultado = await api('/api/centros', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
    mostrarToast(resultado.mensaje); form.reset(); cargarCentros();
  } catch (error) { mostrarToast(error.message); }
});

async function cargarPreguntas() {
  if (!usuarioActual) return;
  try {
    const preguntas = await api('/api/preguntas');
    $('#faqList').innerHTML = preguntas.map(p => `<article class="faq-item"><button class="faq-question" type="button"><span>${escapar(p.pregunta)}</span><span>＋</span></button><div class="faq-answer">${escapar(p.respuesta)}</div></article>`).join('') || '<p>No hay preguntas publicadas.</p>';
    $$('.faq-question').forEach(b => b.addEventListener('click', () => b.parentElement.classList.toggle('open')));
  } catch (error) { mostrarToast(error.message); }
}

$('#faqForm').addEventListener('submit', async event => {
  event.preventDefault();
  const datos = Object.fromEntries(new FormData(event.target).entries());
  try {
    const resultado = await api('/api/preguntas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
    mostrarToast(resultado.mensaje); event.target.reset(); cargarPreguntas();
  } catch (error) { mostrarToast(error.message); }
});

async function cargarAdministracion() {
  if (usuarioActual?.tipo_usuario !== 'admin') return;
  try {
    const [estadisticas, solicitudes, usuarios, archivos] = await Promise.all([
      api('/api/admin/estadisticas'), api('/api/solicitudes'), api('/api/admin/usuarios'), api('/api/archivos')
    ]);
    $('#statsGrid').innerHTML = `
      <article class="stat-card"><span>Solicitudes totales</span><strong>${estadisticas.solicitudes.total || 0}</strong></article>
      <article class="stat-card"><span>Pendientes</span><strong>${estadisticas.solicitudes.pendientes || 0}</strong></article>
      <article class="stat-card"><span>Programadas</span><strong>${estadisticas.solicitudes.programadas || 0}</strong></article>
      <article class="stat-card"><span>Kg recolectados</span><strong>${Number(estadisticas.peso.cantidad_recolectada || 0).toLocaleString('es-MX')}</strong></article>`;
    $('#adminRequests').innerHTML = solicitudes.map(s => `<tr><td>${escapar(s.nombre_usuario)}</td><td>${escapar(s.material)}</td><td>${escapar(s.fecha_programada || 'Sin programar')}</td><td><span class="status-pill status-${escapar(s.estado)}">${escapar(s.estado)}</span></td><td><button class="table-action" data-edit-request="${s.id}">Gestionar</button></td></tr>`).join('') || '<tr><td colspan="5">No hay solicitudes registradas.</td></tr>';
    $$('[data-edit-request]').forEach(b => b.addEventListener('click', () => abrirModalSolicitud(solicitudes.find(s => s.id == b.dataset.editRequest))));
    renderizarUsuarios(usuarios);
    $('#popularMaterials').innerHTML = estadisticas.populares.map(m => `<div class="popular-row"><span>${escapar(m.nombre)}</span><strong>${m.total_solicitudes}</strong></div>`).join('') || '<small>Sin solicitudes todavía.</small>';
    $('#aboveAverage').innerHTML = estadisticas.sobrePromedio.map(m => `<div>${escapar(m.nombre)} · ${m.total} solicitudes</div>`).join('') || 'Aún no hay materiales por encima del promedio.';
    $('#filesList').innerHTML = archivos.map(a => `<div class="simple-list-item"><span>${escapar(a.nombre)} <small>${escapar(a.extension)}</small></span><span><a href="/api/archivos/${a.id}/descargar">BD</a> · <a href="/api/archivos/${a.id}/descargar-servidor">Servidor</a></span></div>`).join('') || '<small>No hay archivos guardados.</small>';
  } catch (error) { mostrarToast(error.message); }
}

function renderizarUsuarios(usuarios) {
  $('#usersList').innerHTML = usuarios.map(u => `<div class="simple-list-item"><span>${escapar(u.nombre_usuario)}</span><small>${escapar(u.tipo_usuario)}</small></div>`).join('') || '<small>No hay usuarios.</small>';
}

let buscarUsuarioTimer;
$('#userSearch').addEventListener('keyup', () => {
  clearTimeout(buscarUsuarioTimer);
  buscarUsuarioTimer = setTimeout(async () => {
    try { const q = encodeURIComponent($('#userSearch').value); renderizarUsuarios(await api(`/api/admin/usuarios?q=${q}`)); }
    catch (error) { mostrarToast(error.message); }
  }, 180);
});

function abrirModalSolicitud(solicitud) {
  if (!solicitud) return;
  const form = $('#statusForm');
  form.elements.id.value = solicitud.id;
  form.elements.estado.value = solicitud.estado;
  form.elements.fecha_programada.value = solicitud.fecha_programada || '';
  form.elements.comentario.value = '';
  $('#modalTitle').textContent = `Solicitud #${solicitud.id} · ${solicitud.material}`;
  $('#statusModal').classList.remove('hidden');
}

$('#closeModal').addEventListener('click', () => $('#statusModal').classList.add('hidden'));
$('#statusModal').addEventListener('click', event => { if (event.target.id === 'statusModal') $('#statusModal').classList.add('hidden'); });
$('#statusForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  const datos = Object.fromEntries(new FormData(form).entries());
  const id = datos.id; delete datos.id;
  try {
    const resultado = await api(`/api/solicitudes/${id}/estado`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
    mostrarToast(resultado.mensaje); $('#statusModal').classList.add('hidden'); await cargarAdministracion();
  } catch (error) { mostrarToast(error.message); }
});

$('#refreshAdmin').addEventListener('click', cargarAdministracion);

$('#pdfForm').addEventListener('submit', async event => {
  event.preventDefault();
  const datos = new FormData(event.target);
  try {
    const resultado = await api('/api/archivos/pdf', { method: 'POST', body: datos });
    mostrarToast(resultado.mensaje); event.target.reset(); cargarAdministracion();
  } catch (error) { mostrarToast(error.message); }
});

$('#excelForm').addEventListener('submit', async event => {
  event.preventDefault();
  const datos = new FormData(event.target);
  try {
    const resultado = await api('/api/archivos/excel/importar', { method: 'POST', body: datos });
    mostrarToast(resultado.mensaje); event.target.reset(); await cargarMateriales(); await cargarAdministracion();
  } catch (error) { mostrarToast(error.message); }
});

$('#exportExcel').addEventListener('click', () => { window.location.href = '/api/archivos/excel/exportar'; });

document.addEventListener('click', event => {
  const boton = event.target.closest('[data-go]');
  if (boton) cambiarSeccion(boton.dataset.go);
});

async function iniciar() {
  await cargarUsuario();
  await cargarNavbar();
  if (usuarioActual) {
    await cargarMateriales();
    await cargarPreguntas();
    await cargarCentros();
    if (usuarioActual.tipo_usuario === 'admin') cargarAdministracion();
  }
}
iniciar();

// Alta de materiales desde el catálogo (solo administrador).
$('#materialForm').addEventListener('submit', async event => {
  event.preventDefault();
  const datos = Object.fromEntries(new FormData(event.target).entries());
  try {
    const resultado = await api('/api/materiales', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
    mostrarToast(resultado.mensaje); event.target.reset(); await cargarMateriales();
  } catch (error) { mostrarToast(error.message); }
});
