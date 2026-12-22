-- 008: status da conta (Ativo/Impedido/Suspenso/Férias-afastamento/Folga) com data/hora,
-- e vínculo do motorista a um veículo sem rota (assigned_vehicle_id).
-- Idempotente e compatível com MySQL 8 e MariaDB.

-- Converte o antigo "Em atividade" para Ativo (Em Atividade passa a ser derivado de viagem ativa).
UPDATE users SET activity_status = 'ATIVO' WHERE activity_status = 'EM_ATIVIDADE';
UPDATE driver_status_history SET new_status = 'ATIVO' WHERE new_status = 'EM_ATIVIDADE';
UPDATE driver_status_history SET previous_status = 'ATIVO' WHERE previous_status = 'EM_ATIVIDADE';

ALTER TABLE users MODIFY COLUMN activity_status
  ENUM('ATIVO','IMPEDIDO','SUSPENSO','FERIAS_AFASTAMENTO','FOLGA') NOT NULL DEFAULT 'ATIVO';

ALTER TABLE driver_status_history
  MODIFY COLUMN start_date DATETIME NULL,
  MODIFY COLUMN end_date DATETIME NULL;

SET @db := DATABASE();

SET @sql := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE users ADD COLUMN assigned_vehicle_id CHAR(36) NULL AFTER avatar_path',
  'SELECT 1')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'assigned_vehicle_id');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE users ADD COLUMN assigned_at DATETIME NULL AFTER assigned_vehicle_id',
  'SELECT 1')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'assigned_at');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
