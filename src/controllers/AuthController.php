<?php
class AuthController {
    private const MAX_ATTEMPTS   = 5;
    private const WINDOW_SECONDS = 600;

    /* ---------- sessão ---------- */

    /** Dados públicos do usuário (nunca inclui hash de senha). */
    private static function publicUser(array $u): array {
        return [
            'id'             => $u['id'],
            'name'           => $u['name'],
            'email'          => $u['email'],
            'role'           => $u['role'],
            'phone'          => $u['phone'] ?? null,
            'license_number' => $u['license_number'] ?? null,
            'license_expiry' => $u['license_expiry'] ?? null,
            'activity_status' => $u['activity_status'] ?? 'ATIVO',
            'avatar_path'   => $u['avatar_path'] ?? null,
        ];
    }

    private static function session(array $user): array {
        $ttl = Config::jwtTtl();
        $token = Jwt::encode(['sub' => $user['id'], 'role' => $user['role']], (string)Config::get('jwt_secret'), $ttl);
        return [
            'accessToken' => $token,
            'tokenType'   => 'Bearer',
            'expiresIn'   => $ttl,
            'role'        => $user['role'],
            'user'        => self::publicUser($user),
        ];
    }

    public static function me(): void {
        $u = Auth::user();
        echo json_encode(['user' => self::publicUser([
            'id' => $u['sub'], 'name' => $u['name'], 'email' => $u['email'], 'role' => $u['role'],
            'phone' => $u['phone'] ?? null, 'license_number' => $u['license_number'] ?? null,
            'license_expiry' => $u['license_expiry'] ?? null,
            'activity_status' => $u['activity_status'] ?? 'ATIVO',
            'avatar_path'   => $u['avatar_path'] ?? null,
        ])]);
    }

    /** Renova o token de um usuário ainda ativo (renovação deslizante). */
    public static function refresh(): void {
        $u = Auth::user();
        echo json_encode(self::session([
            'id' => $u['sub'], 'name' => $u['name'], 'email' => $u['email'], 'role' => $u['role'],
            'phone' => $u['phone'] ?? null, 'license_number' => $u['license_number'] ?? null,
            'license_expiry' => $u['license_expiry'] ?? null,
            'activity_status' => $u['activity_status'] ?? 'ATIVO',
            'avatar_path'   => $u['avatar_path'] ?? null,
        ]));
    }

    /* ---------- cadastro ---------- */

    public static function register(array $b): void {
        $name = trim((string)($b['name'] ?? ''));
        $email = Validate::normalizeEmail((string)($b['email'] ?? ''));
        $password = (string)($b['password'] ?? '');
        $phone = isset($b['phone']) ? trim((string)$b['phone']) : null;
        $license = isset($b['license_number']) ? trim((string)$b['license_number']) : null;
        $licenseExpiry = isset($b['license_expiry']) && $b['license_expiry'] !== '' ? (string)$b['license_expiry'] : null;

        if (!Validate::text($name, 2, 120)) {
            http_response_code(422); echo json_encode(['error' => 'Informe um nome com 2 a 120 caracteres']); return;
        }
        if (!Validate::email($email)) {
            http_response_code(422); echo json_encode(['error' => 'E-mail inválido']); return;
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
        $exists = $pdo->prepare('SELECT 1 FROM users WHERE email = ?');
        $exists->execute([$email]);
        if ($exists->fetch()) { http_response_code(409); echo json_encode(['error' => 'E-mail já cadastrado']); return; }

        $id = Database::uuid();
        $pdo->prepare(
            'INSERT INTO users (id,name,email,password_hash,phone,license_number,license_expiry,role,status)
             VALUES (?,?,?,?,?,?,?,?,?)'
        )->execute([
            $id, $name, $email,
            password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]),
            $phone !== '' ? $phone : null,
            $license !== '' ? $license : null,
            $licenseExpiry,
            'DRIVER', 'PENDING',
        ]);
        http_response_code(201);
        echo json_encode(['id' => $id, 'message' => 'Cadastro recebido. Aguardando aprovação do administrador.']);
    }

    /* ---------- login ---------- */

    public static function login(array $b): void {
        $email = Validate::normalizeEmail((string)($b['email'] ?? ''));
        $password = (string)($b['password'] ?? '');

        $key = self::throttleKey($email);
        $wait = self::retryAfter($key);
        if ($wait > 0) {
            http_response_code(429);
            header('Retry-After: ' . $wait);
            echo json_encode(['error' => 'Muitas tentativas de login. Tente novamente em ' . ceil($wait / 60) . ' minuto(s).']);
            return;
        }

        $pdo = Database::pdo();
        $st  = $pdo->prepare('SELECT id, name, email, phone, license_number, license_expiry, activity_status, avatar_path, password_hash, role, status FROM users WHERE email = ?');
        $st->execute([$email]);
        $u = $st->fetch();

        if (!$u || !password_verify($password, $u['password_hash'])) {
            self::recordFailure($key);
            http_response_code(401); echo json_encode(['error' => 'Credenciais inválidas']); return;
        }
        if ($u['status'] !== 'ACTIVE') {
            http_response_code(403); echo json_encode(['error' => 'Conta pendente ou inativa']); return;
        }
        self::clearAttempts($key);

        // Atualiza o hash caso o custo padrão do PHP tenha mudado.
        if (password_needs_rehash($u['password_hash'], PASSWORD_BCRYPT, ['cost' => 12])) {
            $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?')
                ->execute([password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]), $u['id']]);
        }

        echo json_encode(self::session($u));
    }

    /* ---------- limitação de tentativas (arquivo temporário por IP + e-mail) ---------- */

    private static function throttleKey(string $email): string {
        $ip = $_SERVER['REMOTE_ADDR'] ?? 'cli';
        $hash = hash('sha256', $ip . '|' . $email);
        return rtrim(sys_get_temp_dir(), '/\\') . DIRECTORY_SEPARATOR . 'fleet_login_' . substr($hash, 0, 24) . '.json';
    }

    /** @return int segundos restantes de bloqueio (0 = liberado) */
    private static function retryAfter(string $file): int {
        try {
            if (!is_file($file)) return 0;
            $times = json_decode((string)@file_get_contents($file), true);
            if (!is_array($times)) return 0;
            $cutoff = time() - self::WINDOW_SECONDS;
            $times = array_values(array_filter($times, fn($t) => is_int($t) && $t > $cutoff));
            if (count($times) < self::MAX_ATTEMPTS) return 0;
            return max(1, min($times) + self::WINDOW_SECONDS - time());
        } catch (Throwable $e) {
            return 0;
        }
    }

    private static function recordFailure(string $file): void {
        try {
            $times = [];
            if (is_file($file)) {
                $decoded = json_decode((string)@file_get_contents($file), true);
                if (is_array($decoded)) $times = $decoded;
            }
            $cutoff = time() - self::WINDOW_SECONDS;
            $times = array_values(array_filter($times, fn($t) => is_int($t) && $t > $cutoff));
            $times[] = time();
            @file_put_contents($file, json_encode($times), LOCK_EX);
        } catch (Throwable $e) {
            // Limitação é defesa adicional; não impede o login em caso de falha de disco.
        }
    }

    private static function clearAttempts(string $file): void {
        try { if (is_file($file)) @unlink($file); } catch (Throwable $e) {}
    }
}
