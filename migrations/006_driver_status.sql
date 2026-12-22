-- 006: status de atividade dos motoristas e histórico com embasamento (motivo, período, observações).
-- Idempotente e compatível com MySQL 8 e MariaDB.

SET @db := DATABASE();

SET @sql := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE users ADD COLUMN activity_status ENUM(''ATIVO'',''EM_ATIVIDADE'',''FOLGA'',''FERIAS_AFASTAMENTO'',''IMPEDIDO'',''SUSPENSO'') NOT NULL DEFAULT ''ATIVO'' AFTER status',
  'SELECT 1')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'activity_status');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS driver_status_history (
  id              CHAR(36) PRIMARY KEY,
  driver_id       CHAR(36) NOT NULL,
  previous_status VARCHAR(30) NULL,
  new_status      VARCHAR(30) NOT NULL,
  reason          VARCHAR(500) NOT NULL,
  start_date      DATE NULL,
  end_date        DATE NULL,
  notes           TEXT NULL,
  changed_by_id   CHAR(36) NOT NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_dsh_driver  FOREIGN KEY (driver_id)      REFERENCES users(id),
  CONSTRAINT fk_dsh_changer FOREIGN KEY (changed_by_id) REFERENCES users(id),
  INDEX idx_dsh_driver_time (driver_id, created_at)
) ENGINE=InnoDB;
