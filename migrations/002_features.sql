-- 002: ocorrências com mídia, multas e rotas determinadas pelo administrativo.
-- Idempotente: pode ser aplicada mais de uma vez sem perder dados.

CREATE TABLE IF NOT EXISTS occurrences (
  id             CHAR(36) PRIMARY KEY,
  vehicle_id     CHAR(36) NOT NULL,
  trip_id        CHAR(36) NULL,
  reporter_id    CHAR(36) NOT NULL,
  reporter_role  ENUM('DRIVER','REVIEWER') NOT NULL,
  description    TEXT NOT NULL,
  status         ENUM('OPEN','RESOLVED') NOT NULL DEFAULT 'OPEN',
  resolved_by_id CHAR(36) NULL,
  resolved_at    DATETIME NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_occ_vehicle  FOREIGN KEY (vehicle_id)     REFERENCES vehicles(id),
  CONSTRAINT fk_occ_trip     FOREIGN KEY (trip_id)        REFERENCES trips(id),
  CONSTRAINT fk_occ_reporter FOREIGN KEY (reporter_id)    REFERENCES users(id),
  CONSTRAINT fk_occ_resolved FOREIGN KEY (resolved_by_id) REFERENCES users(id),
  INDEX idx_occ_vehicle_time (vehicle_id, created_at),
  INDEX idx_occ_status_time (status, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS occurrence_media (
  id            CHAR(36) PRIMARY KEY,
  occurrence_id CHAR(36) NOT NULL,
  kind          ENUM('IMAGE','VIDEO') NOT NULL,
  file_name     VARCHAR(255) NOT NULL,
  original_name VARCHAR(255) NULL,
  mime          VARCHAR(100) NOT NULL,
  size_bytes    INT NOT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_om_occurrence FOREIGN KEY (occurrence_id) REFERENCES occurrences(id) ON DELETE CASCADE,
  INDEX idx_om_occurrence (occurrence_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS fines (
  id              CHAR(36) PRIMARY KEY,
  driver_id       CHAR(36) NOT NULL,
  vehicle_id      CHAR(36) NULL,
  description     VARCHAR(255) NOT NULL,
  location        VARCHAR(200) NOT NULL,
  fine_date       DATETIME NOT NULL,
  amount          DECIMAL(10,2) NULL,
  created_by_id   CHAR(36) NOT NULL,
  acknowledged_at DATETIME NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_fines_driver  FOREIGN KEY (driver_id)     REFERENCES users(id),
  CONSTRAINT fk_fines_vehicle FOREIGN KEY (vehicle_id)    REFERENCES vehicles(id),
  CONSTRAINT fk_fines_creator FOREIGN KEY (created_by_id) REFERENCES users(id),
  INDEX idx_fines_driver_date (driver_id, fine_date),
  INDEX idx_fines_ack (driver_id, acknowledged_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS routes (
  id             CHAR(36) PRIMARY KEY,
  title          VARCHAR(120) NOT NULL,
  origin         VARCHAR(160) NOT NULL,
  destination    VARCHAR(160) NOT NULL,
  notes          TEXT NULL,
  driver_id      CHAR(36) NOT NULL,
  vehicle_id     CHAR(36) NULL,
  trip_id        CHAR(36) NULL,
  status         ENUM('ASSIGNED','IN_PROGRESS','COMPLETED','CANCELED') NOT NULL DEFAULT 'ASSIGNED',
  assigned_by_id CHAR(36) NOT NULL,
  started_at     DATETIME NULL,
  completed_at   DATETIME NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_routes_driver   FOREIGN KEY (driver_id)      REFERENCES users(id),
  CONSTRAINT fk_routes_vehicle  FOREIGN KEY (vehicle_id)     REFERENCES vehicles(id),
  CONSTRAINT fk_routes_trip     FOREIGN KEY (trip_id)        REFERENCES trips(id),
  CONSTRAINT fk_routes_assigned FOREIGN KEY (assigned_by_id) REFERENCES users(id),
  INDEX idx_routes_driver_status (driver_id, status),
  INDEX idx_routes_status_created (status, created_at),
  INDEX idx_routes_trip (trip_id)
) ENGINE=InnoDB;
