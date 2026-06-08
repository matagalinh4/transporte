<?php
class ReviewerController {
    public static function queue(): void {
        Auth::requireRole('REVIEWER');
        $pdo = Database::pdo();
        $rows = $pdo->query(
            "SELECT id, plate, brand, model, status, current_odometer
               FROM vehicles
              WHERE status IN ('MAINTENANCE','AWAITING_REVISION')
              ORDER BY updated_at DESC"
        )->fetchAll();
        echo json_encode(['vehicles' => $rows]);
    }

    public static function inspection(string $vehicleId): void {
        Auth::requireRole('REVIEWER');
        $pdo = Database::pdo();
        $vst = $pdo->prepare(
            "SELECT id, plate, brand, model, year, status,
                    current_odometer, last_revision_odometer, revision_threshold_km
               FROM vehicles WHERE id = ?"
        );
        $vst->execute([$vehicleId]);
        $vehicle = $vst->fetch();
        if (!$vehicle) { http_response_code(404); echo json_encode(['error' => 'Veículo não encontrado']); return; }

        $cst = $pdo->prepare(
            "SELECT c.id, c.type, c.status, c.fuel_level, c.tires_ok, c.has_body_damage, c.notes, c.created_at
               FROM checklists c JOIN trips t ON t.id = c.trip_id
              WHERE t.vehicle_id = ?
              ORDER BY c.created_at DESC LIMIT 5"
        );
        $cst->execute([$vehicleId]);
        $checklists = $cst->fetchAll();

        $mst = $pdo->prepare(
            "SELECT id, reason, created_at FROM maintenance_orders
              WHERE vehicle_id = ? AND is_open = 1 ORDER BY created_at DESC"
        );
        $mst->execute([$vehicleId]);
        $maintenance = $mst->fetchAll();

        echo json_encode(['vehicle' => $vehicle, 'checklists' => $checklists, 'maintenance' => $maintenance]);
    }

    public static function validate(string $checklistId, array $b): void {
        $u = Auth::requireRole('REVIEWER');
        if (!array_key_exists('approve', $b)) { http_response_code(422); echo json_encode(['error' => 'Campo obrigatório: approve (true/false)']); return; }
        $approve = (bool)$b['approve'];
        $pdo = Database::pdo();
        try {
            $pdo->beginTransaction();
            $st = $pdo->prepare('SELECT c.id, t.vehicle_id FROM checklists c JOIN trips t ON t.id=c.trip_id WHERE c.id=? FOR UPDATE');
            $st->execute([$checklistId]);
            $row = $st->fetch();
            if (!$row) { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Checklist não encontrado']); return; }
            $pdo->prepare('UPDATE checklists SET status=?, reviewed_by_id=?, reviewed_at=NOW() WHERE id=?')
                ->execute([$approve ? 'APPROVED' : 'REJECTED', $u['sub'], $checklistId]);
            if (!$approve) {
                $pdo->prepare("UPDATE vehicles SET status='MAINTENANCE' WHERE id=? AND status<>'MAINTENANCE'")->execute([$row['vehicle_id']]);
                $pdo->prepare('INSERT INTO maintenance_orders (id,vehicle_id,reason,opened_by_id) VALUES (?,?,?,?)')
                    ->execute([Database::uuid(), $row['vehicle_id'], 'Checklist reprovado pelo revisor', $u['sub']]);
            }
            $pdo->commit();
            echo json_encode(['checklistId' => $checklistId, 'status' => $approve ? 'APPROVED' : 'REJECTED']);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            http_response_code(500); echo json_encode(['error' => 'Falha ao validar checklist']);
        }
    }

    public static function release(string $vehicleId, array $b): void {
        $u = Auth::requireRole('REVIEWER');
        $items = $b['items'] ?? null;
        if (!is_array($items) || !$items) {
            http_response_code(422); echo json_encode(['error' => 'Preencha o check-up do veículo antes de liberar']); return;
        }
        $nok = [];
        foreach ($items as $label => $val) {
            if (strtoupper((string)$val) === 'NOK') $nok[] = $label;
        }
        $approved = empty($nok);

        $pdo = Database::pdo();
        try {
            $pdo->beginTransaction();
            $st = $pdo->prepare('SELECT status, current_odometer FROM vehicles WHERE id = ? FOR UPDATE');
            $st->execute([$vehicleId]);
            $veh = $st->fetch();
            if (!$veh) { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Veículo não encontrado']); return; }
            if (!in_array($veh['status'], ['MAINTENANCE', 'AWAITING_REVISION'], true)) {
                $pdo->rollBack(); http_response_code(409); echo json_encode(['error' => 'Veículo não está bloqueado']); return;
            }

            $pdo->prepare('INSERT INTO inspections (id,vehicle_id,reviewer_id,items,approved,notes) VALUES (?,?,?,?,?,?)')
                ->execute([Database::uuid(), $vehicleId, $u['sub'], json_encode($items, JSON_UNESCAPED_UNICODE), $approved ? 1 : 0, $b['notes'] ?? null]);

            if (!$approved) {
                $reason = 'Inspeção reprovada: ' . implode(', ', $nok);
                $pdo->prepare("UPDATE vehicles SET status='MAINTENANCE' WHERE id=? AND status<>'MAINTENANCE'")->execute([$vehicleId]);
                $pdo->prepare('INSERT INTO maintenance_orders (id,vehicle_id,reason,opened_by_id) VALUES (?,?,?,?)')
                    ->execute([Database::uuid(), $vehicleId, $reason, $u['sub']]);
                $pdo->commit();
                echo json_encode(['released' => false, 'reason' => $reason]); return;
            }

            if ($veh['status'] === 'AWAITING_REVISION') {
                $pdo->prepare('UPDATE vehicles SET last_revision_odometer = current_odometer WHERE id = ?')->execute([$vehicleId]);
            }
            $pdo->prepare("UPDATE vehicles SET status = 'AVAILABLE' WHERE id = ?")->execute([$vehicleId]);
            $pdo->prepare('UPDATE maintenance_orders SET is_open = 0, closed_by_id = ?, closed_at = NOW() WHERE vehicle_id = ? AND is_open = 1')
                ->execute([$u['sub'], $vehicleId]);
            $pdo->commit();
            echo json_encode(['released' => true, 'status' => 'AVAILABLE']);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            http_response_code(500); echo json_encode(['error' => 'Falha ao concluir a inspeção']);
        }
    }
}
