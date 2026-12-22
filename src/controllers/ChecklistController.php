<?php
class ChecklistController {
    public static function submit(string $tripId, array $b): void {
        $u = Auth::requireRole('DRIVER');

        foreach (['type', 'fuelLevel', 'tiresOk', 'hasBodyDamage'] as $f) {
            if (!array_key_exists($f, $b)) {
                http_response_code(422);
                echo json_encode(['error' => "Campo obrigatório: $f"]);
                return;
            }
        }
        if (!is_string($b['type']) || !is_int($b['fuelLevel']) || $b['fuelLevel'] < 0 || $b['fuelLevel'] > 100
            || !is_bool($b['tiresOk']) || !is_bool($b['hasBodyDamage'])
            || (isset($b['notes']) && !is_string($b['notes']))) {
            http_response_code(422); echo json_encode(['error' => 'Informe combustível de 0 a 100 e condições como true/false']); return;
        }
        $type = strtoupper($b['type']);
        if (!in_array($type, ['DEPARTURE', 'RETURN'], true)) {
            http_response_code(422);
            echo json_encode(['error' => 'type deve ser DEPARTURE ou RETURN']);
            return;
        }

        if ($type === 'RETURN' && (!is_int($b['endOdometer'] ?? null) || $b['endOdometer'] < 0 || $b['endOdometer'] > 2147483647)) {
            http_response_code(422); echo json_encode(['error' => 'endOdometer deve ser um inteiro não negativo']); return;
        }

        $pdo = Database::pdo();
        try {
            $pdo->beginTransaction();

            $st = $pdo->prepare(
                "SELECT vehicle_id, driver_id, status, start_odometer,
                        route_distance_km,
                        TIME_FORMAT(departure_time, '%H:%i') AS departure_time,
                        TIME_FORMAT(return_time, '%H:%i') AS return_time
                   FROM trips WHERE id = ? FOR UPDATE"
            );
            $st->execute([$tripId]);
            $trip = $st->fetch();
            if (!$trip)                           { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Viagem não encontrada']); return; }
            if ($trip['driver_id'] !== $u['sub']) { $pdo->rollBack(); http_response_code(403); echo json_encode(['error' => 'Esta viagem não é sua']); return; }
            if ($trip['status'] !== 'ACTIVE')     { $pdo->rollBack(); http_response_code(409); echo json_encode(['error' => 'Viagem não está ativa']); return; }

            $dup = $pdo->prepare('SELECT 1 FROM checklists WHERE trip_id = ? AND type = ?');
            $dup->execute([$tripId, $type]);
            if ($dup->fetch()) { $pdo->rollBack(); http_response_code(409); echo json_encode(['error' => "Checklist de $type já enviado"]); return; }

            if ($type === 'RETURN') {
                $departure = $pdo->prepare("SELECT 1 FROM checklists WHERE trip_id = ? AND type = 'DEPARTURE'");
                $departure->execute([$tripId]);
                if (!$departure->fetch()) { $pdo->rollBack(); http_response_code(409); echo json_encode(['error' => 'Envie o checklist de saída antes do retorno']); return; }
            }

            $vst = $pdo->prepare('SELECT status, current_odometer, last_revision_odometer, revision_threshold_km FROM vehicles WHERE id = ? FOR UPDATE');
            $vst->execute([$trip['vehicle_id']]);
            $veh = $vst->fetch();

            $tiresOk   = (bool)$b['tiresOk'];
            $hasDamage = (bool)$b['hasBodyDamage'];
            $reproved  = $hasDamage || !$tiresOk;

            $cid = Database::uuid();
            $pdo->prepare(
                'INSERT INTO checklists (id,trip_id,type,fuel_level,tires_ok,has_body_damage,items,notes,status)
                 VALUES (?,?,?,?,?,?,?,?,?)'
            )->execute([
                $cid, $tripId, $type, (int)$b['fuelLevel'],
                $tiresOk ? 1 : 0, $hasDamage ? 1 : 0,
                isset($b['items']) ? json_encode($b['items']) : null,
                $b['notes'] ?? null, 'SUBMITTED',
            ]);

            $newStatus = null;

            if ($type === 'DEPARTURE') {
                if ($reproved) {
                    $pdo->prepare('UPDATE trips SET status = ?, ended_at = NOW() WHERE id = ?')->execute(['ABORTED', $tripId]);
                    self::block($pdo, $trip['vehicle_id'], $u['sub'], 'Checklist de saída reprovado');
                    // Devolve a rota determinada para o motorista poder tentar novamente.
                    $pdo->prepare("UPDATE routes SET status = 'ASSIGNED', trip_id = NULL, vehicle_id = NULL, started_at = NULL WHERE trip_id = ? AND status = 'IN_PROGRESS'")->execute([$tripId]);
                    $newStatus = 'MAINTENANCE';
                }
            } else { // RETURN
                if (!isset($b['endOdometer'])) { $pdo->rollBack(); http_response_code(422); echo json_encode(['error' => 'endOdometer é obrigatório no retorno']); return; }
                $endOdo = (int)$b['endOdometer'];
                if ($endOdo < max((int)$trip['start_odometer'], (int)$veh['current_odometer'])) { $pdo->rollBack(); http_response_code(422); echo json_encode(['error' => 'endOdometer menor que a quilometragem registrada']); return; }

                $rf = TripController::normalizeRouteFields($b, $trip);
                if (isset($rf['error'])) { $pdo->rollBack(); http_response_code(422); echo json_encode(['error' => $rf['error']]); return; }
                $pdo->prepare('UPDATE trips SET status = ?, end_odometer = ?, ended_at = NOW(), route_distance_km = ?, departure_time = ?, return_time = ? WHERE id = ?')
                    ->execute(['COMPLETED', $endOdo, $rf['routeDistanceKm'], $rf['departureTime'], $rf['returnTime'], $tripId]);
                $pdo->prepare('UPDATE vehicles SET current_odometer = ? WHERE id = ?')->execute([$endOdo, $trip['vehicle_id']]);
                $pdo->prepare("UPDATE routes SET status = 'COMPLETED', completed_at = NOW() WHERE trip_id = ? AND status = 'IN_PROGRESS'")->execute([$tripId]);

                $maintenance = $pdo->prepare('SELECT 1 FROM maintenance_orders WHERE vehicle_id = ? AND is_open = 1');
                $maintenance->execute([$trip['vehicle_id']]);
                $hasOpenMaintenance = (bool)$maintenance->fetch();
                if ($reproved) {
                    self::block($pdo, $trip['vehicle_id'], $u['sub'], 'Checklist de retorno reprovado');
                    $newStatus = 'MAINTENANCE';
                } elseif ($veh['status'] === 'INACTIVE') {
                    $newStatus = 'INACTIVE';
                } elseif ($veh['status'] === 'MAINTENANCE' || $hasOpenMaintenance) {
                    $pdo->prepare("UPDATE vehicles SET status = 'MAINTENANCE' WHERE id = ?")->execute([$trip['vehicle_id']]);
                    $newStatus = 'MAINTENANCE';
                } elseif ($veh['status'] === 'AWAITING_REVISION' || $endOdo >= (int)$veh['last_revision_odometer'] + (int)$veh['revision_threshold_km']) {
                    $pdo->prepare("UPDATE vehicles SET status = 'AWAITING_REVISION' WHERE id = ?")->execute([$trip['vehicle_id']]);
                    $newStatus = 'AWAITING_REVISION';
                } else {
                    $pdo->prepare("UPDATE vehicles SET status = 'AVAILABLE' WHERE id = ?")->execute([$trip['vehicle_id']]);
                    $newStatus = 'AVAILABLE';
                }
            }

            $pdo->commit();
            http_response_code(201);
            echo json_encode(['checklistId' => $cid, 'reproved' => $reproved, 'vehicleStatus' => $newStatus ?? 'IN_ROUTE']);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            http_response_code(500);
            echo json_encode(['error' => 'Falha ao registrar checklist']);
        }
    }

    private static function block(PDO $pdo, string $vehicleId, string $by, string $reason): void {
        $pdo->prepare("UPDATE vehicles SET status = 'MAINTENANCE' WHERE id = ?")->execute([$vehicleId]);
        $pdo->prepare('INSERT INTO maintenance_orders (id,vehicle_id,reason,opened_by_id) VALUES (?,?,?,?)')
            ->execute([Database::uuid(), $vehicleId, $reason, $by]);
    }
}
