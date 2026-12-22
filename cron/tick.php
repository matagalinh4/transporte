<?php
// Executado a cada minuto pelo cron. Faz o papel da "fila" no LAMP.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit("Apenas linha de comando.\n"); }
require __DIR__ . '/../src/Config.php';
require __DIR__ . '/../src/Database.php';

$pdo = Database::pdo();

// 1) Bloqueia automaticamente veículos parados que atingiram o limite de revisão.
$pdo->exec(
    "UPDATE vehicles
        SET status = 'AWAITING_REVISION'
      WHERE status = 'AVAILABLE'
        AND current_odometer >= last_revision_odometer + revision_threshold_km"
);

// 2) (próximos passos) mover posições simuladas / disparar notificações pendentes
// 3) (próximos passos) reenviar alertas de emergência ainda OPEN

echo "[" . date('c') . "] tick concluído\n";
