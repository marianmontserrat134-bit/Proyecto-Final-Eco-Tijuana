require('dotenv').config();
const mysql = require('mysql2');
const bcrypt = require('bcrypt');
const readline = require('readline');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const preguntar = (texto) => new Promise(resolve => rl.question(texto, resolve));

async function crearAdmin() {
  const nombre = (await preguntar('Nombre de usuario para el administrador: ')).trim();
  const password = await preguntar('Contraseña (mínimo 8 caracteres): ');
  if (!nombre || nombre.length > 50 || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    console.log('Datos no válidos. Revisa el usuario y la contraseña.');
    rl.close();
    return;
  }
  const db = mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    timezone: 'local'
  });
  try {
    const hash = await bcrypt.hash(password, 10);
    db.query(
      `INSERT INTO usuarios (nombre_usuario, password_hash, tipo_usuario)
       VALUES (?, ?, 'admin')
       ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), tipo_usuario = 'admin'`,
      [nombre, hash],
      (err) => {
        if (err) console.error('No se pudo crear el administrador:', err.message);
        else console.log('Administrador creado o actualizado correctamente.');
        db.end();
        rl.close();
      }
    );
  } catch (error) {
    console.error(error.message);
    db.end();
    rl.close();
  }
}
crearAdmin();
