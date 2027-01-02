#!/usr/bin/env sh
# Take a pre-migration database backup of the running Compose stack.
#
# Usage:
#   pnpm db:backup                                      # source-build stack
#   COMPOSE_FILE=docker-compose.images.yml pnpm db:backup
#
# The dump runs inside the `db` container, which already carries the POSTGRES_*
# credentials, so nothing from `.env` is parsed by this script.
set -eu

COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.yml}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"

# The published-image Compose file requires an image tag even for `exec db`;
# derive it from package.json the same way scripts/docker-images.sh does.
if [ "${COMPOSE_FILE}" = "docker-compose.images.yml" ] && [ -z "${PEOPLEVATE_IMAGE_TAG:-}" ]; then
  SCRIPT_DIR="$(CDPATH= cd "$(dirname "$0")" && pwd)"
  PEOPLEVATE_IMAGE_TAG="$(sh "${SCRIPT_DIR}/docker-images.sh" --print-tag)"
  export PEOPLEVATE_IMAGE_TAG
fi
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="${BACKUP_DIR}/peoplevate-${STAMP}.sql"

mkdir -p "$BACKUP_DIR"

docker compose -f "$COMPOSE_FILE" exec -T db \
  sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$OUT"

echo "Backup written to $OUT"
