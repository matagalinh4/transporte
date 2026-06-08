<?php
class TripController {
    public static function checkIn(array $b): void {
        $u = Auth::requireRole('DRIVER');
        if (empty($b['vehicleId'])) { http_response_code(422); echo json_encode(['error' => 'vehicleId obrigatório']); return; }
        $pdo = Database::pdo();
        try {
            $pdo->beginTransaction();
            $st = $pdo->prepare('SELECT status, current_odometer FROM vehicles WHERE id = ? FOR UPDATE');
            $st->execute([$b['vehicleId']]);
            $v = $st->fetch();
            if (!$v || $v['status'] !== 'AVAILABLE') {
                $pdo->rollBack();
                http_response_code(409); echo json_encode(['error' => 'Veículo indisponível para check-in']); return;
            }
            // impede o motorista de estar em duas rotas ao mesmo tempo
            $open = $pdo->prepare("SELECT 1 FROM trips WHERE driver_id = ? AND status = 'ACTIVE'");
            $open->execute([$u['sub']]);
            if ($open->fetch()) { $pdo->rollBack(); http_response_code(409); echo json_encode(['error' => 'Você já tem uma rota em andamento']); return; }

            $pdo->prepare('UPDATE vehicles SET status = ? WHERE id = ?')->execute(['IN_ROUTE', $b['vehicleId']]);
            $tripId = Database::uuid();
            $pdo->prepare('INSERT INTO trips (id,vehicle_id,driver_id,start_odometer) VALUES (?,?,?,?)')
                ->execute([$tripId, $b['vehicleId'], $u['sub'], $v['current_odometer']]);
            $pdo->commit();
            http_response_code(201); echo json_encode(['tripId' => $tripId]);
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
                    v.plate, v.brand, v.model, v.current_odometer
               FROM trips t JOIN vehicles v ON v.id = t.vehicle_id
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
}
