<?php
/**
 * Validações e normalizações compartilhadas pelos controllers.
 */
class Validate {
    private static function len(string $value): int {
        return function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : strlen($value);
    }

    public static function email(mixed $value): bool {
        if (!is_string($value)) return false;
        $value = trim($value);
        return $value !== '' && strlen($value) <= 160 && filter_var($value, FILTER_VALIDATE_EMAIL) !== false;
    }

    public static function normalizeEmail(string $value): string {
        return strtolower(trim($value));
    }

    public static function normalizePlate(string $value): string {
        $clean = preg_replace('/[^A-Za-z0-9]/', '', $value);
        return strtoupper($clean ?? '');
    }

    /** Aceita placas no padrão antigo (ABC1234) e Mercosul (ABC1D23). */
    public static function plate(mixed $value): bool {
        return is_string($value) && (bool)preg_match('/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/', self::normalizePlate($value));
    }

    public static function toInt(mixed $value): ?int {
        if (is_int($value)) return $value;
        if (is_float($value) && floor($value) === $value && abs($value) <= PHP_INT_MAX) return (int)$value;
        if (is_string($value) && preg_match('/^-?\d{1,10}$/', trim($value))) return (int)trim($value);
        return null;
    }

    public static function text(mixed $value, int $min, int $max): bool {
        if (!is_string($value)) return false;
        $len = self::len(trim($value));
        return $len >= $min && $len <= $max;
    }

    public static function optionalText(mixed $value, int $max): bool {
        if ($value === null || $value === '') return true;
        return is_string($value) && self::len(trim($value)) <= $max;
    }

    public static function password(mixed $value): bool {
        return is_string($value) && strlen($value) >= 6 && strlen($value) <= 72;
    }

    /** Data no formato YYYY-MM-DD que exista no calendário. */
    public static function dateYmd(mixed $value): bool {
        if (!is_string($value) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $value, $m)) return false;
        return checkdate((int)$m[2], (int)$m[3], (int)$m[1]) && (int)$m[1] >= 1900 && (int)$m[1] <= 2100;
    }

    /** Hora no formato HH:MM (24h). */
    public static function timeHm(mixed $value): bool {
        return is_string($value) && (bool)preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $value);
    }
}
