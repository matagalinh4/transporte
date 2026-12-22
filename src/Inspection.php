<?php
class Inspection {
    public const ITEMS = [
        'Freios', 'Pneus e estepe', 'Cintos de segurança', 'Suspensão e direção',
        'Faróis (alto e baixo)', 'Lanternas e setas', 'Buzina',
        'Motor / parte mecânica', 'Parte elétrica', 'Níveis (óleo, água, fluidos)', 'Vazamentos',
        'Para-brisa e vidros', 'Retrovisores', 'Limpadores / palhetas',
        'Extintor (validade)', 'Kit de emergência (triângulo, macaco, chave)',
        'Documentação (CRLV / licenciamento)',
    ];

    public static function validItems(mixed $items): bool {
        if (!is_array($items) || count($items) !== count(self::ITEMS)) return false;
        foreach (self::ITEMS as $label) {
            if (!in_array($items[$label] ?? null, ['OK', 'NOK', 'NA'], true)) return false;
        }
        return true;
    }
}
