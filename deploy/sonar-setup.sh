#!/usr/bin/env bash
# Configura o SonarQube recém-criado na VPS e liga o CI do GitHub a ele. Rodar uma vez, depois do
# primeiro "docker compose -f docker-compose.prod.yml up -d" (o SonarQube leva alguns minutos para subir):
#   bash deploy/sonar-setup.sh
#
# O que faz:
#   1. troca a senha padrão admin/admin pela SONAR_ADMIN_PASSWORD do .env;
#   2. libera a leitura sem login (os links da pipeline abrem para qualquer pessoa);
#   3. cria o usuário github-ci, só com permissão de análise e de criar projeto;
#   4. gera o token dele e grava no GitHub o secret SONAR_TOKEN e as variáveis SONAR_HOST_URL,
#      APP_URL e GRAFANA_URL usadas pelo workflow de CI (precisa do gh autenticado com escopo repo).
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
GITHUB_REPO="${GITHUB_REPO:-CaueFer/alagou}"

env_value() { grep -E "^$1=" "$REPO_DIR/.env" | cut -d= -f2- | tr -d "'\""; }

DOMAIN="$(env_value DOMAIN)"
ADMIN_PASSWORD="$(env_value SONAR_ADMIN_PASSWORD)"
HOST="https://sonar.$DOMAIN"
[ -n "$DOMAIN" ] && [ -n "$ADMIN_PASSWORD" ] || { echo "defina DOMAIN e SONAR_ADMIN_PASSWORD no .env"; exit 1; }

echo "Aguardando o SonarQube em $HOST"
until curl -fsS "$HOST/api/system/status" | grep -q '"status":"UP"'; do sleep 10; done

# 1. Senha do admin (só funciona enquanto ainda for a padrão)
if curl -fsS -u admin:admin "$HOST/api/authentication/validate" | grep -q '"valid":true'; then
  curl -fsS -u admin:admin -X POST "$HOST/api/users/change_password" \
    --data-urlencode login=admin --data-urlencode previousPassword=admin --data-urlencode "password=$ADMIN_PASSWORD"
  echo "senha do admin trocada"
fi
ADMIN=(-u "admin:$ADMIN_PASSWORD")

# 2. Leitura pública
curl -fsS "${ADMIN[@]}" -X POST "$HOST/api/settings/set" -d key=sonar.forceAuthentication -d value=false

# 3. Usuário do CI (a senha não é usada: o CI autentica com token)
if ! curl -fsS "${ADMIN[@]}" "$HOST/api/users/search?q=github-ci" | grep -q '"login":"github-ci"'; then
  CI_PASSWORD="$(openssl rand -base64 36 | tr -dc 'A-Za-z0-9' | head -c 28)-Aa1."
  curl -fsS -o /dev/null "${ADMIN[@]}" -X POST "$HOST/api/users/create" \
    -d login=github-ci -d 'name=GitHub Actions' --data-urlencode "password=$CI_PASSWORD"
  echo "usuário github-ci criado"
fi
for permission in scan provisioning; do
  curl -fsS "${ADMIN[@]}" -X POST "$HOST/api/permissions/add_user" -d login=github-ci -d permission=$permission
done

# 4. Token novo (revoga o anterior de mesmo nome) e configuração do GitHub
curl -fsS "${ADMIN[@]}" -X POST "$HOST/api/user_tokens/revoke" -d login=github-ci -d name=github-actions || true
TOKEN="$(curl -fsS "${ADMIN[@]}" -X POST "$HOST/api/user_tokens/generate" -d login=github-ci -d name=github-actions |
  python3 -I -c 'import json,sys; print(json.load(sys.stdin)["token"])')"
[ -n "$TOKEN" ] || { echo "falha ao gerar o token"; exit 1; }

printf '%s' "$TOKEN" | gh secret set SONAR_TOKEN --repo "$GITHUB_REPO"
gh variable set SONAR_HOST_URL --repo "$GITHUB_REPO" --body "$HOST"
gh variable set APP_URL --repo "$GITHUB_REPO" --body "https://$DOMAIN"
gh variable set GRAFANA_URL --repo "$GITHUB_REPO" --body "https://grafana.$DOMAIN"
echo "SonarQube configurado e GitHub atualizado ($GITHUB_REPO)"
