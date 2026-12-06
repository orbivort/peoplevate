# syntax=docker/dockerfile:1.7
#
# Peoplevate API — Express 5 + Prisma 7 REST API.
#
# Multi-stage build:
#   stage base     : node 24.19.0 + pnpm 11.21.0
#   stage build    : installs workspace deps, builds contracts, generates the
#                    Prisma client, compiles TypeScript (tsc -> dist/)
#   stage dev      : build-stage image used by docker-compose.dev.yml (source is
#                    bind-mounted, hot reload via tsx watch)
#   stage runtime  : production image (source, non-root, healthcheck)
#
# Note: the `prisma` CLI lives in devDependencies but is required at runtime for
# `prisma migrate deploy` / `prisma generate`. We therefore ship the dependency
# tree from the build stage into the runtime image.
#
# The API is a pnpm workspace member (@peoplevate/api). Build context must be
# the monorepo root so `pnpm install --filter` can resolve the workspace.

# ---------------------------------------------------------------- base -------
FROM node:24.19.0-alpine AS base
# corepack enables pnpm without a global install (pin to the repo's packageManager).
RUN corepack enable && corepack prepare pnpm@11.21.0 --activate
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
# Generate the Prisma client into apps/api/generated, then compile TypeScript.
RUN pnpm --filter @peoplevate/api exec prisma generate
RUN pnpm --filter @peoplevate/api build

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
FROM base AS runtime
ENV NODE_ENV=production
WORKDIR /workspace

# Dependency tree from the build stage (includes the `prisma` CLI needed for
# `migrate deploy` alongside the production deps).
COPY --from=build /workspace/node_modules ./node_modules
COPY --from=build /workspace/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /workspace/packages/contracts/package.json ./packages/contracts/package.json
COPY --from=build /workspace/packages/contracts/dist ./packages/contracts/dist
COPY --from=build /workspace/packages/tsconfig ./packages/tsconfig
COPY --from=build /workspace/packages/eslint-config ./packages/eslint-config
COPY --from=build /workspace/packages/vitest-config ./packages/vitest-config

# Application source (run via `tsx`) and the generated Prisma client. The
# generated client is TypeScript with extensionless relative imports, which
# Node's native ESM loader cannot resolve; `tsx` transpiles and resolves them.
COPY --from=build /workspace/apps/api/src ./apps/api/src
COPY --from=build /workspace/apps/api/generated ./apps/api/generated
COPY --from=build /workspace/apps/api/package.json ./apps/api/package.json
# prisma.config.ts is required by the Prisma CLI (v7) to resolve DATABASE_URL.
COPY apps/api/prisma.config.ts ./apps/api/prisma.config.ts
COPY apps/api/prisma ./apps/api/prisma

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

# Run migrations, then start the API. The Prisma CLI and tsx binaries are
# invoked directly (not via `pnpm exec`) so pnpm's dependency-status check is
# skipped at startup.
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && ./node_modules/.bin/tsx src/index.ts"]
