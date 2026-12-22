-- 007: foto de perfil (avatar) dos usuários.
-- Idempotente e compatível com MySQL 8 e MariaDB.

SET @db := DATABASE();

SET @sql := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE users ADD COLUMN avatar_path VARCHAR(255) NULL AFTER activity_status',
  'SELECT 1')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'avatar_path');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
