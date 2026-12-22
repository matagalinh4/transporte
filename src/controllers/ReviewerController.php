<?php
class ReviewerController {
    public static function queue(): void {
        Auth::requireRole('REVIEWER');
        $pdo = Database::pdo();
        $rows = $pdo->query(
            "SELECT v.id, v.plate, v.brand, v.model, v.year, v.status, v.current_odometer,
                    v.last_revision_odometer, v.revision_threshold_km, v.updated_at,
                    (SELECT m.reason FROM maintenance_orders m
                      WHERE m.vehicle_id = v.id AND m.is_open = 1
                      ORDER BY m.created_at DESC LIMIT 1) AS maintenance_reason
               FROM vehicles v
              WHERE v.status IN ('MAINTENANCE','AWAITING_REVISION')
              ORDER BY v.updated_at DESC"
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

        $occurrences = OccurrenceController::forVehicle($pdo, $vehicleId);

        echo json_encode(['vehicle' => $vehicle, 'checklists' => $checklists, 'maintenance' => $maintenance, 'occurrences' => $occurrences]);
    }

    public static function validate(string $checklistId, array $b): void {
        $u = Auth::requireRole('REVIEWER');
        if (!is_bool($b['approve'] ?? null)) { http_response_code(422); echo json_encode(['error' => 'Campo obrigatório: approve (true/false)']); return; }
        $approve = $b['approve'];
        $pdo = Database::pdo();
        try {
            $pdo->beginTransaction();
            $st = $pdo->prepare('SELECT c.id, c.status, t.vehicle_id FROM checklists c JOIN trips t ON t.id=c.trip_id WHERE c.id=? FOR UPDATE');
            $st->execute([$checklistId]);
            $row = $st->fetch();
            if (!$row) { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Checklist não encontrado']); return; }
            if ($row['status'] !== 'SUBMITTED') { $pdo->rollBack(); http_response_code(409); echo json_encode(['error' => 'Checklist já validado']); return; }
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
        if (!Inspection::validItems($items) || (isset($b['notes']) && !is_string($b['notes']))) {
            http_response_code(422); echo json_encode(['error' => 'Preencha todos os itens do check-up com OK, NOK ou NA']); return;
        }
        $nok = [];
        foreach ($items as $label => $val) {
            if (strtoupper((string)$val) === 'NOK') $nok[] = $label;
        }
        $approved = empty($nok);

        $pdo = Database::pdo();
        try {
            $pdo->beginTransaction();
            $st = $pdo->prepare('SELECT status, current_odometer, last_revision_odometer, revision_threshold_km FROM vehicles WHERE id = ? FOR UPDATE');
            $st->execute([$vehicleId]);
            $veh = $st->fetch();
            if (!$veh) { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Veículo não encontrado']); return; }
            if (!in_array($veh['status'], ['MAINTENANCE', 'AWAITING_REVISION'], true)) {
                $pdo->rollBack(); http_response_code(409); echo json_encode(['error' => 'Veículo não está bloqueado']); return;
            }
            $active = $pdo->prepare("SELECT 1 FROM trips WHERE vehicle_id = ? AND status = 'ACTIVE'");
            $active->execute([$vehicleId]);
            if ($active->fetch()) { $pdo->rollBack(); http_response_code(409); echo json_encode(['error' => 'Aguarde o encerramento da viagem antes da inspeção']); return; }

            $pdo->prepare('INSERT INTO inspections (id,vehicle_id,reviewer_id,items,approved,notes) VALUES (?,?,?,?,?,?)')
                ->execute([Database::uuid(), $vehicleId, $u['sub'], json_encode($items, JSON_UNESCAPED_UNICODE), $approved ? 1 : 0, $b['notes'] ?? null]);

            if (!$approved) {
                // O detalhe completo permanece em inspections.items; reason cabe em VARCHAR(255).
                $reason = 'Inspeção reprovada: ' . count($nok) . ' item(ns) não conforme(s)';
                $pdo->prepare("UPDATE vehicles SET status='MAINTENANCE' WHERE id=? AND status<>'MAINTENANCE'")->execute([$vehicleId]);
                $pdo->prepare('INSERT INTO maintenance_orders (id,vehicle_id,reason,opened_by_id) VALUES (?,?,?,?)')
                    ->execute([Database::uuid(), $vehicleId, $reason, $u['sub']]);
                $pdo->commit();
                echo json_encode(['released' => false, 'reason' => $reason]); return;
            }

            if ($veh['status'] === 'AWAITING_REVISION') {
                $pdo->prepare('UPDATE vehicles SET last_revision_odometer = current_odometer WHERE id = ?')->execute([$vehicleId]);
            }
            $status = $veh['status'] !== 'AWAITING_REVISION'
                && (int)$veh['current_odometer'] >= (int)$veh['last_revision_odometer'] + (int)$veh['revision_threshold_km']
                ? 'AWAITING_REVISION' : 'AVAILABLE';
            $pdo->prepare('UPDATE vehicles SET status = ? WHERE id = ?')->execute([$status, $vehicleId]);
            $pdo->prepare('UPDATE maintenance_orders SET is_open = 0, closed_by_id = ?, closed_at = NOW() WHERE vehicle_id = ? AND is_open = 1')
                ->execute([$u['sub'], $vehicleId]);
            $pdo->commit();
            echo json_encode(['released' => $status === 'AVAILABLE', 'status' => $status]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            http_response_code(500); echo json_encode(['error' => 'Falha ao concluir a inspeção']);
        }
    }
}
