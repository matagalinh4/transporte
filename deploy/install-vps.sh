#!/usr/bin/env bash
# Instala o Controle de Frota em uma VPS Linux com Docker, sem interferir em outros
# containers/sites já existentes. Uso: sudo bash deploy/install-vps.sh [--port 8080]
# Variáveis opcionais para criar o admin sem prompt:
#   ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$APP_DIR"

PORT="${FLEET_PORT:-8080}"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --port) PORT="${2:?informe a porta}"; shift 2 ;;
    --port=*) PORT="${1#*=}"; shift ;;
    -h|--help) sed -n '2,8p' "$0"; exit 0 ;;
    *) echo "Argumento desconhecido: $1" >&2; exit 1 ;;
  esac
done

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "Execute com sudo: sudo bash deploy/install-vps.sh --port ${PORT}" >&2
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "==> Instalando Docker..."
  apt-get update -y
  apt-get install -y docker.io docker-compose-v2 || apt-get install -y docker.io docker-compose
fi
systemctl enable --now docker >/dev/null 2>&1 || true

if docker compose version >/dev/null 2>&1; then
  DC=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  DC=(docker-compose)
else
  echo "Docker Compose não encontrado. Instale docker-compose-v2 (ou docker-compose-plugin)." >&2
  exit 1
fi

if ! command -v curl >/dev/null 2>&1; then
  apt-get update -y && apt-get install -y curl
fi

ENV_FILE="$APP_DIR/deploy/.env"
CONFIG_FILE="$APP_DIR/config/config.php"
COMPOSE_FILE="$APP_DIR/deploy/docker-compose.yml"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "==> Gerando segredos em deploy/.env"
  cat > "$ENV_FILE" <<EOF
FLEET_PORT=$PORT
FLEET_DB_PASSWORD=$(openssl rand -hex 24)
FLEET_DB_ROOT_PASSWORD=$(openssl rand -hex 24)
EOF
  chmod 600 "$ENV_FILE"
else
  if grep -q '^FLEET_PORT=' "$ENV_FILE"; then
    sed -i "s/^FLEET_PORT=.*/FLEET_PORT=$PORT/" "$ENV_FILE"
  else
    echo "FLEET_PORT=$PORT" >> "$ENV_FILE"
  fi
fi

DB_PASS="$(grep '^FLEET_DB_PASSWORD=' "$ENV_FILE" | head -1 | cut -d= -f2-)"
DB_ROOT="$(grep '^FLEET_DB_ROOT_PASSWORD=' "$ENV_FILE" | head -1 | cut -d= -f2-)"
if [[ -z "$DB_PASS" || -z "$DB_ROOT" ]]; then
  echo "deploy/.env incompleto (faltam senhas do banco). Remova o arquivo e rode novamente." >&2
  exit 1
fi

if [[ ! -f "$CONFIG_FILE" ]]; then
  echo "==> Gerando config/config.php"
  JWT_SECRET="$(openssl rand -hex 32)"
  cat > "$CONFIG_FILE" <<EOF
<?php
// Gerado por deploy/install-vps.sh — não versione este arquivo.
return [
    'db_host'    => 'db',
    'db_port'    => 3306,
    'db_name'    => 'fleet',
    'db_user'    => 'fleet_app',
    'db_pass'    => '$DB_PASS',
    'jwt_secret' => '$JWT_SECRET',
    'jwt_ttl'    => 3600,
];
EOF
else
  echo "==> Mantendo config/config.php existente"
fi

WWW_GID="$(getent group www-data 2>/dev/null | cut -d: -f3 || true)"
[[ -z "$WWW_GID" ]] && WWW_GID=33
chown "0:${WWW_GID}" "$CONFIG_FILE" 2>/dev/null || true
chmod 640 "$CONFIG_FILE"

# Uploads de fotos/vídeos das ocorrências: gravável pelo Apache do container.
mkdir -p "$APP_DIR/public/uploads"
chown "0:${WWW_GID}" "$APP_DIR/public/uploads" 2>/dev/null || true
chmod 775 "$APP_DIR/public/uploads"

compose() {
  "${DC[@]}" --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"
}

echo "==> Construindo e subindo os containers (fleet-web e fleet-db)..."
compose up -d --build

echo "==> Aguardando a aplicação responder..."
READY=0
for _ in $(seq 1 60); do
  RESP="$(curl -fsS --max-time 3 "http://127.0.0.1:${PORT}/health" 2>/dev/null || true)"
  if [[ "$RESP" == *'"db":true'* ]]; then READY=1; break; fi
  sleep 3
done
if [[ "$READY" -ne 1 ]]; then
  echo "Aviso: a aplicação ainda não respondeu com o banco conectado." >&2
  echo "Verifique: docker logs fleet-web ; docker logs fleet-db" >&2
fi

if [[ -n "${ADMIN_EMAIL:-}" && -n "${ADMIN_PASSWORD:-}" ]]; then
  ADMIN_NAME="${ADMIN_NAME:-Administrador}"
  echo "==> Criando administrador ${ADMIN_EMAIL}..."
  if printf '%s\n%s\n%s\n' "$ADMIN_NAME" "$ADMIN_EMAIL" "$ADMIN_PASSWORD" | compose exec -T web php bin/create_admin.php; then
    echo "Administrador criado com sucesso."
  else
    echo "Aviso: administrador não criado (o e-mail pode já existir)."
  fi
elif [[ -t 0 ]]; then
  read -rp "Nome do administrador [Administrador]: " ADMIN_NAME
  ADMIN_NAME="${ADMIN_NAME:-Administrador}"
  read -rp "E-mail do administrador: " ADMIN_EMAIL
  read -rsp "Senha do administrador (mín. 6 caracteres): " ADMIN_PASSWORD; echo
  if [[ -n "$ADMIN_EMAIL" && -n "$ADMIN_PASSWORD" ]]; then
    printf '%s\n%s\n%s\n' "$ADMIN_NAME" "$ADMIN_EMAIL" "$ADMIN_PASSWORD" | compose exec -T web php bin/create_admin.php || true
  fi
else
  echo "==> ADMIN_EMAIL/ADMIN_PASSWORD não definidos; crie o administrador depois com:"
  echo "    cd $APP_DIR && sudo docker compose --env-file deploy/.env -f deploy/docker-compose.yml exec web php bin/create_admin.php"
fi

if [[ -d /etc/cron.d ]]; then
  cat > /etc/cron.d/fleet-tick <<EOF
# Controle de Frota: bloqueia veículos disponíveis com revisão vencida.
* * * * * root $(command -v docker) exec fleet-web php /var/www/html/cron/tick.php >> /var/log/fleet-tick.log 2>&1
EOF
  chmod 644 /etc/cron.d/fleet-tick
fi

IP="$(curl -fsS --max-time 2 -H 'Metadata-Flavor: Google' \
  http://metadata.google.internal/computeMetadata/v1/instance/network-interfaces/0/access-configs/0/external-ip 2>/dev/null || hostname -I | awk '{print $1}')"

cat <<EOF
============================================================
Controle de Frota instalado.
  Painel:    http://${IP}:${PORT}/
  Motorista: http://${IP}:${PORT}/motorista.html
  API/health: http://${IP}:${PORT}/health

Na Google Cloud, libere a porta ${PORT} na regra de firewall da VPC.

Comandos úteis:
  cd $APP_DIR
  sudo docker compose --env-file deploy/.env -f deploy/docker-compose.yml ps
  sudo docker compose --env-file deploy/.env -f deploy/docker-compose.yml logs -f web
  sudo docker compose --env-file deploy/.env -f deploy/docker-compose.yml up -d --build
============================================================
EOF
