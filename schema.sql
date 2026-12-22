CREATE DATABASE IF NOT EXISTS fleet CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE fleet;

CREATE TABLE IF NOT EXISTS users (
  id              CHAR(36) PRIMARY KEY,
  name            VARCHAR(120) NOT NULL,
  email           VARCHAR(160) NOT NULL UNIQUE,
  password_hash   VARCHAR(255) NOT NULL,
  phone           VARCHAR(20) NULL,
  role            ENUM('ADMIN','DRIVER','REVIEWER') NOT NULL,
  status          ENUM('PENDING','ACTIVE','INACTIVE') NOT NULL DEFAULT 'PENDING',
  license_number  VARCHAR(30) NULL,
  license_expiry  DATE NULL,
  approved_by_id  CHAR(36) NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_approved FOREIGN KEY (approved_by_id) REFERENCES users(id),
  INDEX idx_users_role_status (role, status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS vehicles (
  id                     CHAR(36) PRIMARY KEY,
  plate                  VARCHAR(10) NOT NULL UNIQUE,
  brand                  VARCHAR(60) NOT NULL,
  model                  VARCHAR(60) NOT NULL,
  year                   SMALLINT NOT NULL,
  status                 ENUM('AVAILABLE','IN_ROUTE','MAINTENANCE','AWAITING_REVISION','INACTIVE')
                           NOT NULL DEFAULT 'AVAILABLE',
  current_odometer       INT NOT NULL DEFAULT 0,
  last_revision_odometer INT NOT NULL DEFAULT 0,
  revision_threshold_km  INT NOT NULL DEFAULT 10000,
  created_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_vehicles_status (status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS trips (
  id             CHAR(36) PRIMARY KEY,
  vehicle_id     CHAR(36) NOT NULL,
  driver_id      CHAR(36) NOT NULL,
  status         ENUM('ACTIVE','COMPLETED','ABORTED') NOT NULL DEFAULT 'ACTIVE',
  start_odometer INT NOT NULL,
  end_odometer   INT NULL,
  started_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at       DATETIME NULL,
  CONSTRAINT fk_trips_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id),
  CONSTRAINT fk_trips_driver  FOREIGN KEY (driver_id)  REFERENCES users(id),
  INDEX idx_trips_vehicle (vehicle_id),
  INDEX idx_trips_driver  (driver_id),
  INDEX idx_trips_status_started (status, started_at),
  INDEX idx_trips_driver_status (driver_id, status),
  INDEX idx_trips_vehicle_status (vehicle_id, status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS checklists (
  id              CHAR(36) PRIMARY KEY,
  trip_id         CHAR(36) NOT NULL,
  type            ENUM('DEPARTURE','RETURN') NOT NULL,
  fuel_level      TINYINT NOT NULL,
  tires_ok        BOOLEAN NOT NULL,
  has_body_damage BOOLEAN NOT NULL,
  items           JSON NULL,
  notes           TEXT NULL,
  status          ENUM('SUBMITTED','APPROVED','REJECTED') NOT NULL DEFAULT 'SUBMITTED',
  reviewed_by_id  CHAR(36) NULL,
  reviewed_at     DATETIME NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_chk_trip     FOREIGN KEY (trip_id)        REFERENCES trips(id),
  CONSTRAINT fk_chk_reviewer FOREIGN KEY (reviewed_by_id) REFERENCES users(id),
  UNIQUE KEY uq_checklists_trip_type (trip_id, type),
  INDEX idx_checklists_status (status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS vehicle_locations (
  id          BIGINT AUTO_INCREMENT PRIMARY KEY,
  vehicle_id  CHAR(36) NOT NULL,
  lat         DECIMAL(10,7) NOT NULL,
  lng         DECIMAL(10,7) NOT NULL,
  speed       DECIMAL(6,2) NULL,
  recorded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_loc_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id),
  INDEX idx_loc_vehicle_time (vehicle_id, recorded_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS alerts (
  id          CHAR(36) PRIMARY KEY,
  vehicle_id  CHAR(36) NOT NULL,
  trip_id     CHAR(36) NULL,
  type        ENUM('EMERGENCY','FAILURE') NOT NULL,
  status      ENUM('OPEN','ACKNOWLEDGED','RESOLVED') NOT NULL DEFAULT 'OPEN',
  lat         DECIMAL(10,7) NULL,
  lng         DECIMAL(10,7) NULL,
  message     TEXT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at DATETIME NULL,
  CONSTRAINT fk_alerts_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id),
  INDEX idx_alerts_status (status, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS maintenance_orders (
  id           CHAR(36) PRIMARY KEY,
  vehicle_id   CHAR(36) NOT NULL,
  reason       VARCHAR(255) NOT NULL,
  opened_by_id CHAR(36) NOT NULL,
  closed_by_id CHAR(36) NULL,
  is_open      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closed_at    DATETIME NULL,
  CONSTRAINT fk_mo_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id),
  INDEX idx_mo_vehicle_open (vehicle_id, is_open)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS inspections (
  id          CHAR(36) PRIMARY KEY,
  vehicle_id  CHAR(36) NOT NULL,
  reviewer_id CHAR(36) NOT NULL,
  items       JSON NOT NULL,
  approved    BOOLEAN NOT NULL,
  notes       TEXT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_inspections_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id),
  CONSTRAINT fk_inspections_reviewer FOREIGN KEY (reviewer_id) REFERENCES users(id),
  INDEX idx_inspections_vehicle_time (vehicle_id, created_at),
  INDEX idx_inspections_reviewer_time (reviewer_id, created_at)
) ENGINE=InnoDB;
