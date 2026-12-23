<?php
class VehicleController {
    /**
     * Status do veículo (situação + rota em um único status):
     * - Fora da Frota (inativo);
     * - Em Trânsito (em rota, viagem ativa ou marcado junto com o motorista em rota vigente agora);
     * - Em Manutenção / Em Revisão (situação do veículo);
     * - Livre (fora de rota vigente).
     *
     * @return array{key: string, label: string}
     */
    public static function activityState(string $status, bool $inTransit): array {
        if ($status === 'INACTIVE') return ['key' => 'FORA_DA_FROTA', 'label' => 'Fora da Frota'];
        if ($status === 'IN_ROUTE' || $inTransit) return ['key' => 'EM_TRANSITO', 'label' => 'Em Trânsito'];
        if ($status === 'MAINTENANCE') return ['key' => 'EM_MANUTENCAO', 'label' => 'Em Manutenção'];
        if ($status === 'AWAITING_REVISION') return ['key' => 'EM_REVISAO', 'label' => 'Em Revisão'];
        return ['key' => 'LIVRE', 'label' => 'Livre'];
    }

    /**
     * Veículos em rota vigente agora: rota ASSIGNED/IN_PROGRESS cuja programação
     * (dias/horários marcados no calendário ou datas manuais) está ativa neste momento,
     * ligada diretamente ao veículo ou ao motorista vinculado a ele.
     *
     * @return array<string, bool>
     */
    private static function activeRouteVehicleIds(PDO $pdo, string $now): array {
        $rows = $pdo->query(
            "SELECT id, driver_id, vehicle_id, route_days, route_month,
                    DATE_FORMAT(planned_departure_at, '%Y-%m-%d %H:%i') AS planned_departure_at,
                    DATE_FORMAT(planned_return_at, '%Y-%m-%d %H:%i') AS planned_return_at
               FROM routes
              WHERE status IN ('ASSIGNED','IN_PROGRESS')"
        )->fetchAll();
        $activeRoutes = [];
        $activeDrivers = [];
        $vehicleIds = [];
        foreach ($rows as $r) {
            if (!DriverController::routeScheduleActive($r, $now)) continue;
            $activeRoutes[(string)$r['id']] = true;
            if (!empty($r['vehicle_id'])) $vehicleIds[(string)$r['vehicle_id']] = true;
            if (!empty($r['driver_id'])) $activeDrivers[(string)$r['driver_id']] = true;
        }
        $drivers = $pdo->query("SELECT id, assigned_vehicle_id, activity_route_id FROM users WHERE role = 'DRIVER' AND assigned_vehicle_id IS NOT NULL")->fetchAll();
        foreach ($drivers as $d) {
            $did = (string)$d['id'];
            $vid = (string)$d['assigned_vehicle_id'];
            $actRoute = (string)($d['activity_route_id'] ?? '');
            if (isset($activeDrivers[$did]) || ($actRoute !== '' && isset($activeRoutes[$actRoute]))) {
                $vehicleIds[$vid] = true;
            }
        }
        return $vehicleIds;
    }

    public static function list(): void {
        Auth::requireRole('ADMIN', 'REVIEWER');
        $pdo = Database::pdo();
        $rows = $pdo->query(
            "SELECT v.id, v.plate, v.brand, v.model, v.year, v.status,
                    v.current_odometer, v.last_revision_odometer, v.revision_threshold_km,
                    (SELECT u.name FROM trips t JOIN users u ON u.id = t.driver_id
                      WHERE t.vehicle_id = v.id ORDER BY t.started_at DESC LIMIT 1) AS last_driver,
                    (SELECT vl.lat FROM vehicle_locations vl
                      WHERE vl.vehicle_id = v.id ORDER BY vl.recorded_at DESC, vl.id DESC LIMIT 1) AS last_lat,
                    (SELECT vl.lng FROM vehicle_locations vl
                      WHERE vl.vehicle_id = v.id ORDER BY vl.recorded_at DESC, vl.id DESC LIMIT 1) AS last_lng,
                    (SELECT vl.recorded_at FROM vehicle_locations vl
                      WHERE vl.vehicle_id = v.id ORDER BY vl.recorded_at DESC, vl.id DESC LIMIT 1) AS last_location_at,
                    (SELECT r.title FROM routes r
                      WHERE r.vehicle_id = v.id AND r.status = 'IN_PROGRESS'
                      ORDER BY r.started_at DESC LIMIT 1) AS current_route,
                    (SELECT u.id FROM users u
                      WHERE u.assigned_vehicle_id = v.id LIMIT 1) AS assigned_driver_id,
                    (SELECT u.name FROM users u
                      WHERE u.assigned_vehicle_id = v.id LIMIT 1) AS assigned_driver_name,
                    (SELECT COUNT(*) FROM trips t WHERE t.vehicle_id = v.id AND t.status = 'ACTIVE') AS has_active_trip
               FROM vehicles v
              ORDER BY FIELD(v.status,'MAINTENANCE','AWAITING_REVISION','IN_ROUTE','AVAILABLE','INACTIVE'), v.plate"
        )->fetchAll();

        // último revisor por veículo (protegido: a tabela inspections pode não existir)
        $reviewers = [];
        try {
            $rv = $pdo->query(
                "SELECT i.vehicle_id, u.name
                   FROM inspections i
                   JOIN users u ON u.id = i.reviewer_id
                   JOIN (SELECT vehicle_id, MAX(created_at) AS mx FROM inspections GROUP BY vehicle_id) last
                     ON last.vehicle_id = i.vehicle_id AND last.mx = i.created_at"
            )->fetchAll();
            foreach ($rv as $r) { $reviewers[$r['vehicle_id']] = $r['name']; }
        } catch (Throwable $e) { /* sem inspeções ainda */ }

        $now = DriverController::currentScheduleNow();
        $activeVehicleIds = self::activeRouteVehicleIds($pdo, $now);
        foreach ($rows as &$row) {
            $row['last_reviewer'] = $reviewers[$row['id']] ?? null;
            $inTransit = ((int)($row['has_active_trip'] ?? 0)) > 0 || isset($activeVehicleIds[(string)$row['id']]);
            $state = self::activityState((string)$row['status'], $inTransit);
            $row['activity_state_key'] = $state['key'];
            $row['activity_state'] = $state['label'];
        }
        unset($row);

        echo json_encode(['vehicles' => $rows]);
    }

    public static function available(): void {
        $u = Auth::requireRole('DRIVER');
        $pdo = Database::pdo();
        $st = $pdo->prepare(
            "SELECT v.id, v.plate, v.brand, v.model, v.year, v.current_odometer,
                    v.last_revision_odometer, v.revision_threshold_km,
                    (SELECT u.name FROM trips t JOIN users u ON u.id = t.driver_id
                      WHERE t.vehicle_id = v.id ORDER BY t.started_at DESC LIMIT 1) AS last_driver,
                    (SELECT t.started_at FROM trips t
                      WHERE t.vehicle_id = v.id ORDER BY t.started_at DESC LIMIT 1) AS last_driver_at
               FROM vehicles v
              WHERE v.status = 'AVAILABLE'
                AND NOT EXISTS (SELECT 1 FROM users x WHERE x.assigned_vehicle_id = v.id AND x.id <> ?)
              ORDER BY (v.id = COALESCE((SELECT u2.assigned_vehicle_id FROM users u2 WHERE u2.id = ?), '')) DESC, v.plate"
        );
        $st->execute([$u['sub'], $u['sub']]);
        $rows = $st->fetchAll();

        $rev = [];
        try {
            $rv = $pdo->query(
                "SELECT i.vehicle_id, u.name, i.created_at
                   FROM inspections i
                   JOIN users u ON u.id = i.reviewer_id
                   JOIN (SELECT vehicle_id, MAX(created_at) AS mx FROM inspections GROUP BY vehicle_id) last
                     ON last.vehicle_id = i.vehicle_id AND last.mx = i.created_at"
            )->fetchAll();
            foreach ($rv as $r) { $rev[$r['vehicle_id']] = ['name' => $r['name'], 'at' => $r['created_at']]; }
        } catch (Throwable $e) { /* sem inspeções ainda */ }

        foreach ($rows as &$row) {
            $row['last_reviewer']    = $rev[$row['id']]['name'] ?? null;
            $row['last_reviewer_at'] = $rev[$row['id']]['at'] ?? null;
        }
        unset($row);
        echo json_encode(['vehicles' => $rows]);
    }

    public static function create(array $b): void {
        Auth::requireRole('ADMIN');

        $plate = Validate::normalizePlate((string)($b['plate'] ?? ''));
        $brand = trim((string)($b['brand'] ?? ''));
        $model = trim((string)($b['model'] ?? ''));
        $year = Validate::toInt($b['year'] ?? null);
        $odometer = Validate::toInt($b['currentOdometer'] ?? 0);
        $threshold = Validate::toInt($b['revisionThresholdKm'] ?? 10000);

        if (!Validate::plate($plate)) {
            http_response_code(422); echo json_encode(['error' => 'Placa inválida. Use o formato ABC1234 ou ABC1D23']); return;
        }
        if (!Validate::text($brand, 2, 60) || !Validate::text($model, 1, 60)) {
            http_response_code(422); echo json_encode(['error' => 'Informe marca (2 a 60) e modelo (até 60 caracteres)']); return;
        }
        if ($year === null || $year < 1950 || $year > (int)date('Y') + 1) {
            http_response_code(422); echo json_encode(['error' => 'Ano inválido']); return;
        }
        if ($odometer === null || $odometer < 0 || $odometer > 2000000000) {
            http_response_code(422); echo json_encode(['error' => 'Hodômetro inválido']); return;
        }
        if ($threshold === null || $threshold < 100 || $threshold > 1000000) {
            http_response_code(422); echo json_encode(['error' => 'Intervalo de revisão deve ficar entre 100 e 1.000.000 km']); return;
        }

        $pdo = Database::pdo();
        $ex = $pdo->prepare('SELECT 1 FROM vehicles WHERE plate = ?');
        $ex->execute([$plate]);
        if ($ex->fetch()) { http_response_code(409); echo json_encode(['error' => 'Placa já cadastrada']); return; }

        $id = Database::uuid();
        $pdo->prepare(
            'INSERT INTO vehicles (id,plate,brand,model,year,current_odometer,revision_threshold_km)
             VALUES (?,?,?,?,?,?,?)'
        )->execute([$id, $plate, $brand, $model, $year, $odometer, $threshold]);
        http_response_code(201);
        echo json_encode(['id' => $id, 'plate' => $plate]);
    }

    public static function update(string $id, array $b): void {
        Auth::requireRole('ADMIN');
        $pdo = Database::pdo();
        $ex = $pdo->prepare('SELECT status, current_odometer FROM vehicles WHERE id = ?');
        $ex->execute([$id]);
        $current = $ex->fetch();
        if (!$current) { http_response_code(404); echo json_encode(['error' => 'Veículo não encontrado']); return; }

        $set = []; $vals = [];

        if (array_key_exists('brand', $b)) {
            $brand = is_string($b['brand']) ? trim($b['brand']) : '';
            if (!Validate::text($brand, 2, 60)) { http_response_code(422); echo json_encode(['error' => 'Marca inválida']); return; }
            $set[] = 'brand = ?'; $vals[] = $brand;
        }
        if (array_key_exists('model', $b)) {
            $model = is_string($b['model']) ? trim($b['model']) : '';
            if (!Validate::text($model, 1, 60)) { http_response_code(422); echo json_encode(['error' => 'Modelo inválido']); return; }
            $set[] = 'model = ?'; $vals[] = $model;
        }
        if (array_key_exists('year', $b)) {
            $year = Validate::toInt($b['year']);
            if ($year === null || $year < 1950 || $year > (int)date('Y') + 1) {
                http_response_code(422); echo json_encode(['error' => 'Ano inválido']); return;
            }
            $set[] = 'year = ?'; $vals[] = $year;
        }
        if (array_key_exists('revisionThresholdKm', $b)) {
            $threshold = Validate::toInt($b['revisionThresholdKm']);
            if ($threshold === null || $threshold < 100 || $threshold > 1000000) {
                http_response_code(422); echo json_encode(['error' => 'Intervalo de revisão deve ficar entre 100 e 1.000.000 km']); return;
            }
            $set[] = 'revision_threshold_km = ?'; $vals[] = $threshold;
        }
        if (array_key_exists('currentOdometer', $b)) {
            $odo = Validate::toInt($b['currentOdometer']);
            if ($odo === null || $odo < 0 || $odo > 2000000000) {
                http_response_code(422); echo json_encode(['error' => 'Hodômetro inválido']); return;
            }
            if ($current['status'] === 'IN_ROUTE' && $odo !== (int)$current['current_odometer']) {
                http_response_code(409); echo json_encode(['error' => 'O hodômetro não pode ser alterado enquanto o veículo está em rota']); return;
            }
            $set[] = 'current_odometer = ?'; $vals[] = $odo;
        }
        if (!$set) { http_response_code(422); echo json_encode(['error' => 'Nada para atualizar']); return; }
        $vals[] = $id;
        $pdo->prepare('UPDATE vehicles SET ' . implode(', ', $set) . ' WHERE id = ?')->execute($vals);
        echo json_encode(['id' => $id, 'updated' => true]);
    }

    public static function inactivate(string $id): void {
        self::changeActiveState($id, false);
    }

    public static function activate(string $id): void {
        self::changeActiveState($id, true);
    }

    private static function changeActiveState(string $id, bool $activate): void {
        Auth::requireRole('ADMIN');
        $pdo = Database::pdo();
        try {
            $pdo->beginTransaction();
            $st = $pdo->prepare('SELECT status, current_odometer, last_revision_odometer, revision_threshold_km FROM vehicles WHERE id = ? FOR UPDATE');
            $st->execute([$id]);
            $v = $st->fetch();
            if (!$v) { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Veículo não encontrado']); return; }
            $active = $pdo->prepare("SELECT 1 FROM trips WHERE vehicle_id = ? AND status = 'ACTIVE'");
            $active->execute([$id]);
            if ($active->fetch()) { $pdo->rollBack(); http_response_code(409); echo json_encode(['error' => 'Veículo em viagem não pode mudar de disponibilidade']); return; }
            $maintenance = $pdo->prepare('SELECT 1 FROM maintenance_orders WHERE vehicle_id = ? AND is_open = 1');
            $maintenance->execute([$id]);
            $hasMaintenance = (bool)$maintenance->fetch();
            if ($activate) {
                if ($v['status'] !== 'INACTIVE') { $pdo->rollBack(); http_response_code(409); echo json_encode(['error' => 'Só veículos inativos podem ser reativados']); return; }
                $status = $hasMaintenance ? 'MAINTENANCE'
                    : ((int)$v['current_odometer'] >= (int)$v['last_revision_odometer'] + (int)$v['revision_threshold_km'] ? 'AWAITING_REVISION' : 'AVAILABLE');
            } else {
                if (!in_array($v['status'], ['AVAILABLE', 'INACTIVE'], true) || $hasMaintenance) {
                    $pdo->rollBack(); http_response_code(409); echo json_encode(['error' => 'Conclua a manutenção ou revisão antes de inativar']); return;
                }
                $status = 'INACTIVE';
            }
            $pdo->prepare('UPDATE vehicles SET status = ? WHERE id = ?')->execute([$status, $id]);
            $pdo->commit();
            echo json_encode(['id' => $id, 'status' => $status]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            http_response_code(500); echo json_encode(['error' => 'Falha ao alterar disponibilidade']);
        }
    }

    /** Apaga o veículo definitivamente (somente sem histórico/registros vinculados). */
    public static function delete(string $id): void {
        Auth::requireRole('ADMIN');
        $pdo = Database::pdo();
        try {
            $pdo->beginTransaction();
            $st = $pdo->prepare('SELECT id, plate, status FROM vehicles WHERE id = ? FOR UPDATE');
            $st->execute([$id]);
            $v = $st->fetch();
            if (!$v) { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Veículo não encontrado']); return; }
            if ($v['status'] === 'IN_ROUTE') {
                $pdo->rollBack(); http_response_code(409);
                echo json_encode(['error' => 'Veículo em trânsito não pode ser apagado']); return;
            }
            $linked = $pdo->prepare('SELECT name FROM users WHERE assigned_vehicle_id = ? LIMIT 1');
            $linked->execute([$id]);
            $driverName = $linked->fetchColumn();
            if ($driverName) {
                $pdo->rollBack(); http_response_code(409);
                echo json_encode(['error' => 'Veículo vinculado ao motorista ' . $driverName . ' não pode ser apagado. Desvincule antes ou use Inativar.']); return;
            }
            $deps = [
                ['trips', 'histórico de viagens'],
                ['routes', 'rotas'],
                ['occurrences', 'ocorrências'],
                ['inspections', 'inspeções'],
                ['maintenance_orders', 'ordens de manutenção'],
                ['vehicle_locations', 'localizações'],
                ['alerts', 'alertas'],
                ['fines', 'multas'],
            ];
            foreach ($deps as $dep) {
                [$table, $label] = $dep;
                try {
                    $q = $pdo->prepare("SELECT 1 FROM $table WHERE vehicle_id = ? LIMIT 1");
                    $q->execute([$id]);
                    if ($q->fetchColumn()) {
                        $pdo->rollBack(); http_response_code(409);
                        echo json_encode(['error' => 'Veículo possui ' . $label . ' vinculadas e não pode ser apagado. Use Inativar para retirá-lo da frota.']); return;
                    }
                } catch (Throwable $e) { /* tabela ausente em instalações antigas */ }
            }
            $pdo->prepare('DELETE FROM vehicles WHERE id = ?')->execute([$id]);
            $pdo->commit();
            echo json_encode(['id' => $id, 'plate' => $v['plate'], 'deleted' => true]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            http_response_code(500); echo json_encode(['error' => 'Falha ao apagar veículo']);
        }
    }

    public static function sendToReview(string $id): void {
        $u = Auth::requireRole('ADMIN', 'REVIEWER');
        $pdo = Database::pdo();
        try {
            $pdo->beginTransaction();
            $st = $pdo->prepare('SELECT status FROM vehicles WHERE id = ? FOR UPDATE');
            $st->execute([$id]);
            $v = $st->fetch();
            if (!$v) { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Veículo não encontrado']); return; }
            if ($v['status'] !== 'AVAILABLE') { $pdo->rollBack(); http_response_code(409); echo json_encode(['error' => 'Só veículos disponíveis podem ser enviados para revisão']); return; }
            $active = $pdo->prepare("SELECT 1 FROM trips WHERE vehicle_id = ? AND status = 'ACTIVE'");
            $active->execute([$id]);
            $activeVehicleIds = self::activeRouteVehicleIds($pdo, DriverController::currentScheduleNow());
            if ($active->fetch() || isset($activeVehicleIds[$id])) {
                $pdo->rollBack(); http_response_code(409);
                echo json_encode(['error' => 'Veículo em trânsito não pode ser enviado para revisão']); return;
            }
            $pdo->prepare("UPDATE vehicles SET status='AWAITING_REVISION' WHERE id=?")->execute([$id]);
            $pdo->prepare('INSERT INTO maintenance_orders (id,vehicle_id,reason,opened_by_id) VALUES (?,?,?,?)')
                ->execute([Database::uuid(), $id, 'Revisão solicitada manualmente', $u['sub']]);
            $pdo->commit();
            echo json_encode(['id' => $id, 'status' => 'AWAITING_REVISION']);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            http_response_code(500); echo json_encode(['error' => 'Falha ao enviar para revisão']);
        }
    }
}
