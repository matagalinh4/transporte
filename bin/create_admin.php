<?php
// Cria o primeiro administrador (ACTIVE) sem precisar editar o banco na mao.
// Uso: sudo php bin/create_admin.php
require __DIR__ . '/../src/Database.php';

fwrite(STDOUT, "Nome:   "); $name  = trim(fgets(STDIN));
fwrite(STDOUT, "E-mail: "); $email = trim(fgets(STDIN));
fwrite(STDOUT, "Senha:  "); $pass  = trim(fgets(STDIN));

if ($name === '' || $email === '' || $pass === '') {
    fwrite(STDERR, "Todos os campos sao obrigatorios.\n"); exit(1);
}

$pdo = Database::pdo();
$id  = Database::uuid();
$pdo->prepare('INSERT INTO users (id,name,email,password_hash,role,status) VALUES (?,?,?,?,?,?)')
    ->execute([$id, $name, $email, password_hash($pass, PASSWORD_BCRYPT, ['cost' => 12]), 'ADMIN', 'ACTIVE']);

echo "Admin criado com sucesso: {$email}\n";
