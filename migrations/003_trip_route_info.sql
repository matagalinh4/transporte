-- 003: dados opcionais da rota informados pelo motorista (distância, horário de saída e retorno).
-- Idempotente e compatível com MySQL 8 e MariaDB.

SET @db := DATABASE();

SET @sql := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE trips ADD COLUMN route_distance_km DECIMAL(10,2) NULL AFTER end_odometer',
  'SELECT 1')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'trips' AND COLUMN_NAME = 'route_distance_km');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE trips ADD COLUMN departure_time TIME NULL AFTER route_distance_km',
  'SELECT 1')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'trips' AND COLUMN_NAME = 'departure_time');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE trips ADD COLUMN return_time TIME NULL AFTER departure_time',
  'SELECT 1')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'trips' AND COLUMN_NAME = 'return_time');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
