# Controle de Frota

Aplicação PHP com painel administrativo, área do motorista, viagens, checklists,
inspeções de manutenção e relatórios. Não utiliza Composer nem um processo de build.

## Interface e teste local

Os dois painéis compartilham `public/assets/ui.css` e `public/assets/ui.js`.
A interface inclui navegação lateral em telas grandes, busca por placa/marca/modelo,
filtro por situação, indicador de quilometragem até a revisão, modo escuro e controles
adaptados ao celular. Os diálogos permitem foco por teclado e fechamento por Escape.
Publique a pasta `public/assets` junto com as páginas HTML.

Para instalar em uma pasta de desenvolvimento no Ubuntu/WSL:

```bash
bash setup-wsl.sh
bash start-wsl.sh
```

O instalador configura PHP e MariaDB, cria um banco local separado e solicita a conta
de administrador. O painel fica em `http://localhost:8080`. O arquivo `dev-router.php`
atende as páginas e os assets no servidor de desenvolvimento do PHP.

## Requisitos e instalação

- PHP 8.1 ou superior com PDO MySQL.
- MySQL 8 ou MariaDB 10.11; testes desta revisão executados com PHP 8.2 e MariaDB 10.11.
- Apache com `mod_rewrite`, `mod_dir` e `AllowOverride All` no diretório público.

1. Importe `schema.sql` no banco: `mysql -u root -p < schema.sql`.
2. Copie `config/config.example.php` para `config/config.php` e preencha as credenciais
   de um usuário do banco com acesso ao banco `fleet`. O arquivo local é ignorado pelo Git.
   A porta opcional `db_port` tem padrão 3306.
3. Gere `jwt_secret` com `php -r "echo bin2hex(random_bytes(32)), PHP_EOL;"`.
4. Ajuste `apache/fleet.conf`: substitua `__SERVER_NAME__` e `__APP_DIR__`.
   O DocumentRoot deve apontar para `public/`.
5. Execute `php bin/create_admin.php` para criar o administrador.
6. Acesse `/` para administração/revisão e `/motorista.html` para o motorista.
7. Configure o cron: `* * * * * php /caminho/transporte/cron/tick.php`.

Use HTTPS na implantação. `bin/seed.php` cria uma conta com senha conhecida e serve
apenas para desenvolvimento. Não existe `install.sh` neste repositório.

## Atualizar uma instalação existente

Faça backup do banco. No banco usado pela aplicação, execute:

```sh
mysql -u fleet_app -p fleet < migrations/001_create_inspections.sql
```

A migração adiciona a tabela de inspeções ausente no esquema anterior, sem alterar
os registros existentes. `CREATE TABLE IF NOT EXISTS` permite reaplicá-la; se sua
instalação já possui uma tabela `inspections` criada manualmente, compare sua estrutura
com a migração antes da atualização, pois ela não modifica uma tabela existente.

Publique PHP e HTML da mesma revisão juntos: o servidor agora exige os 17 itens do
check-up, com valores `OK`, `NOK` ou `NA`, e o painel exige uma escolha para cada item.
Atualize a página se ela estava aberta durante a implantação.

Uma inspeção aprovada de manutenção não dispensa a revisão por quilometragem: se o
limite estiver vencido, o veículo passa para `AWAITING_REVISION`. A inspeção de revisão
aprovada atualiza o marco de quilometragem e libera o veículo.

## Testes

```sh
php tests/unit.php
node tests/integration.mjs
```

A integração requer Node.js 18+ e um servidor MySQL/MariaDB de teste. Configure
`TEST_DB_HOST`, `TEST_DB_PORT`, `TEST_DB_USER` e `TEST_DB_PASSWORD` quando necessário.
O usuário de teste precisa criar e excluir bancos. O teste cria um banco aleatório
`fleet_test_*`, uma cópia temporária da aplicação e dois servidores PHP locais;
ao terminar, encerra os servidores e remove apenas seus próprios dados temporários.
Não usa `config/config.php` nem o banco da aplicação.

`PHP_BIN` permite indicar o executável PHP. Para PHP portátil no Windows,
`PHP_EXTENSION_DIR` aponta para a pasta `ext` e habilita `pdo_mysql`.

Os testes cobrem tokens, revogação de acesso, permissões, requisições JSON inválidas,
check-ins concorrentes, ordem e validação de checklists, manutenção, inspeções,
reativação, revisão vencida e execução dos relatórios agregados.

## Próximas melhorias identificadas

- Validar de forma consistente e-mails, tamanhos de texto, placas e campos numéricos
  em todos os cadastros, incluindo edição de hodômetro durante viagens.
- Adicionar limitação de tentativas no login e política de renovação de sessão.
- Separar totais dos relatórios detalhados da listagem limitada a 200 registros;
  hoje os totais desses relatórios representam somente a lista retornada.
- Criar índices/constraints adicionais e uma migração de saneamento para possíveis
  viagens ativas e checklists duplicados já existentes antes desta revisão.
- Testar interface em dispositivos móveis e falhas de rede; consolidar mensagens
  de erro e retirar duplicação de HTML/JavaScript.

Esta revisão prioriza falhas confirmadas de autenticação, instalação e operação.
Os itens acima permanecem fora do conjunto de correções atual.
