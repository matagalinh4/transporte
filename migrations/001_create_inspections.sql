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

