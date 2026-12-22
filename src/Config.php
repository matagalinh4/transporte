<?php
/**
 * Carrega config/config.php uma única vez e fornece valores padrão.
 */
class Config {
    private static ?array $data = null;

    public static function all(): array {
        if (self::$data === null) {
            $file = __DIR__ . '/../config/config.php';
            if (!is_file($file)) {
                throw new RuntimeException('Arquivo config/config.php não encontrado. Copie config/config.example.php e preencha os dados.');
            }
            $c = require $file;
            if (!is_array($c)) {
                throw new RuntimeException('config/config.php inválido: esperado um array de configuração.');
            }
            self::$data = $c;
        }
        return self::$data;
    }

    public static function get(string $key, mixed $default = null): mixed {
        $all = self::all();
        return array_key_exists($key, $all) ? $all[$key] : $default;
    }

    /** Tempo de vida do token JWT em segundos (mínimo 5 minutos). */
    public static function jwtTtl(): int {
        $ttl = (int)self::get('jwt_ttl', 3600);
        return $ttl >= 300 ? $ttl : 3600;
    }
}
