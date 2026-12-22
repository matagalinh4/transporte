<?php
// Executado apenas por integration.mjs em uma cópia temporária e banco fleet_test_*.
$c = json_decode(stream_get_contents(STDIN), true, 512, JSON_THROW_ON_ERROR);
if (!preg_match('/^fleet_test_[a-f0-9]+$/D', $c['db_name'])) throw new RuntimeException('Banco de teste inválido');
$pdo = new PDO("mysql:host={$c['db_host']};port={$c['db_port']};charset=utf8mb4", $c['db_user'], $c['db_pass'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$db = $c['db_name'];
if ($c['action'] === 'drop') { $pdo->exec("DROP DATABASE IF EXISTS `$db`"); exit; }
if ($c['action'] === 'setup') {
    $schema = file_get_contents(__DIR__ . '/../schema.sql');
    $schema = str_replace(['CREATE DATABASE IF NOT EXISTS fleet ', 'USE fleet;'], ["CREATE DATABASE `$db` ", "USE `$db`;"], $schema);
    $pdo->exec($schema);
    // A migração precisa poder rodar novamente sem perder registros.
    $pdo->exec(file_get_contents(__DIR__ . '/../migrations/001_create_inspections.sql'));
    $insert = $pdo->prepare('INSERT INTO users (id,name,email,password_hash,role,status) VALUES (?,?,?,?,?,?)');
    foreach (['admin' => 'ADMIN', 'driver' => 'DRIVER', 'other' => 'DRIVER', 'reviewer' => 'REVIEWER'] as $id => $role) {
        $insert->execute([$id, $id, "$id@example.test", password_hash('test-password', PASSWORD_BCRYPT), $role, 'ACTIVE']);
    }
    $pdo->exec("INSERT INTO vehicles (id,plate,brand,model,year,current_odometer) VALUES ('v1','AAA1A11','Fiat','Teste',2022,100),('v2','BBB2B22','Fiat','Teste',2022,100)");
    exit;
}
$pdo->exec("USE `$db`");
if ($c['action'] === 'sql') {
    $st = $pdo->prepare($c['sql']); $st->execute($c['params'] ?? []);
    echo json_encode($st->columnCount() ? $st->fetchAll(PDO::FETCH_ASSOC) : []);
}
