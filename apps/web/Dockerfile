# syntax=docker/dockerfile:1.7
#
# Peoplevate web — React 19 + Vite SPA.
#
# Multi-stage build:
#   stage deps  : installs web dependencies (pnpm workspace member)
#   stage build : compiles TS + bundles static assets with Vite (dist/)
#   stage web   : minimal Nginx image serving the static build and proxying /api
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
RUN pnpm install --filter @peoplevate/web... --frozen-lockfile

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
ARG VITE_USE_MOCK=false
ENV VITE_USE_MOCK=${VITE_USE_MOCK}

# Shared contracts resolve through their compiled dist/, so build them first.
RUN pnpm --filter @peoplevate/contracts build
RUN pnpm --filter @peoplevate/web build

# ----------------------------------------------------------------- web -------
FROM nginx:1.29-alpine AS web
# Remove the demo page shipped by the nginx base image.
RUN rm -f /etc/nginx/conf.d/default.conf
# Build context is the monorepo root, so the nginx.conf path is fully qualified.
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/apps/web/dist /usr/share/nginx/html

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/healthz || exit 1
