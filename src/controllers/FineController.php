<?php
/**
 * Multas de motoristas: o administrativo registra e o motorista recebe o alerta
 * com data, hora e local e confirma ciência.
 */
class FineController {
    public static function list(array $query): void {
        $u = Auth::requireRole('DRIVER', 'ADMIN');
        $pdo = Database::pdo();
        if ($u['role'] === 'DRIVER') {
            $st = $pdo->prepare(
                "SELECT f.id, f.driver_id, f.vehicle_id, f.description, f.location, f.fine_date, f.amount,
                        f.acknowledged_at, f.created_at, v.plate
                   FROM fines f LEFT JOIN vehicles v ON v.id = f.vehicle_id
                  WHERE f.driver_id = ?
                  ORDER BY f.fine_date DESC, f.created_at DESC"
            );
            $st->execute([$u['sub']]);
            echo json_encode(['fines' => $st->fetchAll()]); return;
        }
        $driverId = trim((string)($query['driver_id'] ?? ''));
        if ($driverId !== '') {
            $st = $pdo->prepare(
                "SELECT f.id, f.driver_id, f.vehicle_id, f.description, f.location, f.fine_date, f.amount,
                        f.acknowledged_at, f.created_at, v.plate
                   FROM fines f LEFT JOIN vehicles v ON v.id = f.vehicle_id
                  WHERE f.driver_id = ? ORDER BY f.fine_date DESC, f.created_at DESC"
            );
            $st->execute([$driverId]);
        } else {
            $st = $pdo->query(
                "SELECT f.id, f.driver_id, f.vehicle_id, f.description, f.location, f.fine_date, f.amount,
                        f.acknowledged_at, f.created_at, v.plate, u.name AS driver_name
                   FROM fines f JOIN users u ON u.id = f.driver_id
                   LEFT JOIN vehicles v ON v.id = f.vehicle_id
                  ORDER BY f.fine_date DESC, f.created_at DESC LIMIT 200"
            );
        }
        echo json_encode(['fines' => $st->fetchAll()]);
    }

    public static function create(array $b): void {
        $u = Auth::requireRole('ADMIN');
        $driverId = trim((string)($b['driver_id'] ?? ''));
        $description = trim((string)($b['description'] ?? ''));
        $location = trim((string)($b['location'] ?? ''));
        $date = (string)($b['date'] ?? '');
        $time = (string)($b['time'] ?? '');
        $vehicleId = isset($b['vehicle_id']) && $b['vehicle_id'] !== '' ? (string)$b['vehicle_id'] : null;
        $amount = null;

        if ($driverId === '') { http_response_code(422); echo json_encode(['error' => 'Selecione o motorista']); return; }
        if (!Validate::text($description, 2, 255)) { http_response_code(422); echo json_encode(['error' => 'Informe a descrição da multa (2 a 255 caracteres)']); return; }
        if (!Validate::text($location, 2, 200)) { http_response_code(422); echo json_encode(['error' => 'Informe o local da multa (2 a 200 caracteres)']); return; }
        if (!Validate::dateYmd($date)) { http_response_code(422); echo json_encode(['error' => 'Data inválida']); return; }
        if (!Validate::timeHm($time)) { http_response_code(422); echo json_encode(['error' => 'Hora inválida (use HH:MM)']); return; }
        if (isset($b['amount']) && $b['amount'] !== '' && $b['amount'] !== null) {
            if (!is_numeric($b['amount']) || (float)$b['amount'] < 0 || (float)$b['amount'] > 100000) {
                http_response_code(422); echo json_encode(['error' => 'Valor da multa inválido']); return;
            }
            $amount = round((float)$b['amount'], 2);
        }

        $pdo = Database::pdo();
        $dst = $pdo->prepare("SELECT id FROM users WHERE id = ? AND role = 'DRIVER'");
        $dst->execute([$driverId]);
        if (!$dst->fetch()) { http_response_code(404); echo json_encode(['error' => 'Motorista não encontrado']); return; }
        if ($vehicleId !== null) {
            $vst = $pdo->prepare('SELECT 1 FROM vehicles WHERE id = ?');
            $vst->execute([$vehicleId]);
            if (!$vst->fetch()) { http_response_code(422); echo json_encode(['error' => 'Veículo não encontrado']); return; }
        }

        $id = Database::uuid();
        $pdo->prepare(
            'INSERT INTO fines (id, driver_id, vehicle_id, description, location, fine_date, amount, created_by_id)
             VALUES (?,?,?,?,?,?,?,?)'
        )->execute([$id, $driverId, $vehicleId, $description, $location, "$date $time:00", $amount, $u['sub']]);
        http_response_code(201);
        echo json_encode(['id' => $id]);
    }

    public static function acknowledge(string $id): void {
        $u = Auth::requireRole('DRIVER');
        $pdo = Database::pdo();
        $st = $pdo->prepare('SELECT id, driver_id, acknowledged_at FROM fines WHERE id = ?');
        $st->execute([$id]);
        $fine = $st->fetch();
        if (!$fine) { http_response_code(404); echo json_encode(['error' => 'Multa não encontrada']); return; }
        if ($fine['driver_id'] !== $u['sub']) { http_response_code(403); echo json_encode(['error' => 'Esta multa não pertence a você']); return; }
        if ($fine['acknowledged_at'] === null) {
            $pdo->prepare('UPDATE fines SET acknowledged_at = NOW() WHERE id = ?')->execute([$id]);
        }
        echo json_encode(['id' => $id, 'acknowledged_at' => date('Y-m-d H:i:s')]);
    }
}
