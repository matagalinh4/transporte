<?php
class Auth {
    public static function user(): array {
        $hdr = $_SERVER['HTTP_AUTHORIZATION'] ?? ($_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '');
        if (!str_starts_with($hdr, 'Bearer ')) self::deny(401, 'Token ausente');
        $c = require __DIR__ . '/../config/config.php';
        $payload = Jwt::decode(substr($hdr, 7), $c['jwt_secret']);
        if (!$payload) self::deny(401, 'Token inválido ou expirado');
        $st = Database::pdo()->prepare('SELECT role, status FROM users WHERE id = ?');
        $st->execute([$payload['sub']]);
        $user = $st->fetch();
        if (!$user || $user['status'] !== 'ACTIVE') self::deny(401, 'Conta inativa ou inexistente');
        $payload['role'] = $user['role'];
        return $payload;
    }

    public static function requireRole(string ...$roles): array {
        $u = self::user();
        if (!in_array($u['role'], $roles, true)) self::deny(403, 'Acesso negado para este papel');
        return $u;
    }

    private static function deny(int $code, string $msg): never {
        http_response_code($code);
        echo json_encode(['error' => $msg]);
        exit;
    }
}
