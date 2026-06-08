<?php
require __DIR__ . '/../src/Database.php';
$pdo = Database::pdo();
$pw  = fn($p) => password_hash($p, PASSWORD_BCRYPT, ['cost' => 12]);
$driver = Database::uuid();
$v1 = Database::uuid();
$pdo->prepare('INSERT INTO users (id,name,email,password_hash,phone,license_number,role,status) VALUES (?,?,?,?,?,?,?,?)')
    ->execute([$driver,'Motorista Teste','motorista@teste.com',$pw('senha123'),'5575999999999','CNH123','DRIVER','ACTIVE']);
$pdo->prepare('INSERT INTO vehicles (id,plate,brand,model,year,status,current_odometer,last_revision_odometer,revision_threshold_km) VALUES (?,?,?,?,?,?,?,?,?)')
    ->execute([$v1,'ABC1D23','Fiat','Strada',2022,'AVAILABLE',9500,0,10000]);
echo "Motorista: motorista@teste.com / senha123\n";
echo "vehicleId p/ check-in: {$v1}\n";
