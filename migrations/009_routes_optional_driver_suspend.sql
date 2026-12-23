-- 009: permite rota sem motorista vinculado (driver_id NULL) e adiciona status SUSPENDED.
-- Idempotente e compatível com MySQL 8 e MariaDB.

ALTER TABLE routes MODIFY COLUMN driver_id CHAR(36) NULL;

ALTER TABLE routes MODIFY COLUMN status
  ENUM('ASSIGNED','IN_PROGRESS','COMPLETED','CANCELED','SUSPENDED') NOT NULL DEFAULT 'ASSIGNED';
