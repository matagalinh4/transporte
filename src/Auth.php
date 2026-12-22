<?php
class Auth {
    /** Retorna o usuário autenticado (payload do JWT + dados atuais do banco) ou nega a requisição. */
    public static function user(): array {
        $u = self::optionalUser();
        if ($u === null) self::deny(401, 'Token inválido ou expirado');
        return $u;
    }

    /** Igual a user(), porém retorna null quando não há sessão válida. */
    public static function optionalUser(): ?array {
        $hdr = $_SERVER['HTTP_AUTHORIZATION'] ?? ($_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '');
        if (!str_starts_with($hdr, 'Bearer ')) return null;
        $payload = Jwt::decode(substr($hdr, 7), (string)Config::get('jwt_secret'));
        if (!$payload) return null;

        $st = Database::pdo()->prepare('SELECT role, status, name, email FROM users WHERE id = ?');
        $st->execute([$payload['sub']]);
        $user = $st->fetch();
        if (!$user || $user['status'] !== 'ACTIVE') return null;

        $payload['role']  = $user['role'];
        $payload['name']  = $user['name'];
        $payload['email'] = $user['email'];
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
