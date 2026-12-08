# syntax=docker/dockerfile:1.7
#
# Peoplevate web — React 19 + Vite SPA.
#
# Multi-stage build:
#   stage deps  : installs web dependencies (pnpm workspace member)
#   stage build : compiles TS + bundles static assets with Vite (dist/)
#   stage dev   : Vite dev server used by docker-compose.dev.yml
#   stage web   : unprivileged Nginx serving the static build and proxying /api
#
# Build context must be the monorepo root so pnpm can resolve the workspace.

# ----------------------------------------------------------------- deps ------
FROM node:24.19.0-alpine AS deps
RUN corepack enable && corepack prepare pnpm@11.21.0 --activate
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
WORKDIR /workspace

COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/eslint-config packages/eslint-config
COPY packages/vitest-config packages/vitest-config
COPY packages/tsconfig packages/tsconfig
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --store-dir /pnpm/store --filter @peoplevate/web... --frozen-lockfile

# ---------------------------------------------------------------- build ------
FROM deps AS build
WORKDIR /workspace
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/contracts/tsconfig.json packages/contracts/tsconfig.json
COPY packages/contracts/tsconfig.build.json packages/contracts/tsconfig.build.json
COPY packages/contracts/src packages/contracts/src
COPY apps/web/tsconfig.json apps/web/tsconfig.json
COPY apps/web/index.html apps/web/index.html
COPY apps/web/vite.config.ts apps/web/vite.config.ts
COPY apps/web/public apps/web/public
COPY apps/web/src apps/web/src

# Real API mode: the SPA must talk to the API at the same origin. Because
# Nginx proxies /api to the API service, VITE_API_BASE stays empty (same
# origin). Source maps are disabled in production unless explicitly requested.
#
# VITE_BASE_PATH is deliberately NOT exposed here: the bundled nginx config
# serves the build from `/` with no sub-path mapping, so a non-`/` base would
# point every asset at a location the container cannot answer. Sub-path hosting
# (e.g. GitHub Pages project sites) builds the static assets directly instead.
ARG VITE_USE_MOCK=false
ARG VITE_API_BASE=
ARG VITE_SOURCEMAP=false
ENV VITE_USE_MOCK=${VITE_USE_MOCK}
ENV VITE_API_BASE=${VITE_API_BASE}
ENV VITE_SOURCEMAP=${VITE_SOURCEMAP}

# Shared contracts resolve through their compiled dist/, so build them first.
RUN pnpm --filter @peoplevate/contracts build
RUN pnpm --filter @peoplevate/web build

# ----------------------------------------------------------------- dev -------
# Used by docker-compose.dev.yml with the repository bind-mounted at
# /workspace. Vite must listen on all interfaces so the host can reach it.
# The binary is invoked directly (not through pnpm) so pnpm's dependency-status
# check cannot try to purge the anonymous node_modules volume at startup.
FROM deps AS dev
WORKDIR /workspace
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/contracts/tsconfig.json packages/contracts/tsconfig.json
COPY packages/contracts/tsconfig.build.json packages/contracts/tsconfig.build.json
COPY packages/contracts/src packages/contracts/src
COPY apps/web/tsconfig.json apps/web/tsconfig.json
COPY apps/web/index.html apps/web/index.html
COPY apps/web/vite.config.ts apps/web/vite.config.ts
COPY apps/web/public apps/web/public
COPY apps/web/src apps/web/src
RUN pnpm --filter @peoplevate/contracts build
WORKDIR /workspace/apps/web
EXPOSE 5173
CMD ["./node_modules/.bin/vite", "--host", "0.0.0.0", "--port", "5173"]

# ----------------------------------------------------------------- web -------
# Unprivileged Nginx: runs as UID 101 and listens on 8080, so the container
# never needs root or a privileged port. The base image already sets
# `USER 101` and `STOPSIGNAL SIGQUIT` (graceful shutdown on `docker stop`).
FROM nginxinc/nginx-unprivileged:1.31-alpine AS web

# Security patch the pinned base image does not include yet: Alpine 3.24 ships
# brotli-libs 1.2.0-r1, which the release image scan reports as CRITICAL
# (CVE-2026-111497), while 1.2.1-r0 is already published for the same Alpine
# release. Upgrade that package only, so the rest of the base image keeps the
# versions it was tested with. The base image runs as UID 101, so apk needs
# root; the stage returns to 101 afterwards.
USER root
RUN apk upgrade --no-cache brotli-libs
USER 101

# Deploy-time settings, baked in as defaults so the published image works
# out of the box and can still be overridden with `docker run -e` / Compose
# `environment:`. The entrypoint envsubst's the template before nginx starts.
ENV API_UPSTREAM=backend:4000
# Must stay above the API's MAX_FILE_SIZE_MB (default 25 MB): nginx would
# otherwise reject document uploads with 413 before the API sees them.
ENV NGINX_CLIENT_MAX_BODY_SIZE=32m
# Docker's embedded DNS. Override when the container runs outside Compose.
ENV NGINX_RESOLVER=127.0.0.11
# Restrict envsubst to the names above. Without this filter the entrypoint
# would substitute every environment variable it finds (e.g. HOSTNAME) and
# leave nginx's own $variables in the template untouched by accident rather
# than by design.
ENV NGINX_ENVSUBST_FILTER='^(API_UPSTREAM|NGINX_CLIENT_MAX_BODY_SIZE|NGINX_RESOLVER)$'

# Build context is the monorepo root, so the file paths are fully qualified.
# nginx.conf.template -> /etc/nginx/conf.d/default.conf via
# /docker-entrypoint.d/20-envsubst-on-templates.sh.
COPY apps/web/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY apps/web/nginx-security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /workspace/apps/web/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
