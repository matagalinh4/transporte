<?php
/**
 * Rotas determinadas pelo administrativo e vinculadas ao motorista.
 * Ao fazer check-in o motorista assume a rota determinada mais antiga ainda pendente.
 */
class RouteController {
    public static function create(array $b): void {
        $u = Auth::requireRole('ADMIN');
        $title = trim((string)($b['title'] ?? ''));
        $origin = trim((string)($b['origin'] ?? ''));
        $destination = trim((string)($b['destination'] ?? ''));
        $notes = isset($b['notes']) && trim((string)$b['notes']) !== '' ? trim((string)$b['notes']) : null;
        $routePath = isset($b['routePath']) && trim((string)$b['routePath']) !== '' ? trim((string)$b['routePath']) : null;
        $departureTime = isset($b['departureTime']) && $b['departureTime'] !== '' && $b['departureTime'] !== null ? (string)$b['departureTime'] : null;
        $returnTime = isset($b['returnTime']) && $b['returnTime'] !== '' && $b['returnTime'] !== null ? (string)$b['returnTime'] : null;
        $driverId = trim((string)($b['driver_id'] ?? ''));

        if (!Validate::text($title, 2, 120)) { http_response_code(422); echo json_encode(['error' => 'Informe um título para a rota (2 a 120 caracteres)']); return; }
        if (!Validate::text($origin, 2, 160)) { http_response_code(422); echo json_encode(['error' => 'Informe a origem (2 a 160 caracteres)']); return; }
        if (!Validate::text($destination, 2, 160)) { http_response_code(422); echo json_encode(['error' => 'Informe o destino (2 a 160 caracteres)']); return; }
        if ($notes !== null && !Validate::text($notes, 1, 500)) { http_response_code(422); echo json_encode(['error' => 'Observações muito longas (máximo 500 caracteres)']); return; }
        if ($routePath !== null && !Validate::text($routePath, 1, 500)) { http_response_code(422); echo json_encode(['error' => 'Percurso muito longo (máximo 500 caracteres)']); return; }
        if ($departureTime !== null && !Validate::timeHm($departureTime)) { http_response_code(422); echo json_encode(['error' => 'Horário de saída inválido (use HH:MM)']); return; }
        if ($returnTime !== null && !Validate::timeHm($returnTime)) { http_response_code(422); echo json_encode(['error' => 'Horário de retorno inválido (use HH:MM)']); return; }
        if ($driverId === '') { http_response_code(422); echo json_encode(['error' => 'Selecione o motorista']); return; }

        $pdo = Database::pdo();
        $dst = $pdo->prepare("SELECT id, status FROM users WHERE id = ? AND role = 'DRIVER'");
        $dst->execute([$driverId]);
        $driver = $dst->fetch();
        if (!$driver) { http_response_code(404); echo json_encode(['error' => 'Motorista não encontrado']); return; }
        if ($driver['status'] !== 'ACTIVE') { http_response_code(409); echo json_encode(['error' => 'O motorista precisa estar ativo para receber rotas']); return; }

        $id = Database::uuid();
        $pdo->prepare(
            'INSERT INTO routes (id, title, origin, destination, notes, route_path, departure_time, return_time, driver_id, assigned_by_id, status)
             VALUES (?,?,?,?,?,?,?,?,?,?,?)'
        )->execute([$id, $title, $origin, $destination, $notes, $routePath, $departureTime, $returnTime, $driverId, $u['sub'], 'ASSIGNED']);
        http_response_code(201);
        echo json_encode(['id' => $id, 'status' => 'ASSIGNED']);
    }

    public static function list(): void {
        Auth::requireRole('ADMIN', 'REVIEWER');
        $pdo = Database::pdo();
        $rows = $pdo->query(
            "SELECT r.id, r.title, r.origin, r.destination, r.notes, r.route_path,
                    TIME_FORMAT(r.departure_time, '%H:%i') AS departure_time,
                    TIME_FORMAT(r.return_time, '%H:%i') AS return_time,
                    r.status, r.created_at, r.started_at, r.completed_at,
                    r.driver_id, u.name AS driver_name,
                    r.vehicle_id, v.plate, v.brand, v.model, r.trip_id
               FROM routes r
               JOIN users u ON u.id = r.driver_id
               LEFT JOIN vehicles v ON v.id = r.vehicle_id
              ORDER BY FIELD(r.status,'IN_PROGRESS','ASSIGNED','COMPLETED','CANCELED'), r.created_at DESC
              LIMIT 200"
        )->fetchAll();
        echo json_encode(['routes' => $rows]);
    }

    public static function my(): void {
        $u = Auth::requireRole('DRIVER');
        $pdo = Database::pdo();
        $st = $pdo->prepare(
            "SELECT r.id, r.title, r.origin, r.destination, r.notes, r.route_path,
                    TIME_FORMAT(r.departure_time, '%H:%i') AS departure_time,
                    TIME_FORMAT(r.return_time, '%H:%i') AS return_time,
                    r.status, r.created_at,
                    v.plate, v.brand, v.model
               FROM routes r
               LEFT JOIN vehicles v ON v.id = r.vehicle_id
              WHERE r.driver_id = ? AND r.status = 'ASSIGNED'
              ORDER BY r.created_at ASC, r.id ASC"
        );
        $st->execute([$u['sub']]);
        echo json_encode(['routes' => $st->fetchAll()]);
    }

    public static function cancel(string $id): void {
        Auth::requireRole('ADMIN');
        $pdo = Database::pdo();
        try {
            $pdo->beginTransaction();
            $st = $pdo->prepare('SELECT status FROM routes WHERE id = ? FOR UPDATE');
            $st->execute([$id]);
            $route = $st->fetch();
            if (!$route) { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Rota não encontrada']); return; }
            if ($route['status'] !== 'ASSIGNED') {
                $pdo->rollBack(); http_response_code(409); echo json_encode(['error' => 'Só é possível cancelar rotas determinadas e ainda não iniciadas']); return;
            }
            $pdo->prepare("UPDATE routes SET status = 'CANCELED' WHERE id = ?")->execute([$id]);
            $pdo->commit();
            echo json_encode(['id' => $id, 'status' => 'CANCELED']);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            http_response_code(500); echo json_encode(['error' => 'Falha ao cancelar rota']);
        }
    }
}
