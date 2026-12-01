# Deploy na VPS (Docker)

Tudo roda em uma VPS com `docker-compose.prod.yml`: Postgres/PostGIS (`db`), API (`api`) e front com Caddy (`web`). Só as portas 80 e 443 ficam públicas, e o Caddy emite o certificado HTTPS sozinho.

* Endereço: https://185-174-254-38.sslip.io. O app precisa de HTTPS (`crypto.randomUUID` e geolocalização), por isso o acesso direto pelo IP não funciona.
* Configuração: `.env` na raiz, fora do git. Para usar um domínio próprio, troque `DOMAIN` e refaça o build.
* Docker em uma VPS nova: `sudo bash deploy/install-docker.sh`.
* Subir na mão: `docker compose -f docker-compose.prod.yml up -d --build`.
* Logs: `docker compose -f docker-compose.prod.yml logs -f api`.
* Fotos e banco ficam nos volumes `alagou_uploads` e `alagou_db_data`.
* SonarQube (análise do CI): https://sonar.185-174-254-38.sslip.io, serviços `sonarqube` e `sonar-db` com a senha `SONAR_DB_PASSWORD` do `.env`. A senha do `admin` fica em `SONAR_ADMIN_PASSWORD` no `.env`. O CI usa o usuário `github-ci`, cujo token está no secret `SONAR_TOKEN` do repositório.
* Logs: a API roda com o perfil `loki` e envia os logs para o serviço `loki` (Grafana Loki, retenção de 30 dias, sem porta pública). Consulta em https://grafana.185-174-254-38.sslip.io, usuário `admin` e senha `GRAFANA_ADMIN_PASSWORD` do `.env`; o datasource Loki já vem configurado e o `traceId` de cada linha abre as demais linhas da mesma requisição.
* Promover ADMIN: `docker compose -f docker-compose.prod.yml exec db sh -c 'psql -U $POSTGRES_USER -d alagou'` e depois `UPDATE usuario SET role = 'ADMIN' WHERE email = '...';`.

## Atualização automática

`deploy/auto-update.sh` roda pelo cron a cada 5 minutos. Quando a `main` do GitHub tem commits novos, ele:

1. reaplica os commits locais da branch de deploy em cima da `main` (`git rebase`);
2. faz o build e sobe os containers;
3. confere `/api/health` e a página inicial;
4. se o rebase, o build ou a checagem falharem, volta para o commit anterior e sobe a versão que estava funcionando.

O histórico fica em `~/alagou-deploy.log`.

```
*/5 * * * * /home/caue/alagou/deploy/auto-update.sh >> /home/caue/alagou-deploy.log 2>&1
```
