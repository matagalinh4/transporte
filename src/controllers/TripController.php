<?php
class TripController {
    public static function checkIn(array $b): void {
        $u = Auth::requireRole('DRIVER');
        if (empty($b['vehicleId']) || !is_string($b['vehicleId'])) { http_response_code(422); echo json_encode(['error' => 'vehicleId obrigatório']); return; }
        $pdo = Database::pdo();
        try {
            $pdo->beginTransaction();
            // Serializa check-ins do mesmo motorista, inclusive para veículos diferentes.
            $driver = $pdo->prepare('SELECT status, activity_status FROM users WHERE id = ? FOR UPDATE');
            $driver->execute([$u['sub']]);
            $drv = $driver->fetch();
            if (!$drv || $drv['status'] !== 'ACTIVE') {
                $pdo->rollBack(); http_response_code(403); echo json_encode(['error' => 'Motorista inativo']); return;
            }
            if (!DriverController::canDrive($drv['activity_status'] ?? 'ATIVO')) {
                $pdo->rollBack(); http_response_code(409);
                echo json_encode(['error' => 'Motorista está com status "' . DriverController::activityLabel($drv['activity_status'] ?? 'ATIVO') . '" e não pode iniciar viagens']); return;
            }
            $st = $pdo->prepare('SELECT status, current_odometer, last_revision_odometer, revision_threshold_km FROM vehicles WHERE id = ? FOR UPDATE');
            $st->execute([$b['vehicleId']]);
            $v = $st->fetch();
            if (!$v || $v['status'] !== 'AVAILABLE') {
                $pdo->rollBack();
                http_response_code(409); echo json_encode(['error' => 'Veículo indisponível para check-in']); return;
            }
            $busy = $pdo->prepare("SELECT 1 FROM trips WHERE vehicle_id = ? AND status = 'ACTIVE'");
            $busy->execute([$b['vehicleId']]);
            $maintenance = $pdo->prepare('SELECT 1 FROM maintenance_orders WHERE vehicle_id = ? AND is_open = 1');
            $maintenance->execute([$b['vehicleId']]);
            if ($busy->fetch() || $maintenance->fetch() || (int)$v['current_odometer'] >= (int)$v['last_revision_odometer'] + (int)$v['revision_threshold_km']) {
                $pdo->rollBack(); http_response_code(409); echo json_encode(['error' => 'Veículo em uso ou com manutenção pendente']); return;
            }
            // impede o motorista de estar em duas rotas ao mesmo tempo
            $open = $pdo->prepare("SELECT 1 FROM trips WHERE driver_id = ? AND status = 'ACTIVE' FOR UPDATE");
            $open->execute([$u['sub']]);
            if ($open->fetch()) { $pdo->rollBack(); http_response_code(409); echo json_encode(['error' => 'Você já tem uma rota em andamento']); return; }

            $pdo->prepare('UPDATE vehicles SET status = ? WHERE id = ?')->execute(['IN_ROUTE', $b['vehicleId']]);
            $tripId = Database::uuid();
            $pdo->prepare('INSERT INTO trips (id,vehicle_id,driver_id,start_odometer) VALUES (?,?,?,?)')
                ->execute([$tripId, $b['vehicleId'], $u['sub'], $v['current_odometer']]);

            // O veículo utilizado passa a ser o veículo vinculado ao motorista (sem precisar de rota).
            $pdo->prepare('UPDATE users SET assigned_vehicle_id = NULL, assigned_at = NULL WHERE assigned_vehicle_id = ? AND id <> ?')
                ->execute([$b['vehicleId'], $u['sub']]);
            $pdo->prepare('UPDATE users SET assigned_vehicle_id = ?, assigned_at = NOW() WHERE id = ?')
                ->execute([$b['vehicleId'], $u['sub']]);

            // Vincula automaticamente a rota determinada pelo administrativo (a mais antiga pendente):
            // prioriza as rotas vinculadas ao motorista e, se não houver, assume a mais antiga sem vínculo.
            $rt = $pdo->prepare(
                "SELECT id FROM routes
                  WHERE status = 'ASSIGNED' AND (driver_id = ? OR driver_id IS NULL)
                  ORDER BY (driver_id = ?) DESC, created_at ASC, id ASC
                  LIMIT 1 FOR UPDATE"
            );
            $rt->execute([$u['sub'], $u['sub']]);
            $routeId = $rt->fetchColumn();
            if ($routeId) {
                $pdo->prepare("UPDATE routes SET status = 'IN_PROGRESS', trip_id = ?, vehicle_id = ?, started_at = NOW(), driver_id = COALESCE(driver_id, ?) WHERE id = ?")
                    ->execute([$tripId, $b['vehicleId'], $u['sub'], $routeId]);
            }

            $pdo->commit();
            http_response_code(201); echo json_encode(['tripId' => $tripId, 'routeId' => $routeId ?: null]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            http_response_code(500); echo json_encode(['error' => 'Falha no check-in']);
        }
    }

    public static function active(): void {
        $u = Auth::requireRole('DRIVER');
        $pdo = Database::pdo();
        $st = $pdo->prepare(
            "SELECT t.id, t.vehicle_id, t.start_odometer, t.started_at,
                    t.route_distance_km,
                    TIME_FORMAT(t.departure_time, '%H:%i') AS departure_time,
                    TIME_FORMAT(t.return_time, '%H:%i') AS return_time,
                    v.plate, v.brand, v.model, v.current_odometer,
                    r.id AS route_id, r.title AS route_title, r.origin AS route_origin,
                    r.destination AS route_destination, r.notes AS route_notes,
                    r.route_path AS route_path,
                    r.total_distance_km AS route_total_km,
                    DATE_FORMAT(r.planned_departure_at, '%Y-%m-%d %H:%i') AS route_planned_departure_at,
                    DATE_FORMAT(r.planned_return_at, '%Y-%m-%d %H:%i') AS route_planned_return_at,
                    TIME_FORMAT(r.departure_time, '%H:%i') AS route_departure_time,
                    TIME_FORMAT(r.return_time, '%H:%i') AS route_return_time
               FROM trips t
               JOIN vehicles v ON v.id = t.vehicle_id
               LEFT JOIN routes r ON r.trip_id = t.id
              WHERE t.driver_id = ? AND t.status = 'ACTIVE'
              ORDER BY t.started_at DESC LIMIT 1"
        );
        $st->execute([$u['sub']]);
        $trip = $st->fetch();
        if (!$trip) { echo json_encode(['trip' => null]); return; }

        $dep = $pdo->prepare("SELECT 1 FROM checklists WHERE trip_id = ? AND type = 'DEPARTURE'");
        $dep->execute([$trip['id']]);
        $trip['hasDeparture'] = (bool)$dep->fetch();
        echo json_encode(['trip' => $trip]);
    }

    /** Registra uma posição do veículo durante a viagem ativa do motorista. */
    public static function location(string $tripId, array $b): void {
        $u = Auth::requireRole('DRIVER');
        $lat = $b['lat'] ?? null;
        $lng = $b['lng'] ?? null;
        if (!is_numeric($lat) || !is_numeric($lng)) {
            http_response_code(422); echo json_encode(['error' => 'lat e lng são obrigatórios']); return;
        }
        $lat = (float)$lat; $lng = (float)$lng;
        if ($lat < -90 || $lat > 90 || $lng < -180 || $lng > 180) {
            http_response_code(422); echo json_encode(['error' => 'Coordenadas inválidas']); return;
        }
        $speed = null;
        if (isset($b['speed']) && $b['speed'] !== '' && $b['speed'] !== null) {
            if (!is_numeric($b['speed']) || (float)$b['speed'] < 0 || (float)$b['speed'] > 400) {
                http_response_code(422); echo json_encode(['error' => 'Velocidade inválida']); return;
            }
            $speed = round((float)$b['speed'], 2);
        }

        $pdo = Database::pdo();
        $st = $pdo->prepare('SELECT vehicle_id, driver_id, status FROM trips WHERE id = ?');
        $st->execute([$tripId]);
        $trip = $st->fetch();
        if (!$trip) { http_response_code(404); echo json_encode(['error' => 'Viagem não encontrada']); return; }
        if ($trip['driver_id'] !== $u['sub']) { http_response_code(403); echo json_encode(['error' => 'Esta viagem não é sua']); return; }
        if ($trip['status'] !== 'ACTIVE') { http_response_code(409); echo json_encode(['error' => 'Viagem não está ativa']); return; }

        $pdo->prepare('INSERT INTO vehicle_locations (vehicle_id, lat, lng, speed) VALUES (?,?,?,?)')
            ->execute([$trip['vehicle_id'], round($lat, 7), round($lng, 7), $speed]);
        http_response_code(201);
        echo json_encode(['ok' => true]);
    }

    /**
     * Salva os dados opcionais da rota informados pelo motorista durante a viagem:
     * distância da rota (km), horário de saída e horário de retorno (HH:MM).
     */
    public static function updateRouteInfo(string $tripId, array $b): void {
        $u = Auth::requireRole('DRIVER');
        $pdo = Database::pdo();
        $st = $pdo->prepare(
            "SELECT id, driver_id, status, route_distance_km,
                    TIME_FORMAT(departure_time, '%H:%i') AS departure_time,
                    TIME_FORMAT(return_time, '%H:%i') AS return_time
               FROM trips WHERE id = ?"
        );
        $st->execute([$tripId]);
        $trip = $st->fetch();
        if (!$trip) { http_response_code(404); echo json_encode(['error' => 'Viagem não encontrada']); return; }
        if ($trip['driver_id'] !== $u['sub']) { http_response_code(403); echo json_encode(['error' => 'Esta viagem não é sua']); return; }
        if ($trip['status'] !== 'ACTIVE') { http_response_code(409); echo json_encode(['error' => 'A viagem não está ativa']); return; }

        $rf = self::normalizeRouteFields($b, $trip);
        if (isset($rf['error'])) { http_response_code(422); echo json_encode(['error' => $rf['error']]); return; }

        $pdo->prepare('UPDATE trips SET route_distance_km = ?, departure_time = ?, return_time = ? WHERE id = ?')
            ->execute([$rf['routeDistanceKm'], $rf['departureTime'], $rf['returnTime'], $tripId]);

        echo json_encode([
            'id' => $tripId,
            'route_distance_km' => $rf['routeDistanceKm'],
            'departure_time' => $rf['departureTime'] !== null ? substr($rf['departureTime'], 0, 5) : null,
            'return_time' => $rf['returnTime'] !== null ? substr($rf['returnTime'], 0, 5) : null,
        ]);
    }

    /**
     * Normaliza/valida os campos opcionais da rota. Campos ausentes mantêm o valor atual;
     * campos vazios/null limpam o valor.
     *
     * @return array{routeDistanceKm: ?float, departureTime: ?string, returnTime: ?string}|array{error: string}
     */
    public static function normalizeRouteFields(array $b, array $cur): array {
        $dist = isset($cur['route_distance_km']) && $cur['route_distance_km'] !== null ? (float)$cur['route_distance_km'] : null;
        $dep  = isset($cur['departure_time']) && $cur['departure_time'] !== null && $cur['departure_time'] !== '' ? substr((string)$cur['departure_time'], 0, 5) : null;
        $ret  = isset($cur['return_time']) && $cur['return_time'] !== null && $cur['return_time'] !== '' ? substr((string)$cur['return_time'], 0, 5) : null;

        if (array_key_exists('routeDistanceKm', $b)) {
            $v = $b['routeDistanceKm'];
            if ($v === null || $v === '') {
                $dist = null;
            } elseif (!is_numeric($v) || (float)$v < 0 || (float)$v > 100000) {
                return ['error' => 'Distância da rota inválida (use um valor entre 0 e 100.000 km)'];
            } else {
                $dist = round((float)$v, 2);
            }
        }
        if (array_key_exists('departureTime', $b)) {
            $v = $b['departureTime'];
            if ($v === null || $v === '') {
                $dep = null;
            } elseif (!Validate::timeHm($v)) {
                return ['error' => 'Horário de saída inválido (use HH:MM)'];
            } else {
                $dep = $v;
            }
        }
        if (array_key_exists('returnTime', $b)) {
            $v = $b['returnTime'];
            if ($v === null || $v === '') {
                $ret = null;
            } elseif (!Validate::timeHm($v)) {
                return ['error' => 'Horário de retorno inválido (use HH:MM)'];
            } else {
                $ret = $v;
            }
        }
        return ['routeDistanceKm' => $dist, 'departureTime' => $dep, 'returnTime' => $ret];
    }
}
