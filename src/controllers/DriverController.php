<?php
class DriverController {
    /** Status da conta do motorista (administrativo). */
    public const ACTIVITY_STATUSES = ['ATIVO', 'IMPEDIDO', 'SUSPENSO', 'FERIAS_AFASTAMENTO', 'FOLGA'];
    public const ALLOWED_TO_DRIVE  = ['ATIVO'];
    public const ACTIVITY_LABELS   = [
        'ATIVO'              => 'Ativo',
        'IMPEDIDO'           => 'Impedido',
        'SUSPENSO'           => 'Suspenso',
        'FERIAS_AFASTAMENTO' => 'Férias / afastamento',
        'FOLGA'              => 'Folga',
    ];

    public static function activityLabel(?string $status): string {
        $status = $status ?: 'ATIVO';
        return self::ACTIVITY_LABELS[$status] ?? $status;
    }

    public static function canDrive(?string $status): bool {
        return in_array($status ?: 'ATIVO', self::ALLOWED_TO_DRIVE, true);
    }

    /**
     * Verifica se uma rota está vigente agora conforme a programação:
     * - com dias marcados no calendário (route_days) ou mês inteiro (route_month): somente nos dias
     *   marcados e dentro do horário marcado (saída/retorno; sem horário = dia inteiro);
     * - com datas/horários manuais: entre a saída e o retorno previstos;
     * - sem programação definida: considera-se vigente (rota vinculada sem calendário/datas).
     */
    private static function routeScheduleActive(array $route, string $now): bool {
        $today = substr($now, 0, 10);
        $nowMin = substr($now, 0, 16);
        $curTime = substr($now, 11, 5);

        $days = [];
        if (!empty($route['route_days'])) {
            $decoded = json_decode((string)$route['route_days'], true);
            if (is_array($decoded)) {
                foreach ($decoded as $d) {
                    $d = trim((string)$d);
                    if ($d !== '') $days[] = $d;
                }
            }
        }
        $month = trim((string)($route['route_month'] ?? ''));
        $dep = trim((string)($route['planned_departure_at'] ?? ''));
        $ret = trim((string)($route['planned_return_at'] ?? ''));

        if ($days || $month !== '') {
            $dayOk = ($days && in_array($today, $days, true)) || ($month !== '' && substr($today, 0, 7) === $month);
            if (!$dayOk) return false;
            $depTime = $dep !== '' ? substr($dep, 11, 5) : null;
            $retTime = $ret !== '' ? substr($ret, 11, 5) : null;
            if ($depTime === null && $retTime === null) return true;
            $depTime = $depTime ?? '00:00';
            $retTime = $retTime ?? '23:59';
            if ($depTime <= $retTime) return $curTime >= $depTime && $curTime <= $retTime;
            return $curTime >= $depTime || $curTime <= $retTime;
        }

        if ($dep !== '' || $ret !== '') {
            if ($dep !== '' && $nowMin < substr($dep, 0, 16)) return false;
            if ($ret !== '' && $nowMin > substr($ret, 0, 16)) return false;
            return true;
        }
        return true;
    }

    /** Horário local usado para comparar a programação das rotas (padrão: America/Bahia; ajustável por APP_TIMEZONE). */
    private static function currentScheduleNow(): string {
        $tzName = getenv('APP_TIMEZONE') ?: 'America/Bahia';
        try { $tz = new DateTimeZone($tzName); } catch (Throwable $e) { $tz = new DateTimeZone('America/Sao_Paulo'); }
        return (new DateTime('now', $tz))->format('Y-m-d H:i:s');
    }

    /**
     * Retorna os motoristas com rota atual vigente (status ASSIGNED/IN_PROGRESS) conforme o horário.
     *
     * @return array<string, bool>
     */
    private static function driversWithActiveRoute(PDO $pdo, string $now, ?string $onlyDriverId = null): array {
        $sql =
            "SELECT DISTINCT u.id AS driver_id, r.id AS route_id, r.route_days, r.route_month,
                    DATE_FORMAT(r.planned_departure_at, '%Y-%m-%d %H:%i') AS planned_departure_at,
                    DATE_FORMAT(r.planned_return_at, '%Y-%m-%d %H:%i') AS planned_return_at
               FROM users u
               JOIN routes r ON (r.driver_id = u.id OR r.id = u.activity_route_id)
              WHERE u.role = 'DRIVER'
                AND r.status IN ('ASSIGNED','IN_PROGRESS')";
        $params = [];
        if ($onlyDriverId !== null) {
            $sql .= ' AND u.id = ?';
            $params[] = $onlyDriverId;
        }
        $st = $pdo->prepare($sql);
        $st->execute($params);
        $active = [];
        foreach ($st->fetchAll() as $route) {
            $did = (string)$route['driver_id'];
            if (isset($active[$did])) continue;
            if (self::routeScheduleActive($route, $now)) $active[$did] = true;
        }
        return $active;
    }

    /**
     * Status de atividade derivado:
     * - Férias/afastamento ou Folga => Ausente (não disponível);
     * - Impedido ou Suspenso => Bloqueado (motivo);
     * - Conta ativa vinculada a rota vigente agora (escolhida ou marcada no calendário,
     *   dentro dos dias/horários marcados) => Ocupado;
     * - Conta ativa em viagem sem rota vigente => Em Atividade;
     * - Caso contrário (inclusive fora dos dias/horários marcados) => Livre.
     *
     * @return array{key: string, label: string}
     */
    public static function activityState(?string $status, bool $hasActiveTrip, bool $hasCurrentRoute = false): array {
        $status = $status ?: 'ATIVO';
        if ($status !== 'ATIVO') {
            if (in_array($status, ['FERIAS_AFASTAMENTO', 'FOLGA'], true)) {
                return ['key' => 'AUSENTE', 'label' => 'Ausente'];
            }
            return ['key' => 'BLOQUEADO', 'label' => 'Bloqueado (' . self::activityLabel($status) . ')'];
        }
        if ($hasCurrentRoute) return ['key' => 'OCUPADO', 'label' => 'Ocupado'];
        if ($hasActiveTrip) return ['key' => 'EM_ATIVIDADE', 'label' => 'Em Atividade'];
        return ['key' => 'LIVRE', 'label' => 'Livre'];
    }

    private static function normalizeDateTime(mixed $value): array {
        if ($value === null || $value === '') return ['ok' => true, 'value' => null];
        if (!is_string($value)) return ['ok' => false, 'value' => null];
        $v = trim($value);
        if ($v === '') return ['ok' => true, 'value' => null];
        if (!preg_match('/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2})?$/', $v, $m)) return ['ok' => false, 'value' => null];
        if (!Validate::dateYmd($m[1]) || !Validate::timeHm($m[2])) return ['ok' => false, 'value' => null];
        return ['ok' => true, 'value' => $m[1] . ' ' . $m[2] . ':00'];
    }

    private static function formatDt(?string $value): ?string {
        if ($value === null || $value === '') return null;
        return substr(str_replace('T', ' ', $value), 0, 16);
    }

    public static function list(): void {
        Auth::requireRole('ADMIN');
        $pdo = Database::pdo();
        $rows = $pdo->query(
            "SELECT u.id, u.name, u.email, u.phone, u.license_number, u.license_expiry, u.status, u.activity_status, u.created_at,
                    u.assigned_vehicle_id, u.assigned_at,
                    u.activity_route_id,
                    DATE_FORMAT(u.activity_departure_at, '%Y-%m-%d %H:%i') AS activity_departure_at,
                    DATE_FORMAT(u.activity_return_at, '%Y-%m-%d %H:%i') AS activity_return_at,
                    ar.title AS activity_route_title,
                    av.plate AS assigned_plate, av.brand AS assigned_brand, av.model AS assigned_model,
                    (SELECT COUNT(*) FROM trips t WHERE t.driver_id = u.id AND t.status = 'ACTIVE') AS has_active_trip,
                    (SELECT COUNT(*) FROM fines f WHERE f.driver_id = u.id AND f.acknowledged_at IS NULL) AS pending_fines,
                    (SELECT h.reason FROM driver_status_history h WHERE h.driver_id = u.id ORDER BY h.created_at DESC, h.id DESC LIMIT 1) AS status_reason,
                    (SELECT DATE_FORMAT(h.start_date, '%Y-%m-%d %H:%i') FROM driver_status_history h WHERE h.driver_id = u.id ORDER BY h.created_at DESC, h.id DESC LIMIT 1) AS status_start_date,
                    (SELECT DATE_FORMAT(h.end_date, '%Y-%m-%d %H:%i') FROM driver_status_history h WHERE h.driver_id = u.id ORDER BY h.created_at DESC, h.id DESC LIMIT 1) AS status_end_date,
                    (SELECT h.created_at FROM driver_status_history h WHERE h.driver_id = u.id ORDER BY h.created_at DESC, h.id DESC LIMIT 1) AS status_updated_at
               FROM users u
               LEFT JOIN vehicles av ON av.id = u.assigned_vehicle_id
               LEFT JOIN routes ar ON ar.id = u.activity_route_id
              WHERE u.role = 'DRIVER'
              ORDER BY FIELD(u.status,'PENDING','ACTIVE','INACTIVE'), u.created_at DESC"
        )->fetchAll();
        $now = self::currentScheduleNow();
        $activeRoutes = self::driversWithActiveRoute($pdo, $now);
        foreach ($rows as &$row) {
            $row['activity_label'] = self::activityLabel($row['activity_status'] ?? 'ATIVO');
            $state = self::activityState(
                $row['activity_status'] ?? 'ATIVO',
                ((int)($row['has_active_trip'] ?? 0)) > 0,
                isset($activeRoutes[(string)$row['id']])
            );
            $row['activity_state_key'] = $state['key'];
            $row['activity_state'] = $state['label'];
        }
        unset($row);
        echo json_encode(['drivers' => $rows]);
    }

    public static function statusHistory(string $id): void {
        Auth::requireRole('ADMIN');
        $pdo = Database::pdo();
        $st = $pdo->prepare(
            "SELECT u.id, u.name, u.email, u.status, u.activity_status,
                    (SELECT COUNT(*) FROM trips t WHERE t.driver_id = u.id AND t.status = 'ACTIVE') AS has_active_trip
               FROM users u WHERE u.id = ? AND u.role = 'DRIVER'"
        );
        $st->execute([$id]);
        $driver = $st->fetch();
        if (!$driver) { http_response_code(404); echo json_encode(['error' => 'Motorista não encontrado']); return; }
        $now = self::currentScheduleNow();
        $activeRoutes = self::driversWithActiveRoute($pdo, $now, $id);
        $driver['activity_label'] = self::activityLabel($driver['activity_status'] ?? 'ATIVO');
        $state = self::activityState(
            $driver['activity_status'] ?? 'ATIVO',
            ((int)($driver['has_active_trip'] ?? 0)) > 0,
            isset($activeRoutes[(string)$driver['id']])
        );
        $driver['activity_state_key'] = $state['key'];
        $driver['activity_state'] = $state['label'];

        $hs = $pdo->prepare(
            "SELECT h.id, h.previous_status, h.new_status, h.reason,
                    DATE_FORMAT(h.start_date, '%Y-%m-%d %H:%i') AS start_date,
                    DATE_FORMAT(h.end_date, '%Y-%m-%d %H:%i') AS end_date,
                    h.notes, h.created_at, u.name AS changed_by_name
               FROM driver_status_history h
               JOIN users u ON u.id = h.changed_by_id
              WHERE h.driver_id = ?
              ORDER BY h.created_at DESC, h.id DESC LIMIT 50"
        );
        $hs->execute([$id]);
        $history = $hs->fetchAll();
        foreach ($history as &$h) {
            $h['new_status_label'] = self::activityLabel($h['new_status']);
            $h['previous_status_label'] = $h['previous_status'] !== null ? self::activityLabel($h['previous_status']) : null;
        }
        unset($h);
        echo json_encode(['driver' => $driver, 'history' => $history]);
    }

    public static function updateStatus(string $id, array $b): void {
        $u = Auth::requireRole('ADMIN');
        $newStatus = strtoupper(trim((string)($b['activity_status'] ?? '')));
        if (!in_array($newStatus, self::ACTIVITY_STATUSES, true)) {
            http_response_code(422); echo json_encode(['error' => 'Status da conta inválido']); return;
        }
        $reason = trim((string)($b['reason'] ?? ''));
        if (!Validate::text($reason, 3, 500)) {
            http_response_code(422); echo json_encode(['error' => 'Informe o motivo/embasamento (3 a 500 caracteres)']); return;
        }
        $start = self::normalizeDateTime($b['start_date'] ?? null);
        if (!$start['ok']) { http_response_code(422); echo json_encode(['error' => 'Data/hora de início inválida']); return; }
        $startDate = $start['value'] ?? (date('Y-m-d H:i') . ':00');
        $end = self::normalizeDateTime($b['end_date'] ?? null);
        if (!$end['ok']) { http_response_code(422); echo json_encode(['error' => 'Data/hora de retorno/término inválida']); return; }
        $endDate = $end['value'];
        if ($endDate !== null && $endDate < $startDate) {
            http_response_code(422); echo json_encode(['error' => 'Retorno / término não pode ser anterior à data/hora de início']); return;
        }
        $notes = isset($b['notes']) && trim((string)$b['notes']) !== '' ? trim((string)$b['notes']) : null;
        if ($notes !== null && !Validate::text($notes, 1, 1000)) {
            http_response_code(422); echo json_encode(['error' => 'Observações muito longas (máximo 1000 caracteres)']); return;
        }

        $pdo = Database::pdo();
        try {
            $pdo->beginTransaction();
            $st = $pdo->prepare("SELECT id, activity_status FROM users WHERE id = ? AND role = 'DRIVER' FOR UPDATE");
            $st->execute([$id]);
            $driver = $st->fetch();
            if (!$driver) { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Motorista não encontrado']); return; }
            $previous = $driver['activity_status'] ?? 'ATIVO';

            $pdo->prepare(
                'INSERT INTO driver_status_history (id, driver_id, previous_status, new_status, reason, start_date, end_date, notes, changed_by_id)
                 VALUES (?,?,?,?,?,?,?,?,?)'
            )->execute([Database::uuid(), $id, $previous, $newStatus, $reason, $startDate, $endDate, $notes, $u['sub']]);
            $pdo->prepare('UPDATE users SET activity_status = ? WHERE id = ?')->execute([$newStatus, $id]);
            $pdo->commit();

            echo json_encode([
                'id' => $id, 'activity_status' => $newStatus, 'activity_label' => self::activityLabel($newStatus),
                'previous_status' => $previous,
                'start_date' => self::formatDt($startDate), 'end_date' => self::formatDt($endDate), 'reason' => $reason,
            ]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            http_response_code(500); echo json_encode(['error' => 'Falha ao atualizar status do motorista']);
        }
    }

    /** Vincula (ou altera/remove) o veículo do motorista sem necessidade de rota. */
    public static function updateVehicle(string $id, array $b): void {
        Auth::requireRole('ADMIN');
        $vehicleId = isset($b['vehicle_id']) && $b['vehicle_id'] !== '' && $b['vehicle_id'] !== null ? trim((string)$b['vehicle_id']) : null;
        $pdo = Database::pdo();
        try {
            $pdo->beginTransaction();
            $st = $pdo->prepare("SELECT id, name, activity_status, assigned_vehicle_id FROM users WHERE id = ? AND role = 'DRIVER' FOR UPDATE");
            $st->execute([$id]);
            $driver = $st->fetch();
            if (!$driver) { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Motorista não encontrado']); return; }

            $active = $pdo->prepare("SELECT 1 FROM trips WHERE driver_id = ? AND status = 'ACTIVE'");
            $active->execute([$id]);
            if ($active->fetch()) {
                $pdo->rollBack(); http_response_code(409);
                echo json_encode(['error' => 'Finalize a viagem ativa antes de alterar o veículo vinculado']); return;
            }

            $plate = null;
            if ($vehicleId !== null) {
                $vst = $pdo->prepare('SELECT id, plate, status FROM vehicles WHERE id = ? FOR UPDATE');
                $vst->execute([$vehicleId]);
                $veh = $vst->fetch();
                if (!$veh) { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Veículo não encontrado']); return; }

                $linked = $pdo->prepare('SELECT name FROM users WHERE assigned_vehicle_id = ? AND id <> ? LIMIT 1');
                $linked->execute([$vehicleId, $id]);
                $other = $linked->fetch();
                if ($other) {
                    $pdo->rollBack(); http_response_code(409);
                    echo json_encode(['error' => 'Veículo já está vinculado ao motorista ' . $other['name']]); return;
                }
                if ($vehicleId !== $driver['assigned_vehicle_id'] && $veh['status'] !== 'AVAILABLE') {
                    $pdo->rollBack(); http_response_code(409);
                    echo json_encode(['error' => 'Somente veículos disponíveis podem ser vinculados']); return;
                }
                $plate = $veh['plate'];
            }

            if ($vehicleId === null) {
                $pdo->prepare('UPDATE users SET assigned_vehicle_id = NULL, assigned_at = NULL WHERE id = ?')->execute([$id]);
            } else {
                $pdo->prepare('UPDATE users SET assigned_vehicle_id = ?, assigned_at = NOW() WHERE id = ?')->execute([$vehicleId, $id]);
            }
            $pdo->commit();
            echo json_encode(['id' => $id, 'assigned_vehicle_id' => $vehicleId, 'plate' => $plate]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            http_response_code(500); echo json_encode(['error' => 'Falha ao atualizar o veículo do motorista']);
        }
    }

    /**
     * Salva a atividade do motorista: veículo vinculado, rota criada (opcional),
     * saída (data/hora) e previsão de retorno (data/hora).
     * Ao escolher uma rota, ela passa a ficar vinculada ao motorista e recebe os horários previstos.
     */
    public static function updateActivity(string $id, array $b): void {
        Auth::requireRole('ADMIN');
        $vehicleId = isset($b['vehicle_id']) && $b['vehicle_id'] !== '' && $b['vehicle_id'] !== null ? trim((string)$b['vehicle_id']) : null;
        $routeId = isset($b['route_id']) && $b['route_id'] !== '' && $b['route_id'] !== null ? trim((string)$b['route_id']) : null;

        $dep = self::normalizeDateTime($b['departure_at'] ?? null);
        if (!$dep['ok']) { http_response_code(422); echo json_encode(['error' => 'Data/hora de saída inválida']); return; }
        $ret = self::normalizeDateTime($b['return_at'] ?? null);
        if (!$ret['ok']) { http_response_code(422); echo json_encode(['error' => 'Data/hora de previsão de retorno inválida']); return; }
        $departureAt = $dep['value'];
        $returnAt = $ret['value'];
        if ($departureAt !== null && $returnAt !== null && $returnAt < $departureAt) {
            http_response_code(422); echo json_encode(['error' => 'Previsão de retorno não pode ser anterior à saída']); return;
        }

        $pdo = Database::pdo();
        try {
            $pdo->beginTransaction();
            $st = $pdo->prepare("SELECT id, name, activity_status, assigned_vehicle_id, assigned_at, activity_route_id FROM users WHERE id = ? AND role = 'DRIVER' FOR UPDATE");
            $st->execute([$id]);
            $driver = $st->fetch();
            if (!$driver) { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Motorista não encontrado']); return; }

            $active = $pdo->prepare("SELECT 1 FROM trips WHERE driver_id = ? AND status = 'ACTIVE'");
            $active->execute([$id]);
            if ($active->fetch()) {
                $pdo->rollBack(); http_response_code(409);
                echo json_encode(['error' => 'Finalize a viagem ativa antes de alterar a atividade do motorista']); return;
            }

            $plate = null;
            if ($vehicleId !== null) {
                $vst = $pdo->prepare('SELECT id, plate, status FROM vehicles WHERE id = ? FOR UPDATE');
                $vst->execute([$vehicleId]);
                $veh = $vst->fetch();
                if (!$veh) { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Veículo não encontrado']); return; }

                $linked = $pdo->prepare('SELECT name FROM users WHERE assigned_vehicle_id = ? AND id <> ? LIMIT 1');
                $linked->execute([$vehicleId, $id]);
                $other = $linked->fetch();
                if ($other) {
                    $pdo->rollBack(); http_response_code(409);
                    echo json_encode(['error' => 'Veículo já está vinculado ao motorista ' . $other['name']]); return;
                }
                if ($vehicleId !== $driver['assigned_vehicle_id'] && $veh['status'] !== 'AVAILABLE') {
                    $pdo->rollBack(); http_response_code(409);
                    echo json_encode(['error' => 'Somente veículos disponíveis podem ser vinculados']); return;
                }
                $plate = $veh['plate'];
            }

            $routeTitle = null;
            $route = null;
            if ($routeId !== null) {
                $rst = $pdo->prepare('SELECT id, title, status, driver_id FROM routes WHERE id = ? FOR UPDATE');
                $rst->execute([$routeId]);
                $route = $rst->fetch();
                if (!$route) { $pdo->rollBack(); http_response_code(404); echo json_encode(['error' => 'Rota não encontrada']); return; }
                $isCurrent = ($driver['activity_route_id'] ?? null) === $routeId;
                if (!$isCurrent && !in_array($route['status'], ['ASSIGNED', 'SUSPENDED'], true)) {
                    $pdo->rollBack(); http_response_code(409);
                    echo json_encode(['error' => 'Somente rotas determinadas ou suspensas podem ser vinculadas na atividade']); return;
                }
                $routeTitle = $route['title'];
            }

            $vehChanged = $vehicleId !== ($driver['assigned_vehicle_id'] ?? null);
            if ($vehicleId === null) {
                $pdo->prepare('UPDATE users SET assigned_vehicle_id = NULL, assigned_at = NULL, activity_route_id = ?, activity_departure_at = ?, activity_return_at = ? WHERE id = ?')
                    ->execute([$routeId, $departureAt, $returnAt, $id]);
            } else {
                $assignedExpr = $vehChanged ? 'NOW()' : 'COALESCE(assigned_at, NOW())';
                $pdo->prepare("UPDATE users SET assigned_vehicle_id = ?, assigned_at = $assignedExpr, activity_route_id = ?, activity_departure_at = ?, activity_return_at = ? WHERE id = ?")
                    ->execute([$vehicleId, $routeId, $departureAt, $returnAt, $id]);
            }

            if ($routeId !== null) {
                $oldDriver = $route['driver_id'] ?? null;
                if ($oldDriver !== null && $oldDriver !== '' && $oldDriver !== $id) {
                    $pdo->prepare('UPDATE users SET activity_route_id = NULL, activity_departure_at = NULL, activity_return_at = NULL WHERE id = ? AND activity_route_id = ?')
                        ->execute([$oldDriver, $routeId]);
                }
                $pdo->prepare('UPDATE routes SET driver_id = ?, planned_departure_at = ?, planned_return_at = ? WHERE id = ?')
                    ->execute([$id, $departureAt, $returnAt, $routeId]);
            }

            $pdo->commit();
            echo json_encode([
                'id' => $id,
                'assigned_vehicle_id' => $vehicleId,
                'plate' => $plate,
                'activity_route_id' => $routeId,
                'route_title' => $routeTitle,
                'activity_departure_at' => $departureAt !== null ? substr($departureAt, 0, 16) : null,
                'activity_return_at' => $returnAt !== null ? substr($returnAt, 0, 16) : null,
            ]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            http_response_code(500); echo json_encode(['error' => 'Falha ao salvar a atividade do motorista']);
        }
    }

    public static function approve(string $id): void {
        $u = Auth::requireRole('ADMIN');
        $pdo = Database::pdo();
        $st = $pdo->prepare("SELECT status FROM users WHERE id = ? AND role = 'DRIVER'");
        $st->execute([$id]);
        $d = $st->fetch();
        if (!$d) { http_response_code(404); echo json_encode(['error' => 'Motorista não encontrado']); return; }
        $pdo->prepare("UPDATE users SET status='ACTIVE', approved_by_id=? WHERE id=?")->execute([$u['sub'], $id]);
        echo json_encode(['id' => $id, 'status' => 'ACTIVE']);
    }

    public static function reject(string $id): void {
        Auth::requireRole('ADMIN');
        $pdo = Database::pdo();
        $st = $pdo->prepare("SELECT 1 FROM users WHERE id = ? AND role = 'DRIVER'");
        $st->execute([$id]);
        if (!$st->fetch()) { http_response_code(404); echo json_encode(['error' => 'Motorista não encontrado']); return; }
        $pdo->prepare("UPDATE users SET status='INACTIVE' WHERE id=?")->execute([$id]);
        echo json_encode(['id' => $id, 'status' => 'INACTIVE']);
    }
}
