#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ -e config/config.php ]]; then
  echo 'config/config.php já existe. Para iniciar, execute: bash start-wsl.sh'
  exit 0
fi
sudo apt-get update
sudo apt-get install -y php-cli php-mysql mariadb-server
sudo service mariadb start
suffix="$(php -r 'echo bin2hex(random_bytes(4));')"
export LOCAL_DB_NAME="fleet_local_${suffix}"
export LOCAL_DB_USER="fleet_${suffix}"
export LOCAL_DB_PASSWORD="$(php -r 'echo bin2hex(random_bytes(24));')"
export LOCAL_JWT_SECRET="$(php -r 'echo bin2hex(random_bytes(32));')"
# Nomes e senhas acima são gerados localmente; nenhum banco existente é alterado.
sed "s/CREATE DATABASE IF NOT EXISTS fleet /CREATE DATABASE ${LOCAL_DB_NAME} /;s/USE fleet;/USE ${LOCAL_DB_NAME};/" schema.sql | sudo mariadb
sudo mariadb <<SQL
CREATE USER '${LOCAL_DB_USER}'@'127.0.0.1' IDENTIFIED BY '${LOCAL_DB_PASSWORD}';
GRANT SELECT, INSERT, UPDATE, DELETE ON ${LOCAL_DB_NAME}.* TO '${LOCAL_DB_USER}'@'127.0.0.1';
SQL
umask 077
php -r 'file_put_contents("config/config.php", "<?php\nreturn " . var_export(["db_host"=>"127.0.0.1", "db_name"=>getenv("LOCAL_DB_NAME"), "db_user"=>getenv("LOCAL_DB_USER"), "db_pass"=>getenv("LOCAL_DB_PASSWORD"), "jwt_secret"=>getenv("LOCAL_JWT_SECRET")], true) . ";\n");'
unset LOCAL_DB_PASSWORD LOCAL_JWT_SECRET
php tests/unit.php
echo 'Crie agora a conta de administrador para seu teste local:'
php bin/create_admin.php
echo 'Instalação concluída. Execute: bash start-wsl.sh'
