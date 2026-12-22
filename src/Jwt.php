<?php
class Jwt {
    public static function encode(array $payload, string $secret, int $ttl): string {
        $h = self::b64(json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
        $now = time();
        $payload['iat'] = $now;
        $payload['exp'] = $now + $ttl;
        $p = self::b64(json_encode($payload));
        $s = self::b64(hash_hmac('sha256', "$h.$p", $secret, true));
        return "$h.$p.$s";
    }

    public static function decode(string $token, string $secret): ?array {
        $parts = explode('.', $token);
        if (count($parts) !== 3) return null;
        [$h, $p, $s] = $parts;
        $header = json_decode(self::b64d($h) ?: '', true);
        if (!is_array($header) || ($header['alg'] ?? null) !== 'HS256') return null;
        $expected = self::b64(hash_hmac('sha256', "$h.$p", $secret, true));
        if (!hash_equals($expected, $s)) return null;
        $payload = json_decode(self::b64d($p) ?: '', true);
        if (!is_array($payload) || !is_int($payload['exp'] ?? null) || $payload['exp'] <= time()) return null;
        if (!is_string($payload['sub'] ?? null) || $payload['sub'] === '') return null;
        if (!in_array($payload['role'] ?? null, ['ADMIN', 'DRIVER', 'REVIEWER'], true)) return null;
        return $payload;
    }

    private static function b64($d)  { return rtrim(strtr(base64_encode($d), '+/', '-_'), '='); }
    private static function b64d($d) { return base64_decode(strtr($d, '-_', '+/'), true); }
}
