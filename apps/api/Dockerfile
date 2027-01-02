# syntax=docker/dockerfile:1.7
#
# Peoplevate API — Express 5 + Prisma 7 REST API.
#
# Multi-stage build:
#   stage base      : node 24.24.0 + pnpm 11.29.2 (build tooling only)
#   stage build     : installs workspace deps, builds contracts, generates the
#                     Prisma client, typechecks TypeScript (no emit)
#   stage deps      : per-package production dependency tree (unpruned)
#   stage prod-deps : `deps` pruned of the Prisma CLI/Studio closure and dev tooling
#   stage node-slim : node without npm, the shared base of the published images
#   stage tools     : lean one-shot `prisma migrate deploy` image
#   stage dev       : build-stage image used by docker-compose.dev.yml (source is
#                     bind-mounted, hot reload via tsx watch)
#   stage runtime   : lean production image (no npm, no dev tooling, non-root,
#                     healthcheck)
#
# Why the runtime does not carry `prisma`: schema migrations run in the separate
# `tools` stage (Compose `migrate` service) before the backend starts. This keeps
# the Prisma CLI, its Studio UI dependencies and TypeScript out of the image.
#
# Why the runtime still runs TypeScript through `tsx`: the generated Prisma
# client uses extensionless relative imports, which Node's native ESM loader
# cannot resolve. `tsx` is therefore a production dependency (see package.json).
#
# The API is a pnpm workspace member (@peoplevate/api). Build context must be
# the monorepo root so `pnpm install --filter` can resolve the workspace.

# ---------------------------------------------------------------- base -------
FROM node:24.24.0-alpine AS base
# corepack enables pnpm without a global install (pin to the repo's packageManager).
RUN corepack enable && corepack prepare pnpm@11.29.2 --activate
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
WORKDIR /workspace

# --------------------------------------------------------------- build -------
FROM base AS build
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/contracts/tsconfig.json packages/contracts/tsconfig.json
COPY packages/contracts/tsconfig.build.json packages/contracts/tsconfig.build.json
COPY packages/contracts/src packages/contracts/src
COPY packages/eslint-config packages/eslint-config
COPY packages/vitest-config packages/vitest-config
COPY packages/tsconfig packages/tsconfig
COPY apps/api/prisma apps/api/prisma
COPY apps/api/tsconfig.json apps/api/tsconfig.json
COPY apps/api/src apps/api/src
# `...` pulls in the workspace dependencies (contracts, tsconfig, ...).
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --store-dir /pnpm/store --filter @peoplevate/api... --frozen-lockfile
# Shared contracts first: the API build must not depend on a stale dist/.
RUN pnpm --filter @peoplevate/contracts build
# Generate the Prisma client into apps/api/generated, then typecheck the source.
RUN pnpm --filter @peoplevate/api exec prisma generate
RUN pnpm --filter @peoplevate/api build

# ----------------------------------------------------------------- deps -------
# Build a self-contained production tree for the API package only. A plain
# `pnpm install --prod` in this workspace also installs the other workspace
# projects' dev closure (vite, vitest, eslint, jsdom, ...), which neither image
# needs. `pnpm deploy` produces just @peoplevate/api's closure.
FROM base AS deps
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/eslint-config/package.json packages/eslint-config/package.json
COPY packages/vitest-config/package.json packages/vitest-config/package.json
COPY packages/tsconfig/package.json packages/tsconfig/package.json
# Schema is present so @prisma/client's install script can finish cleanly; the
# generated client itself is copied from the build stage.
COPY apps/api/prisma apps/api/prisma
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm --filter @peoplevate/api deploy --prod --legacy \
      --store-dir /pnpm/store /deploy

# ----------------------------------------------------------- prod-deps -------
# `prisma` is an explicit dependency of @peoplevate/api so that the `--prod`
# deploy in `deps` contains the Prisma CLI closure the `tools` (migrate) image
# needs — the CLI peer of `@prisma/client` is optional and would otherwise be
# omitted. The runtime only needs the client runtime, the pg adapter and the
# application's own dependencies, so prune that closure back out here (the
# unpruned `deps` stage is kept for the migration image).
FROM deps AS prod-deps
RUN cd /deploy/node_modules/.pnpm \
  && rm -rf prisma@* @prisma+studio-core@* @prisma+dev@* @prisma+engines@* \
    @prisma+engines-version@* @prisma+fetch-engine@* @prisma+streams-local@* \
    @prisma+config@* @prisma+get-platform@* @prisma+query-plan-executor@* \
    @prisma+debug@7.2.0 @electric-sql+* effect@* typescript@* @babel+* \
    react@* react-dom@* @radix-ui+* @visx+* d3-* elkjs@* remeda@* valibot@* \
    magicast@* c12@* jiti@* csstype@* lodash@* fast-check@* ajv@8* \
    @types+* mysql2@* postgres@* named-placeholders@* aws-ssl-profiles@*

# ----------------------------------------------------------- node-slim ------
# Shared base for the two published images (`tools`, `runtime`). Neither ever
# runs npm: the build stages use pnpm, the migration is `node` plus the Prisma
# CLI already in node_modules, and the runtime is `node` plus tsx. npm is
# therefore dead weight — 18 MB, and it carries its own dependency tree,
# including `tar` 7.5.16 (CVE-2026-59873), which the release image scan reports
# as CRITICAL even though nothing in these images can reach it. Deleting npm
# removes that surface rather than waiting for an npm rebuild in the base image.
FROM node:24.24.0-alpine AS node-slim
RUN rm -rf /usr/local/lib/node_modules/npm \
  /usr/local/bin/npm /usr/local/bin/npx

# --------------------------------------------------------------- tools -------
# Lean one-shot migration image (Compose `migrate` service). It keeps the Prisma
# CLI (and its engines) but none of the lint/test/dev tooling. The API runtime
# image never includes this stage.
FROM node-slim AS tools
ENV NODE_ENV=production
WORKDIR /workspace/apps/api
# Unpruned production closure: includes the `prisma` CLI and its engines.
COPY --from=deps /deploy/node_modules ./node_modules
# `prisma.config.ts` loads ./src/config/load-env.js to resolve DATABASE_URL.
COPY --from=build /workspace/apps/api/src ./src
COPY apps/api/prisma ./prisma
COPY apps/api/prisma.config.ts ./prisma.config.ts
COPY apps/api/package.json ./package.json
# pnpm links the CLI as a peer inside @prisma/client; expose it at the package
# root so it can be invoked directly (no pnpm in this image).
RUN p=$(ls -d node_modules/.pnpm/prisma@*/node_modules/prisma) \
  && ln -s "${p#node_modules/}" node_modules/prisma
# Non-root like the runtime image: the migration is a short-lived job that only
# needs read access to the schema/migrations and network access to Postgres.
USER node
CMD ["sh", "-c", "node node_modules/prisma/build/index.js migrate deploy"]

# ----------------------------------------------------------------- dev -------
# Used by docker-compose.dev.yml with the repository bind-mounted at
# /workspace. The image only has to provide node_modules, the generated Prisma
# client and the built contracts; source comes from the host.
FROM build AS dev
ENV NODE_ENV=development
WORKDIR /workspace/apps/api
EXPOSE 4000
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && ./node_modules/.bin/tsx watch src/index.ts"]

# ------------------------------------------------------------ runtime --------
# Deliberately not `FROM base`: the runtime must not carry corepack/pnpm.
FROM node-slim AS runtime
ENV NODE_ENV=production
WORKDIR /workspace

# Production-only dependency tree (pruned of Prisma CLI/Studio, TypeScript and
# the workspace's dev tooling). No root node_modules is needed: Node resolves
# every runtime import from apps/api/node_modules.
COPY --from=prod-deps /deploy/node_modules ./apps/api/node_modules

# Application source (run via `tsx`, tests excluded by .dockerignore) and the
# generated Prisma client.
COPY --from=build /workspace/apps/api/src ./apps/api/src
COPY --from=build /workspace/apps/api/generated ./apps/api/generated
# `imports` map ("#prisma") and package metadata are read at runtime.
COPY apps/api/package.json ./apps/api/package.json

WORKDIR /workspace/apps/api

# Writable directories for uploaded documents and file logs. No VOLUME here:
# Compose declares the named volumes, so plain Docker runs do not get anonymous
# volumes that silently lose data.
RUN mkdir -p uploads logs \
  && addgroup -S app && adduser -S app -G app \
  && chown -R app:app uploads logs

# Non-root user for least privilege (security best practice).
USER app

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:4000/health | grep -q '"status":"ok"' || exit 1

# Schema migrations are applied by the one-shot `migrate` service before this
# container starts, so the runtime only launches the server. `exec` makes tsx
# PID 1 instead of a shell that would swallow SIGTERM, so `docker stop` reaches
# the handler in src/index.ts and the 10s graceful drain actually runs.
CMD ["sh", "-c", "exec ./node_modules/.bin/tsx src/index.ts"]
