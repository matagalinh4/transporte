# Controle de Frota

Aplicação web em **PHP 8 + MySQL/MariaDB + JavaScript puro** para gestão de frota:
painel administrativo, área do revisor, área do motorista (mobile-first), viagens,
checklists de saída/retorno, inspeções, manutenção, revisões por quilometragem,
localização do veículo e relatórios com gráficos e exportação CSV.

Não utiliza Composer, framework nem processo de build: basta publicar os arquivos.

---

## Mapa do projeto

```
├── public/                     # DocumentRoot do Apache (única pasta exposta)
│   ├── index.html              # Painel (login, frota, motoristas, manutenção, relatórios)
│   ├── motorista.html          # Área do motorista (login, cadastro, check-in, checklist, rota)
│   ├── index.php               # Front controller / roteador da API JSON
│   ├── .htaccess               # Rewrite para index.php + header Authorization
│   └── assets/
│       ├── css/base.css        # Design system: tokens, tema claro/escuro, componentes
│       ├── css/admin.css       # Layout e componentes do painel
│       ├── css/driver.css      # Layout mobile-first do motorista
│       ├── js/core.js          # Sessão/refresh de token, API, ícones, modais, toasts, tema
│       ├── js/admin.js         # Lógica do painel administrativo/revisor
│       └── js/driver.js        # Lógica da área do motorista
├── public/uploads/             # Fotos/vídeos das ocorrências (gravável; .htaccess bloqueia PHP)
├── deploy/                     # Dockerfile, docker-compose, installer VPS e guia Google Cloud
├── src/
│   ├── Config.php              # Carrega config/config.php e padrões (jwt_ttl, db_port)
│   ├── Database.php            # Conexão PDO + geração de UUID v4
│   ├── Jwt.php                 # JWT HS256 (emissão, validação estrita de header/payload)
│   ├── Auth.php                # Autenticação, papéis, usuário ativo e dados de CNH no token
│   ├── Validate.php            # E-mail, placa, textos, inteiros, senha, data e hora
│   ├── Inspection.php          # Lista canônica dos 17 itens do check-up técnico
│   └── controllers/            # Regras de negócio por domínio (respostas JSON)
│       ├── AuthController.php      # login (com limite de tentativas), register, refresh, me
│       ├── VehicleController.php   # frota, disponíveis, CRUD, ativar/inativar, revisão
│       ├── TripController.php      # check-in (vincula rota determinada), viagem ativa, localização
│       ├── ChecklistController.php # saída/retorno, bloqueio automático, revisão vencida, rota
│       ├── ReviewerController.php  # fila de manutenção, inspeção, validação, liberação
│       ├── DriverController.php    # listar/aprovar/rejeitar/reativar motoristas (CNH, multas)
│       ├── UserController.php      # cadastro/edição de motoristas e revisores (CNH/validade)
│       ├── ProfileController.php   # perfil do usuário: dados, foto (avatar) e troca de senha
│       ├── OccurrenceController.php# ocorrências com upload de fotos/vídeos e resolução
│       ├── FineController.php      # multas (data, hora, local) e ciência do motorista
│       ├── RouteController.php     # rotas determinadas pelo administrativo ao motorista
│       ├── DashboardController.php # panorama em tempo real (movimento/parado/sem carro)
│       └── ReportController.php    # 12 relatórios agregados
├── config/
│   ├── config.example.php      # Modelo de configuração local (copiar para config.php)
│   └── config.template.php     # Modelo para automação de implantação
├── bin/
│   ├── create_admin.php        # Cria o primeiro administrador (CLI, senha oculta no terminal)
│   └── seed.php                # Dados de demonstração (apenas desenvolvimento)
├── cron/tick.php               # Bloqueia veículos disponíveis com revisão vencida (CLI)
├── migrations/
│   ├── 001_create_inspections.sql  # Tabela de inspeções para instalações antigas
│   ├── 002_features.sql            # Ocorrências/mídias, multas e rotas (idempotente)
│   ├── 003_trip_route_info.sql     # Distância da rota e horários de saída/retorno na viagem
│   ├── 004_routes_details.sql      # Percurso e horários previstos na rota determinada
│   ├── 005_routes_schedule.sql     # Percurso total (km) e data/hora previstas na rota
│   ├── 006_driver_status.sql       # Status de atividade do motorista + histórico (embasamento)
│   ├── 007_profile_photo.sql       # Foto de perfil (avatar) do usuário
│   ├── 008_driver_activity.sql     # Status da conta (5 opções), data/hora e vínculo motorista x veículo
│   ├── 009_routes_optional_driver_suspend.sql # Rota sem motorista e status SUSPENDED
│   ├── 010_driver_activity_route.sql # Atividade com rota criada, saída e previsão de retorno
│   ├── 011_route_month.sql          # Rota de um mês inteiro (route_month AAAA-MM)
│   ├── 012_occurrence_resolution_notes.sql # Observações obrigatórias na resolução de ocorrência
│   └── 013_route_days.sql           # Dias marcados no calendário da rota (route_days JSON)
├── schema.sql                  # Esquema completo (inclui inspections e índices)
├── dev-router.php              # Roteador para o servidor embutido do PHP
├── setup-wsl.sh / start-wsl.sh # Instalação/execução local em Ubuntu/WSL
├── apache/fleet.conf           # Exemplo de VirtualHost
└── tests/
    ├── unit.php                # Testes unitários (JWT, Inspection)
    ├── fixture.php             # Apoio aos testes de integração
    └── integration.mjs         # Testes de integração via API (Node 18+)
```

### Papéis e fluxos

- **Administrativo (`ADMIN`)**: frota (cadastrar/editar/inativar/reativar, enviar para revisão),
  motoristas (aprovar/rejeitar/desativar/reativar), cadastro de revisores, relatórios.
- **Revisor (`REVIEWER`)**: frota (somente leitura + enviar para revisão), fila de manutenção,
  inspeção com check-up de 17 itens, validação de checklists, liberação do veículo.
- **Motorista (`DRIVER`)**: auto-cadastro pendente de aprovação, check-in em veículo disponível,
  checklist de saída, acompanhamento da rota com mapa e envio de localização, checklist de retorno
  com odômetro final.
- **Regras automáticas**: checklist reprovado bloqueia o veículo para manutenção; retorno acima do
  limite de revisão coloca o veículo em `AWAITING_REVISION`; inspeção aprovada de revisão atualiza o
  marco de quilometragem e libera o veículo.
- **Ocorrências com mídia**: motorista (no detalhe do veículo, checklist ou em rota) e revisor (na
  inspeção) relatam problemas com descrição + até 4 arquivos (fotos até 8 MB: JPG/PNG/WEBP/GIF;
  vídeos curtos até 30 MB: MP4/WEBM/MOV). O administrativo/revisor acompanha na aba **Ocorrências**
  e marca como resolvida pela janela **Resolver ocorrência**, que exige o campo **Observações**
  (obrigatório, 3 a 1000 caracteres) descrevendo a solução aplicada; as observações ficam salvas e
  aparecem no cartão da ocorrência resolvida. Os arquivos ficam em `public/uploads` (nomes UUID, PHP
  bloqueado).
- **Alerta de CNH**: validade da CNH no cadastro do motorista; o motorista vê aviso quando vence em
  até 30 dias ou está vencida; a lista de motoristas destaca a situação.
- **Alerta de multas**: o administrativo registra multa (data, hora, local, descrição e valor
  opcional) na tela de Motoristas; o motorista recebe o alerta com data/hora/local e confirma
  ciência (“Estou ciente”).
- **Status do motorista (conta + atividade)**: botão **“Status do motorista”** na tela de
  Motoristas (e cópia no Dashboard/Frota), ação **“Status”** por linha e botão destacado
  **“Atividades”** dentro do modal. O campo **Status da conta** tem as opções **Ativo**, **Impedido**,
  **Suspenso**, **Férias / afastamento** e **Folga**. A coluna **Status de atividade** é derivada e
  ligada diretamente à rota escolhida (Atividade do motorista) ou marcada no calendário:
  **Ocupado** somente quando a rota vinculada está vigente **agora** — com dias/horários marcados no
  calendário, apenas nos dias marcados e dentro do horário marcado (saída/retorno; sem horário = dia
  inteiro); com datas/horários manuais, entre a saída e o retorno previstos; sem programação
  definida, a rota vinculada conta como vigente. Fora desse período fica **Livre** (salvo viagem
  ativa, que mostra **Em Atividade**), **Ausente** (Férias/afastamento ou Folga — não disponível) ou
  **Bloqueado (Impedido)** / **Bloqueado (Suspenso)**. Cada alteração exige
  **motivo/embasamento**, **data de início** e **retorno / término** (ambos com data e hora) e
  observações opcionais, gerando histórico com autor e data/hora. Contas fora de Ativo não recebem
  rotas nem fazem check-in; a área do motorista mostra o alerta. Na edição do motorista (modal de
  Motoristas) fica o botão **Desativar/Reativar motorista** (acesso ao sistema).
- **Atividade do motorista (veículo + rota criada + horários)**: a tela **Motoristas** tem o botão
  destacado **“Atividade”** no cabeçalho (com a mesma função da ação **“Atividade”** por linha, além
  do botão **“Atividades”** do modal de status). Na janela **Atividade do motorista** é possível
  vincular, trocar ou remover o veículo (apenas veículos disponíveis ou já vinculados a ele), escolher
  a **Rota vinculada** entre as **rotas já criadas** na tela Rotas (rotas em andamento, concluídas ou
  canceladas ficam desabilitadas; suspensas podem ser vinculadas) e informar **Saída (Data e Horário)**
  e **Previsão Retorno (Data e Horário)**. Ao salvar com uma rota, ela passa a ficar vinculada ao
  motorista e recebe os horários previstos (que também aparecem na área do motorista); ao escolher uma
  rota, os campos de horário são preenchidos com os horários previstos dela. O veículo usado no
  check-in passa a ser o vinculado. No Dashboard, motorista vinculado sem viagem aparece como “com o
  carro parado”, veículo vinculado não conta como “carro sem motorista” e o motorista não conta como
  “motorista sem carro”.
- **Panorama em tempo real** (dashboard): motorista em movimento (com base na velocidade/deslocamento
  das localizações recentes), motorista com o carro parado, motoristas sem carro e carros sem
  motorista (disponíveis), com nomes/placas.
- **Rotas vinculadas pelo administrativo**: aba **Rotas** → “Nova rota” cria a rota com
  título, origem, destino e, **opcionalmente**, motorista ativo (a rota pode ficar **sem motorista
  vinculado**), **Percurso Total (Km)**, **Dia e horário de saída** e **Data e horário de retorno**.
  O status da rota aparece como **Vinculada** (e “Vinculada em” na data de criação) somente quando há
  um motorista determinado; sem motorista, a rota aparece como **Disponível** (não exibe “Sem vínculo”).
  Na janela de rota (Nova/Editar), os campos de data e horário ficam separados (**Data de saída** +
  **Horário de saída** e **Data de retorno** + **Horário de retorno**) e são mutuamente exclusivos
  com o **calendário**: preencher as datas/horários manuais neutraliza o calendário; clicar no
  calendário neutraliza (limpa) os campos manuais. O calendário tem navegação de meses e permite
  **escolher quantos dias quiser** (clique para marcar/desmarcar, ou **“Marcar mês inteiro”** /
  **“Limpar seleção”**), com **Horário marcado** de saída e retorno (padrão: **dia atual marcado** e
  retorno **1 hora depois**). Os dias marcados e o horário são escritos automaticamente na caixa
  **Observações** (ex.: `Rota marcada: 05/12/2026, 09/12/2026 (2 dias) · Horário: 08:30 às 09:45`),
  salvos em `route_days` (e `route_month` quando todos os dias de um mês são marcados), com saída no
  primeiro dia e previsão de retorno no último dia selecionados; o cartão exibe
  **“Dias marcados: …”** ou **“Mês inteiro: <Mês de AAAA>”**.
  Cada rota exibe os botões **Editar**, **Suspender** (ou **Reativar**, quando suspensa) e **Apagar**
  (sempre na última posição; rotas em andamento não podem ser apagadas). O motorista vê na área dele
  a rota vinculada a ele com percurso total e data/hora previstas; ao fazer check-in, assume a rota
  pendente mais antiga (primeiro as vinculadas a ele, depois as rotas sem vínculo, que passam a ser
  dele), aparecendo em rota (sugerindo a quilometragem total e os horários previstos nos campos
  opcionais da viagem), e é concluída no checklist de retorno (ou devolvida se a saída for reprovada).
- **Dados da rota em “Em rota” (opcionais)**: o motorista informa a **quilometragem da rota / distância
  (km)** e os **horários de saída e retorno** (HH:MM) na tela “Em rota” (botão “Salvar dados da rota”)
  e também no checklist de retorno. O horário de saída já vem sugerido com o início da viagem e pode
  ser editado ou limpo; se ficar em branco, os relatórios usam os horários reais de início/término.
- **Relatórios de motoristas por horário e quilometragem**: novos relatórios **“Ranking de
  quilometragem”** (motoristas ordenados por km rodados, com distância das rotas, média por viagem e
  gráfico dos maiores) e **“Motoristas por horário”** (viagens por horário de saída, com saída, retorno,
  km rodados e distância da rota, gráfico por hora e filtro de período). Exportação CSV e impressão
  funcionam para ambos; os relatórios “Todos os motoristas” e “Motoristas (detalhe)” também exibem a
  distância das rotas e horários.
- **Relatório de Multas (busca por período)**: botão **“Multas”** em Relatórios com filtro **De/Até**,
  atalhos de período rápido (**Hoje**, **Últimos 7 dias**, **Últimos 30 dias**, **Este mês**, **Este ano**)
  e filtro por situação de ciência (**Todas**, **Pendentes**, **Cientes**). Mostra cards (quantidade,
  valor total, pendentes, cientes, motoristas multados), gráfico de multas por motorista e tabela com
  data/hora, motorista, veículo, local, descrição, valor e ciência; com impressão e CSV.

### API (JSON, autenticação `Authorization: Bearer <token>`)

| Método | Rota | Papel | Descrição |
| --- | --- | --- | --- |
| GET | `/health` | público | `{ok, db, version}` |
| POST | `/auth/register` | público | Cadastro de motorista (status `PENDING`) |
| POST | `/auth/login` | público | Login; retorna token, validade e dados do usuário (5 tentativas/10 min por IP+e-mail) |
| POST | `/auth/refresh` | autenticado | Renova o token de usuário ativo |
| GET | `/auth/me` | autenticado | Usuário atual (inclui `avatar_path`, validade da CNH e status de atividade) |
| PATCH | `/profile` | autenticado | Atualiza os próprios dados (`name`, `email`, `phone`; motorista: `license_number`, `license_expiry`) |
| POST | `/profile/photo` | autenticado | Envia foto de perfil (`multipart/form-data`, campo `photo`, até 5 MB; JPG/PNG/WEBP/GIF) |
| DELETE | `/profile/photo` | autenticado | Remove a foto de perfil |
| POST | `/profile/password` | autenticado | Troca a própria senha (`current_password`, `new_password`) |
| GET | `/vehicles` | ADMIN, REVIEWER | Lista com último motorista/revisor, última localização, motorista vinculado e status de atividade derivado (`activity_state_key`/`activity_state`) |
| POST | `/vehicles` | ADMIN | Cadastro (valida placa, ano, hodômetro e intervalo de revisão) |
| PATCH | `/vehicles/{id}` | ADMIN | Edição (bloqueia mudança de hodômetro em rota) |
| DELETE | `/vehicles/{id}` | ADMIN | Apaga o veículo definitivamente (bloqueado se em trânsito, vinculado a motorista ou com histórico/viagens/rotas/ocorrências/inspeções/manutenção/localizações/alertas/multas) |
| GET | `/vehicles/available` | DRIVER | Veículos disponíveis para check-in |
| PATCH | `/vehicles/{id}/activate` \| `inactivate` \| `send-to-review` | ADMIN / ADMIN,REVIEWER | Transições de estado |
| GET | `/trips/active` | DRIVER | Viagem ativa e se já houve checklist de saída |
| POST | `/trips/check-in` | DRIVER | Inicia viagem (transacional, serializado por motorista) |
| POST | `/trips/{id}/location` | DRIVER | Registra latitude/longitude/velocidade da viagem ativa |
| PATCH | `/trips/{id}/route-info` | DRIVER | Salva dados opcionais da rota: `routeDistanceKm`, `departureTime` (HH:MM), `returnTime` (HH:MM) |
| POST | `/trips/{id}/checklist` | DRIVER | Checklist `DEPARTURE` ou `RETURN` (no retorno aceita os mesmos campos opcionais de rota) |
| GET | `/drivers` | ADMIN | Lista motoristas (conta, status de atividade, último motivo/período, multas pendentes) |
| PATCH | `/drivers/{id}/approve` \| `reject` | ADMIN | Aprovar/reativar ou rejeitar/desativar |
| PATCH | `/drivers/{id}/status` | ADMIN | Define o status da conta (`activity_status`: ATIVO/IMPEDIDO/SUSPENSO/FERIAS_AFASTAMENTO/FOLGA), `reason`, `start_date` e `end_date` (data/hora), `notes`; registra no histórico |
| GET | `/drivers/{id}/status-history` | ADMIN | Histórico de status do motorista com embasamento, período (data/hora) e autor |
| PATCH | `/drivers/{id}/vehicle` | ADMIN | Vincula, troca ou remove (`vehicle_id: null`) o veículo do motorista sem rota |
| PATCH | `/drivers/{id}/activity` | ADMIN | Salva a atividade: `vehicle_id` (opcional), `route_id` (rota criada, opcional; vincula a rota ao motorista), `departure_at` (saída, opcional) e `return_at` (previsão de retorno, opcional), ambos em data/hora |
| GET/POST | `/users?role=DRIVER\|REVIEWER` · `/users` | ADMIN | Consultar/cadastrar usuários |
| PATCH | `/users/{id}` | ADMIN | Editar nome, contato, CNH e senha |
| GET | `/maintenance/queue` | REVIEWER | Fila de manutenção/revisão |
| GET | `/vehicles/{id}/inspection` | REVIEWER | Dados da inspeção |
| PATCH | `/checklists/{id}/validate` | REVIEWER | Aprovar/reprovar checklist |
| PATCH | `/vehicles/{id}/release` | REVIEWER | Registra inspeção e libera (ou mantém bloqueado) |
| GET/POST | `/occurrences` | ADMIN, REVIEWER / DRIVER, REVIEWER | Lista ocorrências abertas/resolvidas; cria ocorrência (`multipart/form-data`: `vehicleId`, `tripId?`, `description`, `media[]`) |
| PATCH | `/occurrences/{id}/resolve` | ADMIN, REVIEWER | Marca ocorrência como resolvida; exige `notes` (Observações obrigatórias, 3 a 1000 caracteres) |
| GET/POST | `/fines` | DRIVER, ADMIN / ADMIN | Motorista lista as próprias multas; admin lista/registra (`driver_id`, `date`, `time`, `location`, `description`, `amount?`) |
| PATCH | `/fines/{id}/acknowledge` | DRIVER | Motorista confirma ciência da multa |
| GET/POST | `/routes` | ADMIN, REVIEWER / ADMIN | Lista rotas; cria rota vinculada (`title`, `origin`, `destination`; opcionais: `driver_id` (vazio/null = sem motorista), `totalDistanceKm`, `routeMonth` (AAAA-MM), `routeDays` (lista de datas AAAA-MM-DD marcadas no calendário), `plannedDepartureAt`, `plannedReturnAt` (data/hora), `notes`) |
| PATCH/DELETE | `/routes/{id}` | ADMIN | Edita os dados da rota vinculada ou suspensa (inclui `routeMonth`/`routeDays`); `DELETE` apaga a rota (exceto em andamento) |
| PATCH | `/routes/{id}/suspend` | ADMIN | Alterna a rota entre vinculada e suspensa |
| GET | `/routes/my` | DRIVER | Rotas vinculadas pendentes do motorista |
| PATCH | `/routes/{id}/cancel` | ADMIN | Cancela rota ainda não iniciada (mantido por compatibilidade) |
| GET | `/dashboard/overview` | ADMIN, REVIEWER | Panorama: em movimento, parado com carro, sem carro, carros sem motorista |
| GET | `/reports/{tipo}` | ADMIN | Relatórios: `summary`, `by-driver`, `driver-ranking` (mais km), `driver-hours` (motoristas por horário), `fines` (multas; aceita `from`, `to`, `status=pending\|acknowledged`), `by-vehicle`, `by-hour`, `by-day`, `by-week`, `by-month`, `revisions`, `driver-vehicle`, `driver-detail`, `vehicle-detail`, `reviewer-detail` |

---

## Interface

- **Design system próprio** em CSS (sem dependências): tokens de cor, tema claro/escuro persistido,
  tipografia do sistema, ícones SVG inline, sombras e transições suaves.
- **Painel**: login em tela dividida; shell com sidebar fixa no desktop e menu off-canvas no celular;
  no rodapé do menu ficam o usuário, o botão de tema (somente ícone, sem o texto “Modo escuro”), os
  acessos **Motorista**, **Revisor** e **Administrativo** (sem o rótulo “Acessos”) logo acima de **Sair**;
  o item **Dashboard** (antigo “Frota”) mostra cartões de estatística clicáveis que filtram a frota,
  busca sem acento e cartões de veículo com medidor de revisão, histórico e link da última
  localização no mapa; nas ações do Dashboard o botão **“Atividade”** fica em destaque (abre a
  **Atividade do motorista**) e o cadastro de veículo fica na tela **Veículos**; tabela de motoristas
  com botões **“Novo cadastro”** e **“Editar existente”**
  (abrem o mesmo modal de usuário já no modo correspondente); tela própria de **Revisores** no menu
  (admin), para onde foi transferido o botão **“Revisor”** do Dashboard, com lista de revisores,
  **Editar existente** e **Revisor** (novo cadastro); fila de
  inspeção com modal de check-up e barra de progresso; relatórios com gráficos de barras, impressão
  dedicada e exportação CSV (`;` + BOM para Excel pt-BR).
- **Motorista**: layout mobile-first com indicador de etapas, lista de veículos, confirmação de
  check-in, checklist com slider de combustível, toggles e odômetro final validado, tela "em rota"
  com cronômetro, mapa e compartilhamento de localização a cada 45 s, além de cadastro próprio.
- **Feedback consistente**: toasts, diálogos de confirmação, estados vazios, spinners, foco visível,
  fechamento por Escape/clique no fundo e respeito a `prefers-reduced-motion`.
- **Menu lateral → Veículos**: tela dedicada no estilo da área do motorista, com os botões
  **“Atividade”** (admin — abre a **Atividade do motorista**), **“Mostrar lista de veículos”** e
  **“Cadastrar Veículos”** (admin), busca e filtro por status. A lista usa cartões clicáveis (placa,
  modelo, **status único do veículo**, odômetro, motorista vinculado e rota) que abrem o detalhe
  do veículo como no app do motorista: hodômetro, medidor de revisão, último motorista/revisor,
  motorista vinculado, rota atual, última localização com link do mapa e ações pertinentes ao veículo
  (**Atividade**, **Editar**, **Revisão** — envia o carro para o revisor após confirmação —,
  **Inativar/Reativar**, **Apagar** — com aviso de exclusão e somente sem histórico/registros
  vinculados — e **Voltar à lista**). Cada cartão da lista também traz os botões **Atividade** e
  **Apagar** diretamente no quadrinho do carro (admin), respeitando o papel (revisor visualiza e envia
  para revisão, sem cadastrar/editar/apagar).
  A **situação** e o antigo **status de atividade** foram mesclados em um único **Status do veículo**,
  ligado diretamente à rota: **Em Trânsito** quando o veículo está em viagem ativa ou marcado junto com
  o motorista em uma rota vigente **agora** (respeitando os dias/horários marcados no calendário ou as
  datas manuais, sem programação = vigente), **Livre** quando está fora de rota vigente, **Em Revisão**
  (aguardando revisão), **Em Manutenção** (em manutenção) e **Fora da Frota** (inativo).
- **Menu do usuário (Perfil / Sair)**: clicar no usuário atual no topo (painel ou área do motorista)
  abre um menu com **Perfil** e **Sair**. O Perfil permite **mudar a foto** (JPG/PNG/WEBP/GIF até
  5 MB, exibida no topo, sidebar e drawer), **corrigir dados** (nome, e-mail, telefone; motorista
  também CNH e validade) e **mudar senha** (senha atual + nova com confirmação). O e-mail é validado
  e não pode repetir outro usuário.
- **Sessão**: renovação automática do JWT antes de expirar e redirecionamento para login se a conta
  for desativada.

Todos os assets ficam em `public/assets`; publique a pasta `public` inteira. O `.htaccess` entrega
arquivos estáticos diretamente e envia o restante para `index.php`.

---

## Requisitos e instalação

- PHP 8.1+ com PDO MySQL e extensão `pdo_mysql`.
- MySQL 8 ou MariaDB 10.11+.
- Apache com `mod_rewrite` e `AllowOverride All` no diretório público (ou Nginx equivalente).

1. Importe `schema.sql`: `mysql -u root -p < schema.sql`.
2. Copie `config/config.example.php` para `config/config.php` e preencha as credenciais do banco.
   Opcionais: `db_port` (padrão `3306`) e `jwt_ttl` (padrão `3600` segundos; mínimo 300).
3. Gere `jwt_secret`: `php -r "echo bin2hex(random_bytes(32)), PHP_EOL;"`.
4. Ajuste `apache/fleet.conf` (`__SERVER_NAME__`, `__APP_DIR__`); o DocumentRoot deve ser `public/`.
5. Crie o administrador: `php bin/create_admin.php` (a senha não aparece no terminal quando há TTY).
6. Acesse `/` para administração/revisão e `/motorista.html` para o motorista.
7. Agende o cron: `* * * * * php /caminho/transporte/cron/tick.php`.

Use HTTPS em produção. `bin/seed.php`, `bin/create_admin.php` e `cron/tick.php` recusam execução via web.
`setup-wsl.sh`/`start-wsl.sh` instalam um ambiente de desenvolvimento separado no Ubuntu/WSL;
`dev-router.php` atende páginas, assets e API no servidor embutido (`http://localhost:8080`).

## Instalação em VPS (Docker) — Google Cloud ou outra

A pasta `deploy/` traz uma stack Docker isolada (`fleet-web` + `fleet-db`, porta padrão `8080`),
que **não interfere em containers/sites já existentes** na VPS:

- `deploy/Dockerfile`: `php:8.3-apache` com `pdo_mysql` e `mod_rewrite`.
- `deploy/docker-compose.yml`: aplicação + MariaDB 11 com volume próprio e healthcheck.
- `deploy/install-vps.sh`: instala Docker/Compose se faltar, gera `deploy/.env` e
  `config/config.php` (senhas e `jwt_secret` aleatórios), sobe os containers, cria o
  administrador (via `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` ou prompt) e agenda o cron.
- `deploy/README.md`: passo a passo para Google Compute Engine (firewall, upload, HTTPS).

Na VPS (Ubuntu), a partir da pasta do projeto:

```sh
sudo bash deploy/install-vps.sh --port 8080
```

Na Google Cloud, libere a porta na VPC, por exemplo:

```sh
gcloud compute firewall-rules create allow-fleet-8080 --allow tcp:8080 \
  --source-ranges 0.0.0.0/0 --target-tags http-server
```

Acesse `http://IP_DA_VM:8080/` (painel) e `http://IP_DA_VM:8080/motorista.html`.

## Atualizar uma instalação existente

Faça backup do banco e aplique a migração da tabela de inspeções, se ainda não existir:

```sh
mysql -u fleet_app -p fleet < migrations/001_create_inspections.sql
mysql -u fleet_app -p fleet < migrations/002_features.sql
mysql -u fleet_app -p fleet < migrations/003_trip_route_info.sql
mysql -u fleet_app -p fleet < migrations/004_routes_details.sql
mysql -u fleet_app -p fleet < migrations/005_routes_schedule.sql
mysql -u fleet_app -p fleet < migrations/006_driver_status.sql
mysql -u fleet_app -p fleet < migrations/007_profile_photo.sql
mysql -u fleet_app -p fleet < migrations/008_driver_activity.sql
mysql -u fleet_app -p fleet < migrations/009_routes_optional_driver_suspend.sql
mysql -u fleet_app -p fleet < migrations/010_driver_activity_route.sql
mysql -u fleet_app -p fleet < migrations/011_route_month.sql
mysql -u fleet_app -p fleet < migrations/012_occurrence_resolution_notes.sql
mysql -u fleet_app -p fleet < migrations/013_route_days.sql
```

As treze migrações são idempotentes e podem ser reaplicadas. A `002` adiciona as
tabelas `occurrences`, `occurrence_media`, `fines` e `routes`; a `003` adiciona em `trips` as colunas
opcionais `route_distance_km`, `departure_time` e `return_time`; a `004` adiciona em `routes` as colunas
opcionais `route_path`, `departure_time` e `return_time`; a `005` adiciona em `routes`
`total_distance_km`, `planned_departure_at` e `planned_return_at` (percurso total em km e data/hora
previstas de saída e retorno); a `006` adiciona `users.activity_status` (padrão `ATIVO`) e a tabela
`driver_status_history` com motivo, período, observações e autor de cada alteração de status; a `007`
adiciona `users.avatar_path` (foto de perfil, armazenada em `public/uploads/avatars`); a `008` ajusta
`users.activity_status` para as cinco opções de status da conta (convertendo antigo “Em atividade” em
Ativo), passa `driver_status_history.start_date/end_date` para `DATETIME` e adiciona
`users.assigned_vehicle_id`/`assigned_at` (vínculo do motorista ao veículo sem rota); a `009` permite
`routes.driver_id` nulo (rota sem motorista) e adiciona o status `SUSPENDED` ao enum de status das rotas; a `010` adiciona em `users` `activity_route_id` (rota criada escolhida na atividade), `activity_departure_at` (saída) e `activity_return_at` (previsão de retorno); a `011` adiciona em `routes` `route_month` (mês inteiro no formato AAAA-MM); a `012` adiciona em `occurrences` `resolution_notes` (observações obrigatórias da resolução); a `013` adiciona em `routes` `route_days` (dias marcados no calendário da rota em JSON). Publique PHP, HTML e a pasta `assets`
juntos, garanta que `public/uploads` seja gravável pelo Apache (ex.: `chown www-data` / `chmod 775`)
e atualize a página que estiver aberta. Em instalações Docker, o `deploy/install-vps.sh` já ajusta a
permissão e o `deploy/Dockerfile` eleva os limites de upload (`deploy/uploads.ini`). Os índices
extras do `schema.sql` valem para novas instalações; o upload aceita até 4 arquivos por ocorrência
(foto 8 MB, vídeo 30 MB; `post_max_size` 40 MB).

## Testes

```sh
php tests/unit.php
node tests/integration.mjs
```

- `unit.php`: JWT (assinatura, expiração, algoritmo, payload) e lista de inspeção.
- `integration.mjs`: requer MySQL/MariaDB de teste e Node 18+; cria um banco temporário
  `fleet_test_*`, sobe dois servidores PHP e cobre login, revogação de token, permissões, JSON
  inválido, concorrência de check-in, checklists, manutenção, inspeções, revisão vencida e relatórios.
  Variáveis opcionais: `TEST_DB_HOST`, `TEST_DB_PORT`, `TEST_DB_USER`, `TEST_DB_PASSWORD`, `PHP_BIN`,
  `PHP_EXTENSION_DIR`.
- A interface foi validada com servidor de API simulado em Chrome headless (login, filtros, modais,
  relatórios, inspeção, checklist e cadastro), sem erros de console.

## Boas práticas de segurança já aplicadas

- Senhas com bcrypt (custo 12) e rehash automático; e-mail normalizado; validação de tamanhos.
- JWT HS256 com validação de algoritmo, emissor de expiração inteira, papel permitido e verificação
  do usuário no banco a cada requisição (token revogado ao inativar a conta).
- Limite de tentativas de login (arquivo temporário por IP + e-mail, 5 falhas em 10 min → HTTP 429).
- Transações com `SELECT ... FOR UPDATE` em check-in, checklists, inspeção e transições de estado.
- Cabeçalhos de segurança na API (`nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `no-store`),
  erros internos sem vazamento de detalhes e validação de entrada em todos os cadastros.
- Segredos fora do repositório: `config/config.php` e `deploy/.env` são ignorados pelo `.gitignore`
  (assim como `.env*`, chaves privadas `*.pem/*.key/*.p12/*.pfx`, `id_rsa*`/`id_ed25519*`,
  `.htpasswd` e uploads de `public/uploads`). `config/config.example.php` e `config/config.template.php`
  contêm apenas marcadores; o instalador gera senhas e `jwt_secret` aleatórios na VPS.

## Próximas melhorias sugeridas

- Testes automatizados de UI (ex.: Playwright) e pipeline CI executando unit/integration.
- Alertas de emergência/panne usando a tabela `alerts` já existente e notificações em tempo real.
- Refresh token persistido/rotativo e logout no servidor (hoje o JWT é stateless).
- Paginação e exportação no servidor para grandes volumes de relatórios.
- Detecção de movimento também por geocerca/rotas planejadas e retenção automática de mídias antigas.
- Tela para o próprio administrador alterar a própria senha e demais dados do perfil.
