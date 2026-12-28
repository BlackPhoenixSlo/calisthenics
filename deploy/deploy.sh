#!/usr/bin/env bash
# Ship HEAD to a server with Docker and Traefik (file provider in /root/traefik-dynamic).
# Reads CALI_SSH, CALI_DOMAIN and CALI_TZ from data/deploy.env, which is not in git.
# Touches only /root/calisthenics, compose project calisthenics and its own Traefik file.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f data/deploy.env ] && . data/deploy.env
: "${CALI_SSH:?set it in data/deploy.env, e.g. root@host}" "${CALI_DOMAIN:?set it in data/deploy.env}" "${CALI_TZ:=UTC}"
[[ $CALI_DOMAIN =~ ^[a-z0-9.-]+$ && $CALI_TZ =~ ^[A-Za-z0-9/_+-]+$ ]] || { echo "CALI_DOMAIN or CALI_TZ looks wrong." >&2; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "Commit first: only committed files are shipped." >&2; exit 1; }
git archive HEAD | ssh "$CALI_SSH" "
  set -eu
  umask 077; mkdir -p /root/calisthenics; cd /root/calisthenics
  touch .env; sed -i '/^CALI_DOMAIN=/d; /^CALI_TZ=/d' .env
  printf 'CALI_DOMAIN=%s\nCALI_TZ=%s\n' '$CALI_DOMAIN' '$CALI_TZ' >> .env"'
  rm -rf src.new; mkdir src.new; tar -x -C src.new; rm -rf src; mv src.new src; chmod -R go+rX src
  nice -n 10 docker compose -p calisthenics --env-file .env -f src/deploy/docker-compose.yml up -d --build --wait
  sed "s/__DOMAIN__/'"$CALI_DOMAIN"'/" src/deploy/traefik.yml > /root/traefik-dynamic/.calisthenics.tmp
  chmod 644 /root/traefik-dynamic/.calisthenics.tmp
  mv /root/traefik-dynamic/.calisthenics.tmp /root/traefik-dynamic/calisthenics.yml'
