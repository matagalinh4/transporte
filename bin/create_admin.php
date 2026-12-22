<?php
// Cria o primeiro administrador (ACTIVE) sem precisar editar o banco na mão.
// Uso: php bin/create_admin.php
if (PHP_SAPI !== 'cli') { http_response_code(403); exit("Apenas linha de comando.\n"); }
require __DIR__ . '/../src/Config.php';
require __DIR__ . '/../src/Validate.php';
require __DIR__ . '/../src/Database.php';

$hidden = false;
fwrite(STDOUT, "Nome:   "); $name  = trim((string)fgets(STDIN));
fwrite(STDOUT, "E-mail: "); $email = Validate::normalizeEmail((string)fgets(STDIN));
if (DIRECTORY_SEPARATOR === '/' && function_exists('shell_exec')) {
    $stty = trim((string)shell_exec('stty -g 2>/dev/null'));
    if ($stty !== '') {
        system('stty -echo');
        $hidden = true;
        fwrite(STDOUT, "Senha:  ");
        $pass = trim((string)fgets(STDIN));
        system('stty ' . escapeshellarg($stty));
        fwrite(STDOUT, "\n");
    }
}
if (!isset($pass)) {
    fwrite(STDOUT, "Senha:  "); $pass = trim((string)fgets(STDIN));
}
unset($hidden);

if (!Validate::text($name, 2, 120)) { fwrite(STDERR, "Nome inválido (2 a 120 caracteres).\n"); exit(1); }
if (!Validate::email($email))        { fwrite(STDERR, "E-mail inválido.\n"); exit(1); }
if (!Validate::password($pass))      { fwrite(STDERR, "A senha deve ter entre 6 e 72 caracteres.\n"); exit(1); }

try {
    $pdo = Database::pdo();
} catch (Throwable $e) {
    fwrite(STDERR, "Não foi possível conectar ao banco: " . $e->getMessage() . "\n");
    exit(1);
}

$exists = $pdo->prepare('SELECT 1 FROM users WHERE email = ?');
$exists->execute([$email]);
if ($exists->fetch()) {
    fwrite(STDERR, "Já existe um usuário com este e-mail. Use outro e-mail.\n");
    exit(1);
}

$id = Database::uuid();
$pdo->prepare('INSERT INTO users (id,name,email,password_hash,role,status) VALUES (?,?,?,?,?,?)')
    ->execute([$id, $name, $email, password_hash($pass, PASSWORD_BCRYPT, ['cost' => 12]), 'ADMIN', 'ACTIVE']);

echo "Admin criado com sucesso: {$email}\n";
