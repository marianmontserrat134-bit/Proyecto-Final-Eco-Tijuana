ña-- ============================================================
-- ECO TIJUANA | Base de datos del proyecto final
-- Ejecutar desde MySQL Workbench con una cuenta administrativa.
-- ============================================================

CREATE DATABASE IF NOT EXISTS eco_tijuana
CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE eco_tijuana;

-- La zona America/Tijuana requiere las tablas de zonas horarias
-- de MySQL cargadas en el servidor.
SET time_zone = 'America/Tijuana';

-- 1. Usuarios: los ciudadanos se registran desde la web.
CREATE TABLE IF NOT EXISTS usuarios (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre_usuario VARCHAR(50) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    tipo_usuario ENUM('admin','ciudadano') NOT NULL DEFAULT 'ciudadano',
    fecha_registro TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Materiales reciclables.
CREATE TABLE IF NOT EXISTS materiales (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(80) NOT NULL UNIQUE,
    descripcion VARCHAR(255),
    instrucciones VARCHAR(255),
    activo TINYINT(1) NOT NULL DEFAULT 1,
    fecha_registro TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 3. Solicitudes a domicilio.
CREATE TABLE IF NOT EXISTS solicitudes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL,
    material_id INT NOT NULL,
    colonia VARCHAR(100) NOT NULL,
    direccion VARCHAR(200) NOT NULL,
    cantidad DECIMAL(10,2) NOT NULL,
    observaciones VARCHAR(255),
    estado ENUM('Pendiente','Programada','Recolectada','Cancelada') NOT NULL DEFAULT 'Pendiente',
    fecha_solicitud TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_programada DATE NULL,
    fecha_actualizacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_solicitudes_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE RESTRICT,
    CONSTRAINT fk_solicitudes_material FOREIGN KEY (material_id) REFERENCES materiales(id) ON DELETE RESTRICT,
    INDEX idx_solicitudes_fecha (fecha_programada),
    INDEX idx_solicitudes_estado (estado)
) ENGINE=InnoDB;

-- 4. Directorio de centros de reciclaje.
CREATE TABLE IF NOT EXISTS centros_reciclaje (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(120) NOT NULL,
    direccion VARCHAR(200) NOT NULL,
    colonia VARCHAR(100) NOT NULL,
    telefono VARCHAR(30),
    horario VARCHAR(150),
    descripcion TEXT,
    latitud DECIMAL(10,7) NULL,
    longitud DECIMAL(10,7) NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    fecha_registro TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 5. Relación muchos a muchos entre centros y materiales.
CREATE TABLE IF NOT EXISTS centro_materiales (
    id INT AUTO_INCREMENT PRIMARY KEY,
    centro_id INT NOT NULL,
    material_id INT NOT NULL,
    observaciones VARCHAR(255),
    CONSTRAINT fk_cm_centro FOREIGN KEY (centro_id) REFERENCES centros_reciclaje(id) ON DELETE CASCADE,
    CONSTRAINT fk_cm_material FOREIGN KEY (material_id) REFERENCES materiales(id) ON DELETE CASCADE,
    CONSTRAINT uq_centro_material UNIQUE (centro_id, material_id)
) ENGINE=InnoDB;

-- 6. Preguntas frecuentes y contenido educativo breve.
CREATE TABLE IF NOT EXISTS preguntas_frecuentes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    pregunta VARCHAR(255) NOT NULL,
    respuesta TEXT NOT NULL,
    categoria VARCHAR(80),
    activo TINYINT(1) NOT NULL DEFAULT 1,
    fecha_actualizacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 7. Historial de cambios de estado de solicitudes.
CREATE TABLE IF NOT EXISTS historial_solicitudes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    solicitud_id INT NOT NULL,
    usuario_admin_id INT NOT NULL,
    estado_anterior VARCHAR(30),
    estado_nuevo VARCHAR(30) NOT NULL,
    fecha_cambio TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    comentario VARCHAR(255),
    CONSTRAINT fk_historial_solicitud FOREIGN KEY (solicitud_id) REFERENCES solicitudes(id) ON DELETE CASCADE,
    CONSTRAINT fk_historial_admin FOREIGN KEY (usuario_admin_id) REFERENCES usuarios(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 8. Archivos PDF/Excel almacenados en MySQL como BLOB.
CREATE TABLE IF NOT EXISTS recursos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    nombre_archivo VARCHAR(255) NOT NULL,
    ruta_servidor VARCHAR(255) NOT NULL,
    tipo_archivo VARCHAR(100) NOT NULL,
    extension VARCHAR(10) NOT NULL,
    contenido LONGBLOB NOT NULL,
    usuario_id INT NULL,
    fecha_subida TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_recursos_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ALTER TABLE: modificación de la estructura de materiales.
ALTER TABLE materiales
    ADD COLUMN codigo_interno VARCHAR(20) NULL AFTER nombre;

-- Datos iniciales del catálogo.
INSERT IGNORE INTO materiales (nombre, descripcion, instrucciones) VALUES
('Plástico','Envases y recipientes de plástico.','Entregar vacíos, limpios y secos. Verificar el tipo de plástico aceptado.'),
('Cartón','Cajas y empaques de cartón.','Entregar secos, sin restos de comida y preferentemente doblados.'),
('Papel','Hojas, periódicos y revistas.','Entregar secos y sin residuos de alimentos.'),
('Vidrio','Envases y frascos de vidrio.','Separar por tipo y manejar con precaución.'),
('Aluminio','Latas y recipientes de aluminio.','Entregar vacíos y limpios.'),
('Metal','Piezas y objetos metálicos reciclables.','Consultar previamente qué metales recibe el centro.');

INSERT INTO preguntas_frecuentes (pregunta,respuesta,categoria)
SELECT '¿Qué materiales puedo reciclar?','Depende del centro. Entre los materiales comunes se encuentran papel, cartón, plástico, vidrio y metales.','Materiales'
WHERE NOT EXISTS (SELECT 1 FROM preguntas_frecuentes WHERE pregunta='¿Qué materiales puedo reciclar?');

INSERT INTO preguntas_frecuentes (pregunta,respuesta,categoria)
SELECT '¿Debo limpiar los envases?','Se recomienda entregarlos vacíos, limpios y secos.','Preparación'
WHERE NOT EXISTS (SELECT 1 FROM preguntas_frecuentes WHERE pregunta='¿Debo limpiar los envases?');

INSERT INTO preguntas_frecuentes (pregunta,respuesta,categoria)
SELECT '¿Puedo llevar mis materiales personalmente?','Sí. Consulta el directorio y confirma directamente con el establecimiento sus horarios y materiales aceptados.','Ubicaciones'
WHERE NOT EXISTS (SELECT 1 FROM preguntas_frecuentes WHERE pregunta='¿Puedo llevar mis materiales personalmente?');

INSERT INTO preguntas_frecuentes (pregunta,respuesta,categoria)
SELECT '¿Cómo solicito una recolección?','Inicia sesión, selecciona el material, indica una cantidad aproximada y registra tu dirección.','Recolección'
WHERE NOT EXISTS (SELECT 1 FROM preguntas_frecuentes WHERE pregunta='¿Cómo solicito una recolección?');

-- Vista utilizada por el sistema para consultar solicitudes con sus datos relacionados.
CREATE OR REPLACE VIEW vista_solicitudes AS
SELECT s.id AS solicitud_id, u.nombre_usuario, m.nombre AS material,
       s.colonia, s.direccion, s.cantidad, s.estado,
       s.fecha_solicitud, s.fecha_programada, s.fecha_actualizacion
FROM solicitudes s
INNER JOIN usuarios u ON s.usuario_id = u.id
INNER JOIN materiales m ON s.material_id = m.id;

-- Usuario de aplicación. Sustituir la contraseña por la misma de .env.
CREATE USER IF NOT EXISTS 'nnombre_cuenta'@'localhost' IDENTIFIED BY 'contrasena_123';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE VIEW, SHOW VIEW
ON eco_tijuana.* TO 'nnombre_cuenta'@'localhost';
FLUSH PRIVILEGES;

-- Consultas de comprobación:
-- USE eco_tijuana;
-- SHOW TABLES;
-- SELECT * FROM materiales;
-- SELECT * FROM preguntas_frecuentes;
-- SELECT * FROM vista_solicitudes;
-- SELECT @@session.time_zone;
