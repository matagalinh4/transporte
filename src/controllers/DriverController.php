<?php
class DriverController {
    public static function list(): void {
        Auth::requireRole('ADMIN');
        $pdo = Database::pdo();
        $rows = $pdo->query(
            "SELECT u.id, u.name, u.email, u.phone, u.license_number, u.license_expiry, u.status, u.created_at,
                    (SELECT COUNT(*) FROM fines f WHERE f.driver_id = u.id AND f.acknowledged_at IS NULL) AS pending_fines
               FROM users u
              WHERE u.role = 'DRIVER'
              ORDER BY FIELD(u.status,'PENDING','ACTIVE','INACTIVE'), u.created_at DESC"
        )->fetchAll();
        echo json_encode(['drivers' => $rows]);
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
