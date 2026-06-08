<?php
class UserController {
    public static function listByRole(string $role): void {
        Auth::requireRole('ADMIN');
        $role = strtoupper($role);
        if (!in_array($role, ['DRIVER', 'REVIEWER'], true)) {
            http_response_code(422); echo json_encode(['error' => 'role inválido']); return;
        }
        $pdo = Database::pdo();
        $st = $pdo->prepare("SELECT id, name, email, phone, license_number, status FROM users WHERE role = ? ORDER BY name");
        $st->execute([$role]);
        echo json_encode(['users' => $st->fetchAll()]);
    }

    public static function create(array $b): void {
        Auth::requireRole('ADMIN');
        foreach (['name', 'email', 'password', 'role'] as $f) {
            if (empty($b[$f])) { http_response_code(422); echo json_encode(['error' => "Campo obrigatório: $f"]); return; }
        }
        $role = strtoupper((string)$b['role']);
        if (!in_array($role, ['DRIVER', 'REVIEWER'], true)) {
            http_response_code(422); echo json_encode(['error' => 'role deve ser DRIVER ou REVIEWER']); return;
        }
        if (strlen((string)$b['password']) < 6) {
            http_response_code(422); echo json_encode(['error' => 'A senha deve ter ao menos 6 caracteres']); return;
        }
        $pdo = Database::pdo();
        $ex = $pdo->prepare('SELECT 1 FROM users WHERE email = ?');
        $ex->execute([$b['email']]);
        if ($ex->fetch()) { http_response_code(409); echo json_encode(['error' => 'E-mail já cadastrado']); return; }

        $id = Database::uuid();
        $pdo->prepare(
            'INSERT INTO users (id,name,email,password_hash,phone,license_number,role,status)
             VALUES (?,?,?,?,?,?,?,?)'
        )->execute([
            $id, $b['name'], $b['email'],
            password_hash($b['password'], PASSWORD_BCRYPT, ['cost' => 12]),
            $b['phone'] ?? null,
            $role === 'DRIVER' ? ($b['license_number'] ?? null) : null,
            $role, 'ACTIVE',
        ]);
        http_response_code(201);
        echo json_encode(['id' => $id, 'role' => $role, 'status' => 'ACTIVE']);
    }

    public static function update(string $id, array $b): void {
        Auth::requireRole('ADMIN');
        $pdo = Database::pdo();
        $st = $pdo->prepare('SELECT id FROM users WHERE id = ?');
        $st->execute([$id]);
        if (!$st->fetch()) { http_response_code(404); echo json_encode(['error' => 'Usuário não encontrado']); return; }

        $set = []; $vals = [];
        if (isset($b['name']) && trim((string)$b['name']) !== '') { $set[] = 'name = ?'; $vals[] = $b['name']; }
        if (array_key_exists('phone', $b))          { $set[] = 'phone = ?';          $vals[] = $b['phone'] ?: null; }
        if (array_key_exists('license_number', $b)) { $set[] = 'license_number = ?'; $vals[] = $b['license_number'] ?: null; }
        if (!empty($b['password'])) {
            if (strlen((string)$b['password']) < 6) { http_response_code(422); echo json_encode(['error' => 'A senha deve ter ao menos 6 caracteres']); return; }
            $set[] = 'password_hash = ?'; $vals[] = password_hash($b['password'], PASSWORD_BCRYPT, ['cost' => 12]);
        }
        if (!$set) { http_response_code(422); echo json_encode(['error' => 'Nada para atualizar']); return; }
        $vals[] = $id;
        $pdo->prepare('UPDATE users SET ' . implode(', ', $set) . ' WHERE id = ?')->execute($vals);
        echo json_encode(['id' => $id, 'updated' => true]);
    }
}
