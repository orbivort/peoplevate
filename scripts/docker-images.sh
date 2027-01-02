#!/usr/bin/env sh
# Run docker compose against the published-image stack with the image tag
# derived from the root package.json version (`2.1.2` -> `v2.1.2`).
#
# The release workflow tags images with `vX.Y.Z` (the exact git release tag)
# and Publish Release verifies package.json matches that tag before tagging, so
# the package version is the single source of truth for what to pull.
#
# Usage:
#   sh scripts/docker-images.sh pull
#   sh scripts/docker-images.sh up -d
#   sh scripts/docker-images.sh ps
#   sh scripts/docker-images.sh --tag v2.0.0 pull   # explicit rollback / digest pin
#
# `--tag` accepts a release tag or `tag@sha256:<digest>` and overrides the
# derived value; normal deploys should omit it.
set -eu

ROOT_DIR="$(CDPATH= cd "$(dirname "$0")/.." && pwd)"
COMPOSE_FILE="${ROOT_DIR}/docker-compose.images.yml"
PACKAGE_JSON="${ROOT_DIR}/package.json"

derive_tag() {
  version="$(sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "${PACKAGE_JSON}" | head -n 1)"
  if ! printf '%s\n' "${version}" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$'; then
    echo "error: could not read a valid SemVer version from ${PACKAGE_JSON} (got '${version}')" >&2
    exit 1
  fi
  printf 'v%s\n' "${version}"
}

if [ "${1:-}" = "--print-tag" ]; then
  derive_tag
  exit 0
fi

TAG=""
if [ "${1:-}" = "--tag" ]; then
  if [ "$#" -lt 2 ] || [ -z "$2" ]; then
    echo "error: --tag requires a value (e.g. v2.0.0 or v2.0.0@sha256:<digest>)" >&2
    exit 2
  fi
  TAG="$2"
  shift 2
fi

if [ -z "${TAG}" ]; then
  TAG="$(derive_tag)"
fi

# Internal variable for docker-compose.images.yml; exported here so it cannot
# be set manually in .env and drift from package.json. Shell env wins over .env.
export PEOPLEVATE_IMAGE_TAG="${TAG}"
exec docker compose -f "${COMPOSE_FILE}" "$@"
