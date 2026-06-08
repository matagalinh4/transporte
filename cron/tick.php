<?php
// Executado a cada minuto pelo cron. Faz o papel da "fila" no LAMP.
require __DIR__ . '/../src/Database.php';

$pdo = Database::pdo();

// 1) Bloqueia automaticamente veiculos que atingiram o limite de revisao
$pdo->exec(
    "UPDATE vehicles
        SET status = 'AWAITING_REVISION'
      WHERE status IN ('AVAILABLE','IN_ROUTE')
        AND current_odometer >= last_revision_odometer + revision_threshold_km"
);

// 2) (proximos passos) mover posicoes simuladas / disparar notificacoes pendentes
// 3) (proximos passos) reenviar alertas de emergencia ainda OPEN

echo "[" . date('c') . "] tick concluido\n";
