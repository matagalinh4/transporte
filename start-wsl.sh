#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ ! -f config/config.php ]]; then
  echo 'Execute primeiro: bash setup-wsl.sh'
  exit 1
fi
sudo service mariadb start
echo 'Painel: http://localhost:8080'
echo 'Motorista: http://localhost:8080/motorista.html'
echo 'Mantenha este terminal aberto. Ctrl+C encerra o servidor.'
php -S 127.0.0.1:8080 -t public dev-router.php
