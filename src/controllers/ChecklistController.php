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
        $type = strtoupper((string)$b['type']);
        if (!in_array($type, ['DEPARTURE', 'RETURN'], true)) {
            http_response_code(422);
            echo json_encode(['error' => 'type deve ser DEPARTURE ou RETURN']);
            return;
        }

        $pdo = Database::pdo();
        try {
            $pdo->beginTransaction();

            $st = $pdo->prepare('SELECT vehicle_id, driver_id, status, start_odometer FROM trips WHERE id = ? FOR UPDATE');
            $st->execute([$tripId]);
            $trip = $st->fetch();
            if (!$trip)                           { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Viagem não encontrada']); return; }
            if ($trip['driver_id'] !== $u['sub']) { $pdo->rollBack(); http_response_code(403); echo json_encode(['error' => 'Esta viagem não é sua']); return; }
            if ($trip['status'] !== 'ACTIVE')     { $pdo->rollBack(); http_response_code(409); echo json_encode(['error' => 'Viagem não está ativa']); return; }

            $dup = $pdo->prepare('SELECT 1 FROM checklists WHERE trip_id = ? AND type = ?');
            $dup->execute([$tripId, $type]);
            if ($dup->fetch()) { $pdo->rollBack(); http_response_code(409); echo json_encode(['error' => "Checklist de $type já enviado"]); return; }

            $vst = $pdo->prepare('SELECT current_odometer, last_revision_odometer, revision_threshold_km FROM vehicles WHERE id = ? FOR UPDATE');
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
                    $newStatus = 'MAINTENANCE';
                }
            } else { // RETURN
                if (!isset($b['endOdometer'])) { $pdo->rollBack(); http_response_code(422); echo json_encode(['error' => 'endOdometer é obrigatório no retorno']); return; }
                $endOdo = (int)$b['endOdometer'];
                if ($endOdo < (int)$trip['start_odometer']) { $pdo->rollBack(); http_response_code(422); echo json_encode(['error' => 'endOdometer menor que o inicial']); return; }

                $pdo->prepare('UPDATE trips SET status = ?, end_odometer = ?, ended_at = NOW() WHERE id = ?')->execute(['COMPLETED', $endOdo, $tripId]);
                $pdo->prepare('UPDATE vehicles SET current_odometer = ? WHERE id = ?')->execute([$endOdo, $trip['vehicle_id']]);

                if ($reproved) {
                    self::block($pdo, $trip['vehicle_id'], $u['sub'], 'Checklist de retorno reprovado');
                    $newStatus = 'MAINTENANCE';
                } elseif ($endOdo >= (int)$veh['last_revision_odometer'] + (int)$veh['revision_threshold_km']) {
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
