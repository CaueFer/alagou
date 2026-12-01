# Deploy na VPS (Docker)

Tudo roda numa VPS com `docker-compose.prod.yml`. Só o Caddy publica portas (80 e 443); o resto fica na
rede interna do Docker e é alcançado pelo nome do serviço.

```
Internet ──► VPS :80/:443 ──(ports: do Docker)──► web (Caddy: HTTPS automático + proxy + arquivos do React)
                                                   ├─ DOMAIN/api/*, /uploads/photos/* ──► api:8080 (Spring Boot)
                                                   ├─ DOMAIN/*                          ──► build do React (/srv)
                                                   ├─ sonar.DOMAIN                      ──► sonarqube:9000
                                                   └─ grafana.DOMAIN                    ──► grafana:3000
api ──► db:5432 (PostGIS)        api ──logs──► loki:3100 ◄── grafana
sonarqube ──► sonar-db:5432
```

| Serviço | Imagem / build | Porta | Acesso | Volumes |
|---|---|---|---|---|
| `web` | `app/Dockerfile` (build Vite + Caddy 2) | **80, 443 públicas** | https://DOMAIN | `caddy_data` (certificados), `caddy_config` |
| `api` | `api/Dockerfile` (Maven + JRE 21) | 8080 interna | via Caddy em `/api` | `alagou_uploads` (fotos) |
| `db` | `postgis/postgis:16-3.4` | 5432 interna | só a API | `alagou_db_data` |
| `sonarqube` | `sonarqube:26.10.0.133078-community` | 9000 interna | https://sonar.DOMAIN | `sonar_data`, `sonar_extensions`, `sonar_logs` |
| `sonar-db` | `postgres:17-alpine` | 5432 interna | só o SonarQube | `sonar_db_data` |
| `loki` | `grafana/loki:3.7.10` | 3100 interna | só a API e o Grafana | `loki_data` (30 dias) |
| `grafana` | `grafana/grafana:13.2.6` | 3000 interna | https://grafana.DOMAIN | `grafana_data` |

Endereço atual: https://185-174-254-38.sslip.io. O sslip.io resolve o nome para o IP da VPS, então não é
preciso comprar domínio. O app precisa de HTTPS (`crypto.randomUUID` e geolocalização), por isso o acesso
direto pelo IP não funciona.

## Arquivos de configuração

| Arquivo | O que configura |
|---|---|
| `docker-compose.prod.yml` | todos os serviços, portas, volumes e limites de memória |
| `app/Caddyfile` | domínios, HTTPS e roteamento do proxy |
| `deploy/env.prod.example` | **modelo do `.env` de produção** (o `.env` real tem senhas e fica fora do git) |
| `deploy/auto-update.sh` | deploy automático a partir da `main`, com rollback |
| `deploy/install-docker.sh` | instalação do Docker numa VPS nova |
| `deploy/sonar-setup.sh` | configuração inicial do SonarQube e dos secrets do GitHub |
| `deploy/loki/loki-config.yaml` | Loki (armazenamento local, retenção de 30 dias) |
| `deploy/grafana/provisioning/datasources/` | datasource Loki do Grafana |
| `deploy/grafana/provisioning/dashboards/` | dashboard **Alagou API** (editar o JSON e reiniciar o Grafana) |
| `.github/workflows/ci.yml` (na `main`) | testes, cobertura, análise no SonarQube e comentário com links nos PRs |

## Subir numa VPS nova

```bash
git clone https://github.com/CaueFer/alagou.git ~/alagou && cd ~/alagou
git switch deploy/vps
sudo bash deploy/install-docker.sh
cp deploy/env.prod.example .env      # preencher DOMAIN e as senhas
docker compose -f docker-compose.prod.yml up -d --build
bash deploy/sonar-setup.sh           # senha do admin do Sonar, usuário do CI e secrets do GitHub
( crontab -l 2>/dev/null; echo "*/5 * * * * $HOME/alagou/deploy/auto-update.sh >> $HOME/alagou-deploy.log 2>&1" ) | crontab -
```

## Atualização automática

`deploy/auto-update.sh` roda pelo cron a cada 5 minutos. Quando a `main` do GitHub tem commits novos, ele:

1. reaplica os commits da branch `deploy/vps` em cima da `main` (`git rebase`);
2. faz o build e sobe os containers;
3. confere `/api/health` e a página inicial passando pelo Caddy;
4. se o rebase, o build ou a checagem falharem, volta para o commit anterior e sobe a versão que estava funcionando.

O histórico fica em `~/alagou-deploy.log`. Para forçar um deploy sem commit novo: `deploy/auto-update.sh --force`.

```
*/5 * * * * /home/caue/alagou/deploy/auto-update.sh >> /home/caue/alagou-deploy.log 2>&1
```

Ao fazer merge da `deploy/vps` (ou de branches criadas a partir dela) na `main`, use **merge commit, não
squash**: com squash, o rebase do cron conflita e a VPS para de se atualizar.

## SonarQube e CI

* https://sonar.DOMAIN, leitura pública. Usuário `admin` com a senha `SONAR_ADMIN_PASSWORD` do `.env`.
* O CI usa o usuário `github-ci` (só análise e criação de projeto). Configuração no GitHub, criada por
  `deploy/sonar-setup.sh`:
  * secret `SONAR_TOKEN`: token do `github-ci`;
  * variáveis `SONAR_HOST_URL`, `APP_URL` e `GRAFANA_URL`: links usados na análise e no resumo da pipeline.
* A `main` é analisada no projeto `alagou`; cada PR, em `alagou-pr-<n>` (a edição Community não analisa branches).

## Logs (Loki + Grafana)

* A API roda com o perfil Spring `loki` e envia os logs para o serviço `loki` (o compose força
  `SPRING_PROFILES_ACTIVE=loki` e `LOKI_URL`).
* Consulta em https://grafana.DOMAIN, usuário `admin` e senha `GRAFANA_ADMIN_PASSWORD` do `.env`. O
  dashboard **Alagou API** mostra volume por nível, erros, execuções dos agendadores e falhas das fontes
  externas; no Explore, `{app="alagou-api"}` lista os logs e o `traceId` de cada linha abre as demais
  linhas da mesma requisição.

## Comandos úteis

* Estado dos containers: `docker compose -f docker-compose.prod.yml ps`
* Logs de um serviço: `docker compose -f docker-compose.prod.yml logs -f api`
* Promover ADMIN: `docker compose -f docker-compose.prod.yml exec db sh -c 'psql -U $POSTGRES_USER -d alagou'`
  e depois `UPDATE usuario SET role = 'ADMIN' WHERE email = '...';`
* Trocar a senha do Grafana: `docker compose -f docker-compose.prod.yml exec grafana grafana cli admin reset-admin-password <senha>`
