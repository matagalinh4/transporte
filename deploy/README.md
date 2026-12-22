# Deploy em VPS na Google Cloud (Compute Engine)

A aplicação roda em containers isolados (`fleet-web` em PHP 8.3/Apache e `fleet-db` em
MariaDB 11), com volume próprio e sem alterar outros containers da VM. A porta padrão é
`8080` — escolha outra com `--port` se preferir.

## 1. Enviar o projeto para a VM

Opção A — enviar o pacote gerado a partir do Git (arquivos versionados, sem `.git`):

```sh
# no seu computador, dentro do projeto
git archive --format=tar.gz -o transporte.tar.gz HEAD
gcloud compute scp transporte.tar.gz NOME_DA_VM:/tmp/transporte.tar.gz --zone=us-central1-a
gcloud compute ssh NOME_DA_VM --zone=us-central1-a --command="sudo mkdir -p /opt/transporte && sudo tar -xzf /tmp/transporte.tar.gz -C /opt/transporte"
```

Opção B — clonar direto na VM (repositório privado exige token/SSH configurado):

```sh
git clone https://github.com/matagalinh4/transporte.git /opt/transporte
```

## 2. Instalar

```sh
gcloud compute ssh NOME_DA_VM --zone=us-central1-a --command="cd /opt/transporte && sudo bash deploy/install-vps.sh --port 8080"
```

O script é interativo para criar o administrador. Para automatizar sem prompt:

```sh
sudo ADMIN_NAME="Arena" ADMIN_EMAIL="voce@exemplo.com" ADMIN_PASSWORD="SuaSenhaForte" \
  bash deploy/install-vps.sh --port 8080
```

O instalador:

1. instala Docker/Compose se necessário e gera `deploy/.env` (senhas do banco) e
   `config/config.php` (`jwt_secret` aleatório);
2. constrói a imagem e sobe `fleet-web` + `fleet-db`;
3. aguarda `GET /health` retornar `"db":true` e cria o administrador;
4. registra `/etc/cron.d/fleet-tick` para bloquear veículos com revisão vencida.

## 3. Liberar a porta na VPC (firewall da Google Cloud)

O firewall da VPC é externo à VM. Libere apenas a porta usada (ex.: 8080) para a tag da VM:

```sh
gcloud compute firewall-rules create allow-fleet-8080 \
  --network=default --direction=INGRESS --action=ALLOW \
  --rules=tcp:8080 --source-ranges=0.0.0.0/0 --target-tags=http-server
```

Prefira restringir `--source-ranges` ao seu IP quando possível. Verifique também o firewall
local (`sudo ufw status`): se estiver ativo, `sudo ufw allow 8080/tcp`.

## 4. Acessar

- Painel administrativo/revisor: `http://IP_EXTERNO:8080/`
- Área do motorista: `http://IP_EXTERNO:8080/motorista.html`
- Health check: `http://IP_EXTERNO:8080/health`

## 5. HTTPS com domínio próprio (recomendado)

Com um subdomínio (ex.: `frota.seudominio.com`) apontando para o IP da VM:

1. Instale um proxy reverso com TLS na frente do container, por exemplo Caddy:
   ```sh
   sudo apt-get install -y caddy
   ```
2. Em `/etc/caddy/Caddyfile`:
   ```
   frota.seudominio.com {
       reverse_proxy 127.0.0.1:8080
   }
   ```
3. `sudo systemctl reload caddy` — o Caddy obtém e renova o certificado Let's Encrypt
   automaticamente. As portas 80/443 da VM precisam estar livres (a regra `default-allow-http`
   já existe); se outro serviço ocupar a 80/443, use o proxy na frente dele ou um IP público
   dedicado/reservado para esta aplicação.

## Atualizar uma instalação já publicada

Envie o novo pacote (ou faça `git pull`), reaplique as migrações SQL pendentes (a `002` cria
ocorrências/mídias, multas e rotas; a `003` adiciona distância/horários da rota em `trips`), garanta a
permissão de `public/uploads` e reconstrua o container web (o Dockerfile inclui `deploy/uploads.ini`
com os limites de upload):

```sh
cd /opt/transporte
sudo docker exec -i fleet-db sh -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" fleet' < migrations/002_features.sql
sudo docker exec -i fleet-db sh -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" fleet' < migrations/003_trip_route_info.sql
sudo docker exec -i fleet-db sh -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" fleet' < migrations/004_routes_details.sql
sudo docker exec -i fleet-db sh -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" fleet' < migrations/005_routes_schedule.sql
sudo docker exec -i fleet-db sh -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" fleet' < migrations/006_driver_status.sql
sudo docker exec -i fleet-db sh -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" fleet' < migrations/007_profile_photo.sql
sudo docker exec -i fleet-db sh -c 'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" fleet' < migrations/008_driver_activity.sql
sudo mkdir -p public/uploads && sudo chown 0:$(getent group www-data | cut -d: -f3) public/uploads && sudo chmod 775 public/uploads
sudo docker compose --env-file deploy/.env -f deploy/docker-compose.yml up -d --build
```

As mídias enviadas ficam em `public/uploads` na VPS (faça backup dessa pasta junto com o banco).

## Operação

```sh
cd /opt/transporte
# status
sudo docker compose --env-file deploy/.env -f deploy/docker-compose.yml ps
# logs
sudo docker compose --env-file deploy/.env -f deploy/docker-compose.yml logs -f web
# atualizar código (git pull ou reenviar o pacote) e reaplicar
sudo docker compose --env-file deploy/.env -f deploy/docker-compose.yml up -d --build
# backup do banco
sudo docker exec fleet-db mariadb-dump -uroot -p"$(sudo grep FLEET_DB_ROOT_PASSWORD deploy/.env | cut -d= -f2)" fleet > backup-fleet.sql
```

- `deploy/.env` e `config/config.php` contêm segredos e são ignorados pelo Git (permissões 600/640).
- Para trocar a porta depois, edite `FLEET_PORT` em `deploy/.env` e rode novamente o instalador
  com `--port NOVA_PORTA`.
- Para remover a stack (sem apagar o volume do banco): `docker compose ... down`;
  para apagar também os dados: `docker compose ... down -v`.
