<?php
class TripController {
    public static function checkIn(array $b): void {
        $u = Auth::requireRole('DRIVER');
        if (empty($b['vehicleId']) || !is_string($b['vehicleId'])) { http_response_code(422); echo json_encode(['error' => 'vehicleId obrigatório']); return; }
        $pdo = Database::pdo();
        try {
            $pdo->beginTransaction();
            // Serializa check-ins do mesmo motorista, inclusive para veículos diferentes.
            $driver = $pdo->prepare('SELECT status FROM users WHERE id = ? FOR UPDATE');
            $driver->execute([$u['sub']]);
            if ($driver->fetchColumn() !== 'ACTIVE') {
                $pdo->rollBack(); http_response_code(403); echo json_encode(['error' => 'Motorista inativo']); return;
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

            // Vincula automaticamente a rota determinada pelo administrativo (a mais antiga pendente).
            $rt = $pdo->prepare("SELECT id FROM routes WHERE driver_id = ? AND status = 'ASSIGNED' ORDER BY created_at ASC, id ASC LIMIT 1 FOR UPDATE");
            $rt->execute([$u['sub']]);
            $routeId = $rt->fetchColumn();
            if ($routeId) {
                $pdo->prepare("UPDATE routes SET status = 'IN_PROGRESS', trip_id = ?, vehicle_id = ?, started_at = NOW() WHERE id = ?")
                    ->execute([$tripId, $b['vehicleId'], $routeId]);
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
                    v.plate, v.brand, v.model, v.current_odometer,
                    r.id AS route_id, r.title AS route_title, r.origin AS route_origin,
                    r.destination AS route_destination, r.notes AS route_notes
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
}
