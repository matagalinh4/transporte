<?php
class UserController {
    public static function listByRole(string $role): void {
        Auth::requireRole('ADMIN');
        $role = strtoupper($role);
        if (!in_array($role, ['DRIVER', 'REVIEWER'], true)) {
            http_response_code(422); echo json_encode(['error' => 'role inválido']); return;
        }
        $pdo = Database::pdo();
        $st = $pdo->prepare("SELECT id, name, email, phone, license_number, license_expiry, status, activity_status FROM users WHERE role = ? ORDER BY name");
        $st->execute([$role]);
        echo json_encode(['users' => $st->fetchAll()]);
    }

    public static function create(array $b): void {
        Auth::requireRole('ADMIN');
        $name = trim((string)($b['name'] ?? ''));
        $email = Validate::normalizeEmail((string)($b['email'] ?? ''));
        $password = (string)($b['password'] ?? '');
        $role = strtoupper(trim((string)($b['role'] ?? '')));
        $phone = isset($b['phone']) ? trim((string)$b['phone']) : null;
        $license = isset($b['license_number']) ? trim((string)$b['license_number']) : null;
        $licenseExpiry = isset($b['license_expiry']) && $b['license_expiry'] !== '' ? (string)$b['license_expiry'] : null;

        if (!Validate::text($name, 2, 120)) {
            http_response_code(422); echo json_encode(['error' => 'Informe um nome com 2 a 120 caracteres']); return;
        }
        if (!Validate::email($email)) {
            http_response_code(422); echo json_encode(['error' => 'E-mail inválido']); return;
        }
        if (!in_array($role, ['DRIVER', 'REVIEWER'], true)) {
            http_response_code(422); echo json_encode(['error' => 'role deve ser DRIVER ou REVIEWER']); return;
        }
        if (!Validate::password($password)) {
            http_response_code(422); echo json_encode(['error' => 'A senha deve ter entre 6 e 72 caracteres']); return;
        }
        if (!Validate::optionalText($phone, 20) || !Validate::optionalText($license, 30)) {
            http_response_code(422); echo json_encode(['error' => 'Telefone ou CNH com tamanho inválido']); return;
        }
        if ($licenseExpiry !== null && !Validate::dateYmd($licenseExpiry)) {
            http_response_code(422); echo json_encode(['error' => 'Validade da CNH inválida (use AAAA-MM-DD)']); return;
        }

        $pdo = Database::pdo();
        $ex = $pdo->prepare('SELECT 1 FROM users WHERE email = ?');
        $ex->execute([$email]);
        if ($ex->fetch()) { http_response_code(409); echo json_encode(['error' => 'E-mail já cadastrado']); return; }

        $id = Database::uuid();
        $pdo->prepare(
            'INSERT INTO users (id,name,email,password_hash,phone,license_number,license_expiry,role,status)
             VALUES (?,?,?,?,?,?,?,?,?)'
        )->execute([
            $id, $name, $email,
            password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]),
            $phone !== null && $phone !== '' ? $phone : null,
            $role === 'DRIVER' && $license !== null && $license !== '' ? $license : null,
            $role === 'DRIVER' ? $licenseExpiry : null,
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
        if (array_key_exists('name', $b)) {
            $name = is_string($b['name']) ? trim($b['name']) : '';
            if (!Validate::text($name, 2, 120)) { http_response_code(422); echo json_encode(['error' => 'Informe um nome com 2 a 120 caracteres']); return; }
            $set[] = 'name = ?'; $vals[] = $name;
        }
        if (array_key_exists('phone', $b)) {
            $phone = $b['phone'] === null ? null : trim((string)$b['phone']);
            if (!Validate::optionalText($phone, 20)) { http_response_code(422); echo json_encode(['error' => 'Telefone inválido']); return; }
            $set[] = 'phone = ?'; $vals[] = $phone === '' ? null : $phone;
        }
        if (array_key_exists('license_number', $b)) {
            $license = $b['license_number'] === null ? null : trim((string)$b['license_number']);
            if (!Validate::optionalText($license, 30)) { http_response_code(422); echo json_encode(['error' => 'CNH inválida']); return; }
            $set[] = 'license_number = ?'; $vals[] = $license === '' ? null : $license;
        }
        if (array_key_exists('license_expiry', $b)) {
            $expiry = $b['license_expiry'] === null || $b['license_expiry'] === '' ? null : $b['license_expiry'];
            if ($expiry !== null && !Validate::dateYmd($expiry)) { http_response_code(422); echo json_encode(['error' => 'Validade da CNH inválida (use AAAA-MM-DD)']); return; }
            $set[] = 'license_expiry = ?'; $vals[] = $expiry;
        }
        if (isset($b['password']) && $b['password'] !== '') {
            if (!Validate::password($b['password'])) { http_response_code(422); echo json_encode(['error' => 'A senha deve ter entre 6 e 72 caracteres']); return; }
            $set[] = 'password_hash = ?'; $vals[] = password_hash((string)$b['password'], PASSWORD_BCRYPT, ['cost' => 12]);
        }
        if (!$set) { http_response_code(422); echo json_encode(['error' => 'Nada para atualizar']); return; }
        $vals[] = $id;
        $pdo->prepare('UPDATE users SET ' . implode(', ', $set) . ' WHERE id = ?')->execute($vals);
        echo json_encode(['id' => $id, 'updated' => true]);
    }
}
