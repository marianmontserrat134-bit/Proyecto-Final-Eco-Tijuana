ECO TIJUANA - PROYECTO FINAL
================================

REQUISITOS
- Node.js instalado.
- MySQL Server y MySQL Workbench.
- Visual Studio Code.

INSTALACIÓN
1. Extrae la carpeta Eco-Tijuana y ábrela en Visual Studio Code.
2. Abre Terminal > New Terminal.
3. Ejecuta: npm install
4. Copia el archivo .env.example y crea una copia llamada .env.
5. Abre .env y configura DB_HOST, DB_USER, DB_PASSWORD, DB_NAME, SESSION_SECRET y PORT.
6. Abre database.sql en MySQL Workbench y ejecútalo UNA SOLA VEZ con tu conexión administrativa.
7. La contraseña de 'eco_app' en database.sql debe coincidir con DB_PASSWORD en .env.
8. Ejecuta: npm run crear-admin
9. Escribe el nombre y contraseña del primer administrador cuando se solicite.
10. Ejecuta: npm run dev
11. Abre http://localhost:3000

IMPORTANTE SOBRE LA ZONA HORARIA
El sistema configura America/Tijuana en las conexiones MySQL. MySQL debe tener cargadas sus tablas de zonas horarias. Si aparece "Unknown or incorrect time zone", carga/actualiza las tablas de zona horaria de MySQL y reinicia el servidor. No cambies silenciosamente la zona horaria porque los TIMESTAMP deben conservar la zona correcta.

ARCHIVOS
- Los PDF y Excel que se suben se guardan en la carpeta uploads y también como BLOB en la tabla recursos.
- La descarga de cada archivo puede hacerse desde la copia del servidor o desde el contenido almacenado en MySQL.
- El Excel de importación debe tener una hoja con encabezados en la primera fila: nombre, descripcion, instrucciones.
- La exportación genera un Excel con el catálogo actual y lo conserva en uploads y en recursos.
- Límite de subida: 8 MB.

ROLES Y SEGURIDAD
- El registro web crea cuentas de ciudadano.
- El administrador se crea con npm run crear-admin. No existe registro público de administradores.
- Las rutas /api están protegidas por sesión y rol.
- No subas .env ni node_modules a GitHub.
- La sesión usa MemoryStore de Express para desarrollo académico local. Para despliegue real se recomienda un almacén de sesiones persistente.

UBICACIONES
El directorio inicia vacío intencionalmente para evitar publicar direcciones u horarios no confirmados. El administrador debe registrar recicladoras reales y verificar con cada establecimiento sus materiales aceptados, dirección, teléfono y horarios.

REQUISITOS P10 INCLUIDOS
- Usuario personalizado de MySQL y permisos limitados.
- Base de datos, tablas, PK, FK, CRUD y ALTER TABLE.
- COUNT, SUM, subconsulta y vista SQL utilizada por el servidor.
- Transacción para cambio de estado + registro en historial.
- Tipos INT, VARCHAR, DECIMAL, DATE, TIMESTAMP, TEXT, LONGBLOB.
- dotenv, bcrypt, sesiones y roles admin/ciudadano.
- Navegación, mensajes de confirmación y búsqueda keyup.
- Subida/descarga de PDF y Excel en servidor y base de datos.
- Nodemon.
