<?php
// Copie para config.php e preencha os valores locais. Não versione config.php.
return [
    'db_host'    => 'localhost',
    'db_port'    => 3306,
    'db_name'    => 'fleet',
    'db_user'    => 'fleet_app',
    'db_pass'    => 'COLOQUE_A_SENHA_AQUI',
    'jwt_secret' => 'GERE_UM_SEGREDO_AQUI',
    'jwt_ttl'    => 3600, // validade do token em segundos (padrão 3600; o painel renova automaticamente)
];
