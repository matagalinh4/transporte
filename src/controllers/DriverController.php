<?php
class DriverController {
    public const ACTIVITY_STATUSES = ['ATIVO', 'EM_ATIVIDADE', 'FOLGA', 'FERIAS_AFASTAMENTO', 'IMPEDIDO', 'SUSPENSO'];
    public const ALLOWED_TO_DRIVE  = ['ATIVO', 'EM_ATIVIDADE'];
    public const ACTIVITY_LABELS   = [
        'ATIVO'               => 'Ativo',
        'EM_ATIVIDADE'        => 'Em atividade',
        'FOLGA'               => 'Folga',
        'FERIAS_AFASTAMENTO'  => 'Férias / afastamento',
        'IMPEDIDO'            => 'Impedido',
        'SUSPENSO'            => 'Suspenso',
    ];

    public static function activityLabel(?string $status): string {
        $status = $status ?: 'ATIVO';
        return self::ACTIVITY_LABELS[$status] ?? $status;
    }

    public static function canDrive(?string $status): bool {
        return in_array($status ?: 'ATIVO', self::ALLOWED_TO_DRIVE, true);
    }

    public static function list(): void {
        Auth::requireRole('ADMIN');
        $pdo = Database::pdo();
        $rows = $pdo->query(
            "SELECT u.id, u.name, u.email, u.phone, u.license_number, u.license_expiry, u.status, u.activity_status, u.created_at,
                    (SELECT COUNT(*) FROM fines f WHERE f.driver_id = u.id AND f.acknowledged_at IS NULL) AS pending_fines,
                    (SELECT h.reason FROM driver_status_history h WHERE h.driver_id = u.id ORDER BY h.created_at DESC, h.id DESC LIMIT 1) AS status_reason,
                    (SELECT h.start_date FROM driver_status_history h WHERE h.driver_id = u.id ORDER BY h.created_at DESC, h.id DESC LIMIT 1) AS status_start_date,
                    (SELECT h.end_date FROM driver_status_history h WHERE h.driver_id = u.id ORDER BY h.created_at DESC, h.id DESC LIMIT 1) AS status_end_date,
                    (SELECT h.created_at FROM driver_status_history h WHERE h.driver_id = u.id ORDER BY h.created_at DESC, h.id DESC LIMIT 1) AS status_updated_at
               FROM users u
              WHERE u.role = 'DRIVER'
              ORDER BY FIELD(u.status,'PENDING','ACTIVE','INACTIVE'), u.created_at DESC"
        )->fetchAll();
        echo json_encode(['drivers' => $rows]);
    }

    public static function statusHistory(string $id): void {
        Auth::requireRole('ADMIN');
        $pdo = Database::pdo();
        $st = $pdo->prepare("SELECT id, name, email, status, activity_status FROM users WHERE id = ? AND role = 'DRIVER'");
        $st->execute([$id]);
        $driver = $st->fetch();
        if (!$driver) { http_response_code(404); echo json_encode(['error' => 'Motorista não encontrado']); return; }
        $hs = $pdo->prepare(
            "SELECT h.id, h.previous_status, h.new_status, h.reason, h.start_date, h.end_date, h.notes, h.created_at,
                    u.name AS changed_by_name
               FROM driver_status_history h
               JOIN users u ON u.id = h.changed_by_id
              WHERE h.driver_id = ?
              ORDER BY h.created_at DESC, h.id DESC LIMIT 50"
        );
        $hs->execute([$id]);
        $driver['activity_label'] = self::activityLabel($driver['activity_status'] ?? 'ATIVO');
        echo json_encode(['driver' => $driver, 'history' => $hs->fetchAll()]);
    }

    public static function updateStatus(string $id, array $b): void {
        $u = Auth::requireRole('ADMIN');
        $newStatus = strtoupper(trim((string)($b['activity_status'] ?? '')));
        if (!in_array($newStatus, self::ACTIVITY_STATUSES, true)) {
            http_response_code(422); echo json_encode(['error' => 'Status de atividade inválido']); return;
        }
        $reason = trim((string)($b['reason'] ?? ''));
        if (!Validate::text($reason, 3, 500)) {
            http_response_code(422); echo json_encode(['error' => 'Informe o motivo/embasamento (3 a 500 caracteres)']); return;
        }
        $startDate = isset($b['start_date']) && $b['start_date'] !== '' && $b['start_date'] !== null ? (string)$b['start_date'] : date('Y-m-d');
        if (!Validate::dateYmd($startDate)) {
            http_response_code(422); echo json_encode(['error' => 'Data de início inválida']); return;
        }
        $endDate = isset($b['end_date']) && $b['end_date'] !== '' && $b['end_date'] !== null ? (string)$b['end_date'] : null;
        if ($endDate !== null) {
            if (!Validate::dateYmd($endDate)) { http_response_code(422); echo json_encode(['error' => 'Data de término inválida']); return; }
            if ($endDate < $startDate) { http_response_code(422); echo json_encode(['error' => 'A data de término não pode ser anterior à data de início']); return; }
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
                'previous_status' => $previous, 'start_date' => $startDate, 'end_date' => $endDate, 'reason' => $reason,
            ]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            http_response_code(500); echo json_encode(['error' => 'Falha ao atualizar status do motorista']);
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
