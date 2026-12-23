<?php
/**
 * Rotas determinadas pelo administrativo e vinculadas ao motorista (opcional).
 * Ao fazer check-in o motorista assume a rota determinada mais antiga ainda pendente.
 */
class RouteController {
    /**
     * Normaliza data/hora opcional aceitando "YYYY-MM-DDTHH:MM" (input datetime-local),
     * "YYYY-MM-DD HH:MM" ou com segundos. Retorna null quando vazio.
     *
     * @return array{ok: bool, value: ?string}
     */
    private static function normalizeDateTime(mixed $value): array {
        if ($value === null || $value === '') return ['ok' => true, 'value' => null];
        if (!is_string($value)) return ['ok' => false, 'value' => null];
        $v = trim($value);
        if ($v === '') return ['ok' => true, 'value' => null];
        if (!preg_match('/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2})?$/', $v, $m)) return ['ok' => false, 'value' => null];
        if (!Validate::dateYmd($m[1]) || !Validate::timeHm($m[2])) return ['ok' => false, 'value' => null];
        return ['ok' => true, 'value' => $m[1] . ' ' . $m[2] . ':00'];
    }

    /** Valida e monta os campos da rota (motorista é opcional). */
    private static function buildPayload(array $b): array {
        $title = trim((string)($b['title'] ?? ''));
        $origin = trim((string)($b['origin'] ?? ''));
        $destination = trim((string)($b['destination'] ?? ''));
        $notes = isset($b['notes']) && trim((string)$b['notes']) !== '' ? trim((string)$b['notes']) : null;
        $routePath = isset($b['routePath']) && trim((string)$b['routePath']) !== '' ? trim((string)$b['routePath']) : null;
        $driverId = isset($b['driver_id']) && $b['driver_id'] !== '' && $b['driver_id'] !== null ? trim((string)$b['driver_id']) : null;
        $routeMonth = isset($b['routeMonth']) && trim((string)$b['routeMonth']) !== '' ? trim((string)$b['routeMonth']) : null;
        if ($routeMonth !== null && !preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $routeMonth)) {
            return ['status' => 422, 'error' => 'Mês da rota inválido (use o formato AAAA-MM)'];
        }
        $routeDays = [];
        if (isset($b['routeDays']) && is_array($b['routeDays'])) {
            foreach ($b['routeDays'] as $day) {
                $day = trim((string)$day);
                if ($day === '') continue;
                if (!Validate::dateYmd($day)) return ['status' => 422, 'error' => 'Dia marcado no calendário inválido (use AAAA-MM-DD)'];
                $routeDays[] = $day;
            }
            $routeDays = array_values(array_unique($routeDays));
            sort($routeDays);
            if (count($routeDays) > 62) return ['status' => 422, 'error' => 'Marque no máximo 62 dias no calendário'];
        }
        $routeDaysJson = $routeDays ? json_encode($routeDays, JSON_UNESCAPED_SLASHES) : null;

        $totalDistanceKm = null;
        if (isset($b['totalDistanceKm']) && $b['totalDistanceKm'] !== '' && $b['totalDistanceKm'] !== null) {
            if (!is_numeric($b['totalDistanceKm']) || (float)$b['totalDistanceKm'] < 0 || (float)$b['totalDistanceKm'] > 100000) {
                return ['status' => 422, 'error' => 'Percurso total inválido (use um valor entre 0 e 100.000 km)'];
            }
            $totalDistanceKm = round((float)$b['totalDistanceKm'], 2);
        }
        $plannedDep = self::normalizeDateTime($b['plannedDepartureAt'] ?? null);
        if (!$plannedDep['ok']) return ['status' => 422, 'error' => 'Data/hora de saída inválida'];
        $plannedRet = self::normalizeDateTime($b['plannedReturnAt'] ?? null);
        if (!$plannedRet['ok']) return ['status' => 422, 'error' => 'Data/hora de retorno inválida'];
        if ($plannedDep['value'] !== null && $plannedRet['value'] !== null && $plannedRet['value'] < $plannedDep['value']) {
            return ['status' => 422, 'error' => 'Data/hora de retorno não pode ser anterior à data/hora de saída'];
        }

        if (!Validate::text($title, 2, 120)) return ['status' => 422, 'error' => 'Informe um título para a rota (2 a 120 caracteres)'];
        if (!Validate::text($origin, 2, 160)) return ['status' => 422, 'error' => 'Informe a origem (2 a 160 caracteres)'];
        if (!Validate::text($destination, 2, 160)) return ['status' => 422, 'error' => 'Informe o destino (2 a 160 caracteres)'];
        if ($notes !== null && !Validate::text($notes, 1, 500)) return ['status' => 422, 'error' => 'Observações muito longas (máximo 500 caracteres)'];
        if ($routePath !== null && !Validate::text($routePath, 1, 500)) return ['status' => 422, 'error' => 'Percurso muito longo (máximo 500 caracteres)'];

        if ($driverId !== null) {
            $pdo = Database::pdo();
            $dst = $pdo->prepare("SELECT id, status, activity_status FROM users WHERE id = ? AND role = 'DRIVER'");
            $dst->execute([$driverId]);
            $driver = $dst->fetch();
            if (!$driver) return ['status' => 404, 'error' => 'Motorista não encontrado'];
            if ($driver['status'] !== 'ACTIVE') return ['status' => 409, 'error' => 'O motorista precisa estar ativo para receber rotas'];
            if (!DriverController::canDrive($driver['activity_status'] ?? 'ATIVO')) {
                return ['status' => 409, 'error' => 'Motorista está com status "' . DriverController::activityLabel($driver['activity_status'] ?? 'ATIVO') . '" e não pode receber rotas'];
            }
        }

        return ['data' => [
            'title' => $title, 'origin' => $origin, 'destination' => $destination,
            'notes' => $notes, 'routePath' => $routePath, 'driverId' => $driverId,
            'totalDistanceKm' => $totalDistanceKm, 'routeMonth' => $routeMonth, 'routeDays' => $routeDaysJson,
            'plannedDepartureAt' => $plannedDep['value'], 'plannedReturnAt' => $plannedRet['value'],
        ]];
    }

    public static function create(array $b): void {
        $u = Auth::requireRole('ADMIN');
        $p = self::buildPayload($b);
        if (isset($p['error'])) { http_response_code($p['status'] ?? 422); echo json_encode(['error' => $p['error']]); return; }
        $d = $p['data'];
        $pdo = Database::pdo();
        $id = Database::uuid();
        $pdo->prepare(
            'INSERT INTO routes (id, title, origin, destination, notes, route_path, total_distance_km, route_month, route_days, planned_departure_at, planned_return_at, driver_id, assigned_by_id, status)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
        )->execute([
            $id, $d['title'], $d['origin'], $d['destination'], $d['notes'], $d['routePath'],
            $d['totalDistanceKm'], $d['routeMonth'], $d['routeDays'], $d['plannedDepartureAt'], $d['plannedReturnAt'],
            $d['driverId'], $u['sub'], 'ASSIGNED',
        ]);
        http_response_code(201);
        echo json_encode(['id' => $id, 'status' => 'ASSIGNED']);
    }

    public static function update(string $id, array $b): void {
        Auth::requireRole('ADMIN');
        $pdo = Database::pdo();
        $p = self::buildPayload($b);
        if (isset($p['error'])) { http_response_code($p['status'] ?? 422); echo json_encode(['error' => $p['error']]); return; }
        $d = $p['data'];
        try {
            $pdo->beginTransaction();
            $st = $pdo->prepare('SELECT status, driver_id FROM routes WHERE id = ? FOR UPDATE');
            $st->execute([$id]);
            $route = $st->fetch();
            if (!$route) { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Rota não encontrada']); return; }
            if (!in_array($route['status'], ['ASSIGNED', 'SUSPENDED'], true)) {
                $pdo->rollBack(); http_response_code(409);
                echo json_encode(['error' => 'Só é possível editar rotas vinculadas ou suspensas']); return;
            }
            $pdo->prepare(
                'UPDATE routes
                    SET title = ?, origin = ?, destination = ?, notes = ?, total_distance_km = ?, route_month = ?, route_days = ?,
                        planned_departure_at = ?, planned_return_at = ?, driver_id = ?
                  WHERE id = ?'
            )->execute([
                $d['title'], $d['origin'], $d['destination'], $d['notes'], $d['totalDistanceKm'], $d['routeMonth'], $d['routeDays'],
                $d['plannedDepartureAt'], $d['plannedReturnAt'], $d['driverId'], $id,
            ]);
            $oldDriver = $route['driver_id'] ?? null;
            if ($oldDriver !== null && $oldDriver !== '' && $oldDriver !== $d['driverId']) {
                $pdo->prepare('UPDATE users SET activity_route_id = NULL, activity_departure_at = NULL, activity_return_at = NULL WHERE id = ? AND activity_route_id = ?')
                    ->execute([$oldDriver, $id]);
            }
            $pdo->prepare('UPDATE users SET activity_departure_at = ?, activity_return_at = ? WHERE activity_route_id = ?')
                ->execute([$d['plannedDepartureAt'], $d['plannedReturnAt'], $id]);
            $pdo->commit();
            echo json_encode(['id' => $id, 'status' => $route['status'], 'updated' => true]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            http_response_code(500); echo json_encode(['error' => 'Falha ao atualizar rota']);
        }
    }

    /** Alterna a rota entre determinada (ASSIGNED) e suspensa (SUSPENDED). */
    public static function suspend(string $id): void {
        Auth::requireRole('ADMIN');
        $pdo = Database::pdo();
        try {
            $pdo->beginTransaction();
            $st = $pdo->prepare('SELECT status FROM routes WHERE id = ? FOR UPDATE');
            $st->execute([$id]);
            $route = $st->fetch();
            if (!$route) { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Rota não encontrada']); return; }
            if ($route['status'] === 'ASSIGNED') $new = 'SUSPENDED';
            elseif ($route['status'] === 'SUSPENDED') $new = 'ASSIGNED';
            else {
                $pdo->rollBack(); http_response_code(409);
                echo json_encode(['error' => 'Somente rotas determinadas ou suspensas podem ser suspensas/reativadas']); return;
            }
            $pdo->prepare('UPDATE routes SET status = ? WHERE id = ?')->execute([$new, $id]);
            $pdo->commit();
            echo json_encode(['id' => $id, 'status' => $new]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            http_response_code(500); echo json_encode(['error' => 'Falha ao alterar suspensão da rota']);
        }
    }

    public static function delete(string $id): void {
        Auth::requireRole('ADMIN');
        $pdo = Database::pdo();
        try {
            $pdo->beginTransaction();
            $st = $pdo->prepare('SELECT status FROM routes WHERE id = ? FOR UPDATE');
            $st->execute([$id]);
            $route = $st->fetch();
            if (!$route) { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Rota não encontrada']); return; }
            if ($route['status'] === 'IN_PROGRESS') {
                $pdo->rollBack(); http_response_code(409);
                echo json_encode(['error' => 'Não é possível apagar uma rota em andamento']); return;
            }
            $pdo->prepare('UPDATE users SET activity_route_id = NULL, activity_departure_at = NULL, activity_return_at = NULL WHERE activity_route_id = ?')->execute([$id]);
            $pdo->prepare('DELETE FROM routes WHERE id = ?')->execute([$id]);
            $pdo->commit();
            echo json_encode(['id' => $id, 'deleted' => true]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            http_response_code(500); echo json_encode(['error' => 'Falha ao apagar rota']);
        }
    }

    public static function list(): void {
        Auth::requireRole('ADMIN', 'REVIEWER');
        $pdo = Database::pdo();
        $rows = $pdo->query(
            "SELECT r.id, r.title, r.origin, r.destination, r.notes, r.route_path,
                    r.total_distance_km, r.route_month, r.route_days,
                    DATE_FORMAT(r.planned_departure_at, '%Y-%m-%d %H:%i') AS planned_departure_at,
                    DATE_FORMAT(r.planned_return_at, '%Y-%m-%d %H:%i') AS planned_return_at,
                    TIME_FORMAT(r.departure_time, '%H:%i') AS departure_time,
                    TIME_FORMAT(r.return_time, '%H:%i') AS return_time,
                    r.status, r.created_at, r.started_at, r.completed_at,
                    r.driver_id, u.name AS driver_name,
                    r.vehicle_id, v.plate, v.brand, v.model, r.trip_id
               FROM routes r
               LEFT JOIN users u ON u.id = r.driver_id
               LEFT JOIN vehicles v ON v.id = r.vehicle_id
              ORDER BY FIELD(r.status,'IN_PROGRESS','ASSIGNED','SUSPENDED','COMPLETED','CANCELED'), r.created_at DESC
              LIMIT 200"
        )->fetchAll();
        foreach ($rows as &$row) {
            $days = [];
            if (!empty($row['route_days'])) {
                $decoded = json_decode((string)$row['route_days'], true);
                if (is_array($decoded)) $days = array_values(array_filter(array_map('strval', $decoded)));
            }
            $row['route_days'] = $days;
        }
        unset($row);
        echo json_encode(['routes' => $rows]);
    }

    public static function my(): void {
        $u = Auth::requireRole('DRIVER');
        $pdo = Database::pdo();
        $st = $pdo->prepare(
            "SELECT r.id, r.title, r.origin, r.destination, r.notes, r.route_path,
                    r.total_distance_km, r.route_month, r.route_days,
                    DATE_FORMAT(r.planned_departure_at, '%Y-%m-%d %H:%i') AS planned_departure_at,
                    DATE_FORMAT(r.planned_return_at, '%Y-%m-%d %H:%i') AS planned_return_at,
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
        $rows = $st->fetchAll();
        foreach ($rows as &$row) {
            $days = [];
            if (!empty($row['route_days'])) {
                $decoded = json_decode((string)$row['route_days'], true);
                if (is_array($decoded)) $days = array_values(array_filter(array_map('strval', $decoded)));
            }
            $row['route_days'] = $days;
        }
        unset($row);
        echo json_encode(['routes' => $rows]);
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
