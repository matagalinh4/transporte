-- 012: observações obrigatórias ao resolver uma ocorrência.
-- Idempotente e compatível com MySQL 8 e MariaDB.

SET @db := DATABASE();

SET @sql := (SELECT IF(COUNT(*) = 0,
  'ALTER TABLE occurrences ADD COLUMN resolution_notes TEXT NULL AFTER resolved_at',
  'SELECT 1')
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'occurrences' AND COLUMN_NAME = 'resolution_notes');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
