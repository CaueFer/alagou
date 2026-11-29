#!/usr/bin/env bash
# Atualiza a VPS quando a main do GitHub recebe commits novos. Feito para rodar pelo cron:
#   */5 * * * * /home/caue/alagou/deploy/auto-update.sh >> /home/caue/alagou-deploy.log 2>&1
# Use --force para refazer o build e o deploy mesmo sem commits novos.
set -uo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BRANCH="deploy/vps"
COMPOSE=(docker compose -f docker-compose.prod.yml)
FORCE="${1:-}"

log() { echo "$(date -u +%FT%TZ) $*"; }

# Uma execução por vez: um build pode levar mais que o intervalo do cron.
exec 9>"$HOME/.alagou-auto-update.lock"
flock -n 9 || exit 0

cd "$REPO_DIR" || exit 1

if [ "$(git rev-parse --abbrev-ref HEAD)" != "$BRANCH" ]; then
  log "branch atual não é $BRANCH; nada feito"
  exit 1
fi
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  log "há alterações locais sem commit; nada feito"
  exit 1
fi
if ! git fetch -q origin main; then
  log "falha no git fetch"
  exit 1
fi
if git merge-base --is-ancestor origin/main HEAD && [ "$FORCE" != "--force" ]; then
  exit 0
fi

previous="$(git rev-parse HEAD)"
log "atualizando $(git rev-parse --short HEAD) com a main $(git rev-parse --short origin/main)"

if ! git rebase -q origin/main; then
  git rebase --abort
  log "conflito ao reaplicar os commits da VPS sobre a main; mantida a versão atual"
  exit 1
fi

deploy() {
  "${COMPOSE[@]}" up -d --build --remove-orphans
}

healthy() {
  local domain
  domain="$(grep -E '^DOMAIN=' .env | cut -d= -f2 | tr -d "'\"")"
  for _ in $(seq 1 40); do
    if curl -fsS -m 10 --resolve "$domain:443:127.0.0.1" "https://$domain/api/health" >/dev/null 2>&1 &&
      curl -fsS -m 10 --resolve "$domain:443:127.0.0.1" "https://$domain/" >/dev/null 2>&1; then
      return 0
    fi
    sleep 5
  done
  return 1
}

if deploy && healthy; then
  log "deploy ok em $(git rev-parse --short HEAD)"
  docker image prune -f >/dev/null
  exit 0
fi

log "deploy falhou; voltando para $(git rev-parse --short "$previous")"
git reset -q --hard "$previous"
if deploy && healthy; then
  log "versão anterior restaurada"
else
  log "ATENÇÃO: não foi possível restaurar a versão anterior"
fi
exit 1
