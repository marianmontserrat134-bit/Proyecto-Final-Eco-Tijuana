require('dotenv').config();

const express = require('express');
const path = require('path');
const bodyParser = require('body-parser');
const mysql = require('mysql2/promise');
const session = require('express-session');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const fs = require('fs');
const multer = require('multer');
const ExcelJS = require('exceljs');

const app = express();
const PORT = process.env.PORT || 3000;

if (!process.env.SESSION_SECRET || !process.env.DB_PASSWORD) {
  console.error('Faltan SESSION_SECRET o DB_PASSWORD en el archivo .env');
  process.exit(1);
}

// Conexión a MySQL usando las variables de entorno.

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    allowPublicKeyRetrieval: true
});



// Configuración de formularios y archivos estáticos.
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 4
  }
}));

// Configuración de archivos en memoria para guardarlos en MySQL.
const carpetaUploads = path.join(__dirname, 'uploads');
if (!fs.existsSync(carpetaUploads)) fs.mkdirSync(carpetaUploads, { recursive: true });
const almacenamiento = multer.diskStorage({
  destination: (req, file, cb) => cb(null, carpetaUploads),
  filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${path.extname(file.originalname).toLowerCase()}`)
});
const subirArchivo = multer({
  storage: almacenamiento,
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();
    const permitido =
      (extension === '.pdf' && file.mimetype === 'application/pdf') ||
      (extension === '.xlsx' && file.mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    if (!permitido) return cb(new Error('Solo se permiten archivos PDF o Excel .xlsx.'));
    cb(null, true);
  }
});

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, caracter => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[caracter]));
}

function requireLogin(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: 'Debes iniciar sesión.' });
  next();
}

function requireRole(rol) {
  return (req, res, next) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Debes iniciar sesión.' });
    if (req.session.tipoUsuario !== rol) return res.status(403).json({ error: 'No tienes permiso para realizar esta acción.' });
    next();
  };
}

function validarTexto(valor, maximo) {
  return typeof valor === 'string' && valor.trim().length > 0 && valor.trim().length <= maximo;
}

function fechaValida(fecha) {
  if (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const comprobacion = new Date(Date.UTC(anio, mes - 1, dia));
  return comprobacion.getUTCFullYear() === anio && comprobacion.getUTCMonth() === mes - 1 && comprobacion.getUTCDate() === dia;
}

function errorServidor(res, error) {
  console.error(error);
  res.status(500).json({ error: 'Ocurrió un error en el servidor. Revisa la consola.' });
}

// ============================================================
// PÁGINAS PÚBLICAS
// ============================================================
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get(['/login', '/login.html'], (req, res) => res.sendFile(path.join(__dirname, 'public', 'login.html')));
app.get(['/registro', '/registro.html'], (req, res) => res.sendFile(path.join(__dirname, 'public', 'registro.html')));

// ============================================================
// REGISTRO E INICIO DE SESIÓN
// ============================================================
app.post('/registrar', async (req, res) => {
  const nombre = typeof req.body.nombre_usuario === 'string' ? req.body.nombre_usuario.trim() : '';
  const password = req.body.password;
  if (!validarTexto(nombre, 50) || typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).send(paginaMensaje('Revisa tus datos', 'El usuario es obligatorio y la contraseña debe tener al menos 8 caracteres.', '/registro', 'Volver al registro'));
  }
  try {
    const [existentes] = await pool.query('SELECT id FROM usuarios WHERE nombre_usuario = ?', [nombre]);
    if (existentes.length) return res.status(409).send(paginaMensaje('Usuario existente', 'Ese nombre de usuario ya está registrado.', '/registro', 'Volver'));
    const hash = await bcrypt.hash(password, 10);
    await pool.query("INSERT INTO usuarios (nombre_usuario, password_hash, tipo_usuario) VALUES (?, ?, 'ciudadano')", [nombre, hash]);
    res.send(paginaMensaje('¡Cuenta creada!', 'Tu cuenta de Eco Tijuana está lista. Ya puedes iniciar sesión.', '/login', 'Iniciar sesión'));
  } catch (error) { errorServidor(res, error); }
});

app.post('/login', async (req, res) => {
  const nombre = typeof req.body.nombre_usuario === 'string' ? req.body.nombre_usuario.trim() : '';
  const password = req.body.password;
  if (!nombre || typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).send(paginaMensaje('Datos incompletos', 'Escribe tu usuario y contraseña.', '/login', 'Volver'));
  }
  try {
    const [usuarios] = await pool.query('SELECT id, nombre_usuario, password_hash, tipo_usuario FROM usuarios WHERE nombre_usuario = ?', [nombre]);
    const usuario = usuarios[0];
    if (!usuario || !(await bcrypt.compare(password, usuario.password_hash))) {
      return res.status(401).send(paginaMensaje('No pudimos iniciar sesión', 'Verifica tu usuario y contraseña.', '/login', 'Intentar de nuevo'));
    }
    req.session.regenerate(error => {
      if (error) return res.status(500).send('No se pudo iniciar la sesión.');
      req.session.userId = usuario.id;
      req.session.nombreUsuario = usuario.nombre_usuario;
      req.session.tipoUsuario = usuario.tipo_usuario;
      req.session.save(err => {
        if (err) return res.status(500).send('No se pudo guardar la sesión.');
        res.redirect('/');
      });
    });
  } catch (error) { errorServidor(res, error); }
});

app.post('/logout', requireLogin, (req, res) => {
  req.session.destroy(() => res.redirect('/'));
});

function paginaMensaje(titulo, mensaje, enlace, textoEnlace) {
  return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"><title>${escapeHtml(titulo)} | Eco Tijuana</title></head><body class="message-page"><main class="message-card"><div class="brand-mark">♻</div><h1>${escapeHtml(titulo)}</h1><p>${escapeHtml(mensaje)}</p><a class="btn btn-primary" href="${escapeHtml(enlace)}">${escapeHtml(textoEnlace)}</a></main></body></html>`;
}

// ============================================================
// API: INFORMACIÓN DE SESIÓN
// ============================================================
app.get('/api/me', requireLogin, (req, res) => {
  res.json({ id: req.session.userId, nombre_usuario: req.session.nombreUsuario, tipo_usuario: req.session.tipoUsuario });
});

// ============================================================
// API: MATERIALES
// ============================================================
app.get('/api/materiales', requireLogin, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, nombre, descripcion, instrucciones FROM materiales WHERE activo = 1 ORDER BY nombre');
    res.json(rows);
  } catch (error) { errorServidor(res, error); }
});

app.post('/api/materiales', requireRole('admin'), async (req, res) => {
  const { nombre, descripcion, instrucciones } = req.body;
  if (!validarTexto(nombre, 80)) return res.status(400).json({ error: 'Escribe un nombre válido.' });
  try {
    await pool.query('INSERT INTO materiales (nombre, descripcion, instrucciones) VALUES (?, ?, ?)', [nombre.trim(), descripcion || null, instrucciones || null]);
    res.json({ mensaje: 'Material registrado.' });
  } catch (error) { errorServidor(res, error); }
});

app.put('/api/materiales/:id', requireRole('admin'), async (req, res) => {
  const { nombre, descripcion, instrucciones, activo } = req.body;
  if (!validarTexto(nombre, 80)) return res.status(400).json({ error: 'Nombre no válido.' });
  try {
    const [result] = await pool.query('UPDATE materiales SET nombre=?, descripcion=?, instrucciones=?, activo=? WHERE id=?', [nombre.trim(), descripcion || null, instrucciones || null, activo ? 1 : 0, req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Material no encontrado.' });
    res.json({ mensaje: 'Material actualizado.' });
  } catch (error) { errorServidor(res, error); }
});

app.delete('/api/materiales/:id', requireRole('admin'), async (req, res) => {
  try {
    const [result] = await pool.query('DELETE FROM materiales WHERE id=?', [req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Material no encontrado.' });
    res.json({ mensaje: 'Material eliminado.' });
  } catch (error) { errorServidor(res, error); }
});

// ============================================================
// API: DIRECTORIO DE CENTROS Y BÚSQUEDA EN TIEMPO REAL
// ============================================================
app.get('/api/centros', requireLogin, async (req, res) => {
  const busqueda = typeof req.query.q === 'string' ? `%${req.query.q.trim()}%` : '%%';
  try {
    const [rows] = await pool.query(
      `SELECT c.id, c.nombre, c.direccion, c.colonia, c.telefono, c.horario, c.descripcion,
       GROUP_CONCAT(m.nombre ORDER BY m.nombre SEPARATOR ', ') AS materiales
       FROM centros_reciclaje c
       LEFT JOIN centro_materiales cm ON cm.centro_id=c.id
       LEFT JOIN materiales m ON m.id=cm.material_id
       WHERE c.activo=1 AND (c.nombre LIKE ? OR c.colonia LIKE ? OR c.direccion LIKE ? OR m.nombre LIKE ?)
       GROUP BY c.id ORDER BY c.nombre`, [busqueda, busqueda, busqueda, busqueda]);
    res.json(rows);
  } catch (error) { errorServidor(res, error); }
});

app.post('/api/centros', requireRole('admin'), async (req, res) => {
  const { nombre, direccion, colonia, telefono, horario, descripcion, materiales } = req.body;
  if (!validarTexto(nombre, 120) || !validarTexto(direccion, 200) || !validarTexto(colonia, 100)) return res.status(400).json({ error: 'Nombre, dirección y colonia son obligatorios.' });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query('INSERT INTO centros_reciclaje (nombre,direccion,colonia,telefono,horario,descripcion) VALUES (?,?,?,?,?,?)', [nombre.trim(), direccion.trim(), colonia.trim(), telefono || null, horario || null, descripcion || null]);
    if (Array.isArray(materiales)) {
      for (const materialId of materiales) await conn.query('INSERT IGNORE INTO centro_materiales (centro_id,material_id) VALUES (?,?)', [result.insertId, materialId]);
    }
    await conn.commit();
    res.json({ mensaje: 'Centro registrado.' });
  } catch (error) { await conn.rollback(); errorServidor(res, error); }
  finally { conn.release(); }
});

app.put('/api/centros/:id', requireRole('admin'), async (req, res) => {
  const { nombre, direccion, colonia, telefono, horario, descripcion, materiales, activo } = req.body;
  if (!validarTexto(nombre, 120) || !validarTexto(direccion, 200) || !validarTexto(colonia, 100)) return res.status(400).json({ error: 'Datos del centro no válidos.' });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('UPDATE centros_reciclaje SET nombre=?,direccion=?,colonia=?,telefono=?,horario=?,descripcion=?,activo=? WHERE id=?', [nombre.trim(), direccion.trim(), colonia.trim(), telefono || null, horario || null, descripcion || null, activo ? 1 : 0, req.params.id]);
    await conn.query('DELETE FROM centro_materiales WHERE centro_id=?', [req.params.id]);
    if (Array.isArray(materiales)) for (const materialId of materiales) await conn.query('INSERT IGNORE INTO centro_materiales (centro_id,material_id) VALUES (?,?)', [req.params.id, materialId]);
    await conn.commit();
    res.json({ mensaje: 'Centro actualizado.' });
  } catch (error) { await conn.rollback(); errorServidor(res, error); }
  finally { conn.release(); }
});

app.delete('/api/centros/:id', requireRole('admin'), async (req, res) => {
  try {
    const [result] = await pool.query('DELETE FROM centros_reciclaje WHERE id=?', [req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Centro no encontrado.' });
    res.json({ mensaje: 'Centro eliminado.' });
  } catch (error) { errorServidor(res, error); }
});

// ============================================================
// API: SOLICITUDES Y CALENDARIO
// ============================================================
app.get('/api/solicitudes', requireLogin, async (req, res) => {
  try {
    let sql = 'SELECT s.id,s.material_id,m.nombre AS material,s.colonia,s.direccion,s.cantidad,s.observaciones,s.estado,s.fecha_solicitud,s.fecha_programada,s.fecha_actualizacion,u.nombre_usuario FROM solicitudes s JOIN materiales m ON m.id=s.material_id JOIN usuarios u ON u.id=s.usuario_id';
    const params = [];
    if (req.session.tipoUsuario !== 'admin') { sql += ' WHERE s.usuario_id=?'; params.push(req.session.userId); }
    sql += ' ORDER BY COALESCE(s.fecha_programada, DATE(s.fecha_solicitud)) DESC, s.id DESC';
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (error) { errorServidor(res, error); }
});

app.post('/api/solicitudes', requireRole('ciudadano'), async (req, res) => {
  const { material_id, colonia, direccion, cantidad, observaciones } = req.body;
  const numero = Number(cantidad);
  if (!material_id || !validarTexto(colonia, 100) || !validarTexto(direccion, 200) || !Number.isFinite(numero) || numero <= 0) {
    return res.status(400).json({ error: 'Completa material, colonia, dirección y una cantidad mayor a cero.' });
  }
  try {
    await pool.query('INSERT INTO solicitudes (usuario_id,material_id,colonia,direccion,cantidad,observaciones) VALUES (?,?,?,?,?,?)', [req.session.userId, material_id, colonia.trim(), direccion.trim(), numero, observaciones || null]);
    res.json({ mensaje: 'Tu solicitud fue registrada.' });
  } catch (error) { errorServidor(res, error); }
});

// Cambio de estado + historial dentro de una transacción.
app.put('/api/solicitudes/:id/estado', requireRole('admin'), async (req, res) => {
  const { estado, fecha_programada, comentario } = req.body;
  const estados = ['Pendiente', 'Programada', 'Recolectada', 'Cancelada'];
  if (!estados.includes(estado)) return res.status(400).json({ error: 'Estado no válido.' });
  if (estado === 'Programada' && !fechaValida(fecha_programada)) return res.status(400).json({ error: 'Selecciona una fecha válida para programar.' });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT estado FROM solicitudes WHERE id=? FOR UPDATE', [req.params.id]);
    if (!rows.length) { await conn.rollback(); return res.status(404).json({ error: 'Solicitud no encontrada.' }); }
    const anterior = rows[0].estado;
    await conn.query('UPDATE solicitudes SET estado=?, fecha_programada=? WHERE id=?', [estado, estado === 'Programada' ? fecha_programada : (fecha_programada || null), req.params.id]);
    await conn.query('INSERT INTO historial_solicitudes (solicitud_id,usuario_admin_id,estado_anterior,estado_nuevo,comentario) VALUES (?,?,?,?,?)', [req.params.id, req.session.userId, anterior, estado, comentario || null]);
    await conn.commit();
    res.json({ mensaje: 'Estado de solicitud actualizado y guardado en el historial.' });
  } catch (error) { await conn.rollback(); errorServidor(res, error); }
  finally { conn.release(); }
});

app.get('/api/solicitudes/:id/historial', requireLogin, async (req, res) => {
  try {
    let sql = 'SELECT h.estado_anterior,h.estado_nuevo,h.fecha_cambio,h.comentario,u.nombre_usuario AS administrador FROM historial_solicitudes h JOIN usuarios u ON u.id=h.usuario_admin_id JOIN solicitudes s ON s.id=h.solicitud_id WHERE h.solicitud_id=?';
    const params = [req.params.id];
    if (req.session.tipoUsuario !== 'admin') { sql += ' AND s.usuario_id=?'; params.push(req.session.userId); }
    sql += ' ORDER BY h.fecha_cambio DESC';
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (error) { errorServidor(res, error); }
});

// ============================================================
// API: PREGUNTAS FRECUENTES
// ============================================================
app.get('/api/preguntas', requireLogin, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id,pregunta,respuesta,categoria FROM preguntas_frecuentes WHERE activo=1 ORDER BY categoria,pregunta');
    res.json(rows);
  } catch (error) { errorServidor(res, error); }
});

app.post('/api/preguntas', requireRole('admin'), async (req, res) => {
  const { pregunta, respuesta, categoria } = req.body;
  if (!validarTexto(pregunta, 255) || !validarTexto(respuesta, 5000)) return res.status(400).json({ error: 'Pregunta y respuesta son obligatorias.' });
  try {
    await pool.query('INSERT INTO preguntas_frecuentes (pregunta,respuesta,categoria) VALUES (?,?,?)', [pregunta.trim(), respuesta.trim(), categoria || 'General']);
    res.json({ mensaje: 'Pregunta agregada.' });
  } catch (error) { errorServidor(res, error); }
});

app.put('/api/preguntas/:id', requireRole('admin'), async (req, res) => {
  const { pregunta, respuesta, categoria, activo } = req.body;
  if (!validarTexto(pregunta, 255) || !validarTexto(respuesta, 5000)) return res.status(400).json({ error: 'Datos no válidos.' });
  try {
    await pool.query('UPDATE preguntas_frecuentes SET pregunta=?,respuesta=?,categoria=?,activo=? WHERE id=?', [pregunta.trim(), respuesta.trim(), categoria || 'General', activo ? 1 : 0, req.params.id]);
    res.json({ mensaje: 'Pregunta actualizada.' });
  } catch (error) { errorServidor(res, error); }
});

// ============================================================
// API: ADMINISTRACIÓN, ESTADÍSTICAS, AGREGACIONES Y SUBCONSULTA
// ============================================================
app.get('/api/admin/estadisticas', requireRole('admin'), async (req, res) => {
  try {
    const [[solicitudes]] = await pool.query("SELECT COUNT(*) AS total, SUM(estado='Pendiente') AS pendientes, SUM(estado='Programada') AS programadas, SUM(estado='Recolectada') AS recolectadas FROM solicitudes");
    const [[materiales]] = await pool.query('SELECT COUNT(*) AS tipos_materiales FROM materiales WHERE activo=1');
    const [[peso]] = await pool.query("SELECT COALESCE(SUM(cantidad),0) AS cantidad_recolectada FROM solicitudes WHERE estado='Recolectada'");
    const [populares] = await pool.query(`SELECT m.nombre, COUNT(s.id) AS total_solicitudes FROM materiales m LEFT JOIN solicitudes s ON s.material_id=m.id GROUP BY m.id,m.nombre ORDER BY total_solicitudes DESC`);
    // Subconsulta: materiales con una cantidad de solicitudes superior al promedio por material.
    const [sobrePromedio] = await pool.query(`SELECT m.nombre, COUNT(s.id) AS total FROM materiales m LEFT JOIN solicitudes s ON s.material_id=m.id GROUP BY m.id,m.nombre HAVING COUNT(s.id) > (SELECT AVG(conteo) FROM (SELECT COUNT(*) AS conteo FROM solicitudes GROUP BY material_id) AS promedio_materiales)`);
    res.json({ solicitudes, materiales, peso, populares, sobrePromedio });
  } catch (error) { errorServidor(res, error); }
});

app.get('/api/admin/usuarios', requireRole('admin'), async (req, res) => {
  const q = typeof req.query.q === 'string' ? `%${req.query.q.trim()}%` : '%%';
  try {
    const [rows] = await pool.query('SELECT id,nombre_usuario,tipo_usuario,fecha_registro FROM usuarios WHERE nombre_usuario LIKE ? ORDER BY fecha_registro DESC', [q]);
    res.json(rows);
  } catch (error) { errorServidor(res, error); }
});

// Consulta de ejemplo que utiliza explícitamente la vista SQL.
app.get('/api/admin/vista-solicitudes', requireRole('admin'), async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM vista_solicitudes ORDER BY fecha_solicitud DESC LIMIT 200');
    res.json(rows);
  } catch (error) { errorServidor(res, error); }
});

// ============================================================
// API: ARCHIVOS PDF Y EXCEL EN MYSQL
// ============================================================
app.post('/api/archivos/pdf', requireRole('admin'), subirArchivo.single('archivo'), async (req, res) => {
  if (!req.file || path.extname(req.file.originalname).toLowerCase() !== '.pdf') return res.status(400).json({ error: 'Selecciona un archivo PDF.' });
  try {
    const nombre = (req.body.nombre || req.file.originalname).toString().slice(0, 150);
    const contenido = fs.readFileSync(req.file.path);
    const [result] = await pool.query('INSERT INTO recursos (nombre,nombre_archivo,ruta_servidor,tipo_archivo,extension,contenido,usuario_id) VALUES (?,?,?,?,?,?,?)', [nombre, req.file.originalname, req.file.filename, req.file.mimetype, '.pdf', contenido, req.session.userId]);
    res.json({ mensaje: 'PDF guardado en la base de datos.', id: result.insertId });
  } catch (error) { errorServidor(res, error); }
});

app.get('/api/archivos', requireLogin, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id,nombre,nombre_archivo,tipo_archivo,extension,fecha_subida FROM recursos ORDER BY fecha_subida DESC');
    res.json(rows);
  } catch (error) { errorServidor(res, error); }
});

app.get('/api/archivos/:id/descargar', requireLogin, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT nombre_archivo,tipo_archivo,contenido FROM recursos WHERE id=?', [req.params.id]);
    if (!rows.length) return res.status(404).send('Archivo no encontrado.');
    const archivo = rows[0];
    res.setHeader('Content-Type', archivo.tipo_archivo);
    res.setHeader('Content-Disposition', `attachment; filename="${path.basename(archivo.nombre_archivo).replace(/["\r\n]/g, '')}"`);
    res.send(archivo.contenido);
  } catch (error) { errorServidor(res, error); }
});

// Descarga de la copia física almacenada en el servidor.
app.get('/api/archivos/:id/descargar-servidor', requireLogin, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT nombre_archivo,ruta_servidor FROM recursos WHERE id=?', [req.params.id]);
    if (!rows.length) return res.status(404).send('Archivo no encontrado.');
    const ruta = path.join(carpetaUploads, path.basename(rows[0].ruta_servidor));
    if (!fs.existsSync(ruta)) return res.status(404).send('La copia del archivo no está disponible en el servidor.');
    res.download(ruta, rows[0].nombre_archivo);
  } catch (error) { errorServidor(res, error); }
});

// Importación de Excel: columnas requeridas nombre, descripcion, instrucciones.
app.post('/api/archivos/excel/importar', requireRole('admin'), subirArchivo.single('archivo'), async (req, res) => {
  if (!req.file || path.extname(req.file.originalname).toLowerCase() !== '.xlsx') return res.status(400).json({ error: 'Selecciona un archivo Excel .xlsx.' });
  try {
    const workbook = new ExcelJS.Workbook();
    const contenidoExcel = fs.readFileSync(req.file.path);
    await workbook.xlsx.load(contenidoExcel);
    const hoja = workbook.worksheets[0];
    if (!hoja) return res.status(400).json({ error: 'El Excel no contiene hojas.' });
    const encabezados = hoja.getRow(1).values.map(v => String(v || '').trim().toLowerCase());
    const iNombre = encabezados.indexOf('nombre');
    const iDescripcion = encabezados.indexOf('descripcion');
    const iInstrucciones = encabezados.indexOf('instrucciones');
    if (iNombre < 0) return res.status(400).json({ error: 'El Excel debe tener una columna llamada nombre.' });
    let procesados = 0;
    for (let fila = 2; fila <= hoja.rowCount; fila++) {
      const row = hoja.getRow(fila);
      const nombre = String(row.getCell(iNombre).value || '').trim();
      if (!nombre) continue;
      const descripcion = iDescripcion >= 0 ? String(row.getCell(iDescripcion).value || '') : '';
      const instrucciones = iInstrucciones >= 0 ? String(row.getCell(iInstrucciones).value || '') : '';
      await pool.query('INSERT INTO materiales (nombre,descripcion,instrucciones) VALUES (?,?,?) ON DUPLICATE KEY UPDATE descripcion=VALUES(descripcion),instrucciones=VALUES(instrucciones),activo=1', [nombre.slice(0, 80), descripcion.slice(0, 255), instrucciones.slice(0, 255)]);
      procesados++;
    }
    // Se conserva también el archivo original dentro de la base de datos.
    await pool.query('INSERT INTO recursos (nombre,nombre_archivo,ruta_servidor,tipo_archivo,extension,contenido,usuario_id) VALUES (?,?,?,?,?,?,?)', ['Importación de materiales', req.file.originalname, req.file.filename, req.file.mimetype, '.xlsx', contenidoExcel, req.session.userId]);
    res.json({ mensaje: `Importación terminada. Registros procesados: ${procesados}.` });
  } catch (error) { errorServidor(res, error); }
});

app.get('/api/archivos/excel/exportar', requireRole('admin'), async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT nombre,descripcion,instrucciones,activo FROM materiales ORDER BY nombre');
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Materiales');
    sheet.columns = [
      { header: 'nombre', key: 'nombre', width: 25 },
      { header: 'descripcion', key: 'descripcion', width: 45 },
      { header: 'instrucciones', key: 'instrucciones', width: 50 },
      { header: 'activo', key: 'activo', width: 12 }
    ];
    rows.forEach(row => sheet.addRow(row));
    sheet.getRow(1).font = { bold: true };
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const nombreArchivo = `eco_tijuana_materiales_${Date.now()}.xlsx`;
    fs.writeFileSync(path.join(carpetaUploads, nombreArchivo), buffer);
    await pool.query('INSERT INTO recursos (nombre,nombre_archivo,ruta_servidor,tipo_archivo,extension,contenido,usuario_id) VALUES (?,?,?,?,?,?,?)', ['Exportación de materiales', nombreArchivo, nombreArchivo, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xlsx', buffer, req.session.userId]);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${nombreArchivo}"`);
    res.send(buffer);
  } catch (error) { errorServidor(res, error); }
});

// Manejo de errores de Multer y errores generales.
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) return res.status(400).json({ error: 'El archivo supera el límite permitido de 8 MB o no se pudo procesar.' });
  if (err) return res.status(400).json({ error: err.message || 'Solicitud no válida.' });
  next();
});

app.use((req, res) => res.status(404).send(paginaMensaje('Página no encontrada', 'La dirección que buscas no existe.', '/', 'Ir al inicio')));

// Iniciar servidor y verificar la conexión y zona horaria de MySQL.
async function iniciarServidor() {
  try {
    const conn = await pool.getConnection();
    await conn.query("SET time_zone = 'America/Tijuana'");
    conn.release();
    console.log('Conexión exitosa a MySQL y zona horaria America/Tijuana configurada.');
    app.listen(PORT, () => console.log(`Eco Tijuana funcionando en http://localhost:${PORT}`));
  } catch (error) {
    console.error('No se pudo conectar/configurar MySQL:', error.message);
    console.error('Verifica .env, permisos del usuario eco_app y tablas de zonas horarias de MySQL.');
    process.exit(1);
  }
}
iniciarServidor();
