<?php
class DriverController {
    public static function list(): void {
        Auth::requireRole('ADMIN');
        $pdo = Database::pdo();
        $rows = $pdo->query(
            "SELECT id, name, email, phone, license_number, status, created_at
               FROM users
              WHERE role = 'DRIVER'
              ORDER BY FIELD(status,'PENDING','ACTIVE','INACTIVE'), created_at DESC"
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
