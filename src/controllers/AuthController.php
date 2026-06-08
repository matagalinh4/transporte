<?php
class AuthController {
    public static function register(array $b): void {
        foreach (['name', 'email', 'password'] as $f) {
            if (empty($b[$f])) { http_response_code(422); echo json_encode(['error' => "Campo obrigatório: $f"]); return; }
        }
        $pdo = Database::pdo();
        $exists = $pdo->prepare('SELECT 1 FROM users WHERE email = ?');
        $exists->execute([$b['email']]);
        if ($exists->fetch()) { http_response_code(409); echo json_encode(['error' => 'E-mail já cadastrado']); return; }

        $id = Database::uuid();
        $pdo->prepare(
            'INSERT INTO users (id,name,email,password_hash,phone,license_number,role,status)
             VALUES (?,?,?,?,?,?,?,?)'
        )->execute([
            $id, $b['name'], $b['email'],
            password_hash($b['password'], PASSWORD_BCRYPT, ['cost' => 12]),
            $b['phone'] ?? null, $b['license_number'] ?? null,
            'DRIVER', 'PENDING',
        ]);
        http_response_code(201);
        echo json_encode(['id' => $id, 'message' => 'Cadastro recebido. Aguardando aprovação do administrador.']);
    }

    public static function login(array $b): void {
        $c   = require __DIR__ . '/../../config/config.php';
        $pdo = Database::pdo();
        $st  = $pdo->prepare('SELECT id, password_hash, role, status FROM users WHERE email = ?');
        $st->execute([$b['email'] ?? '']);
        $u = $st->fetch();

        if (!$u || !password_verify($b['password'] ?? '', $u['password_hash'])) {
            http_response_code(401); echo json_encode(['error' => 'Credenciais inválidas']); return;
        }
        if ($u['status'] !== 'ACTIVE') {
            http_response_code(403); echo json_encode(['error' => 'Conta pendente ou inativa']); return;
        }
        echo json_encode([
            'accessToken' => Jwt::encode(['sub' => $u['id'], 'role' => $u['role']], $c['jwt_secret'], 900),
            'role'        => $u['role'],
        ]);
    }
}
