# ADR 0006 — release versioning tiers

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

The monorepo has seven workspace packages, but only two of them are shipped. Publishing one version
for everything would force meaningless releases of tooling, while giving every package its own
version would multiply tags and changelog entries for code that is only ever consumed from the same
commit.

## Decision

Two tiers:

- **Released artifacts** carry the product version in lockstep: the root `package.json`,
  `apps/api/package.json` and `apps/web/package.json` are bumped together and must always equal the
  git tag (`vX.Y.Z`).
- **Internal tooling** is versionless: `apps/e2e`, `packages/contracts`, `packages/eslint-config`,
  `packages/vitest-config` and `packages/tsconfig` declare no `version` field and are consumed
  through the `workspace:` protocol.

`.github/scripts/bump-version.mjs` owns the list of released manifests and is the single place that
bumps them; `.github/workflows/release-prepare.yml` calls it and the release PR body repeats the
same three paths. The Docker images are tagged from the git tag, not from a package version.

## Consequences

- A change to an internal package ships with whichever app release contains it; there is no
  independent semver range to reason about and no version skew between contracts and its consumers.
- Adding a package does not add a release surface. Promoting a package to the released tier is an
  explicit change to `bump-version.mjs`, the release PR body and this ADR.
- The root version exists for tooling that reads it (the web build injects it into the page title),
  so the three manifests are verified together rather than independently.
- Because internal packages are versionless, `pnpm` never tries to resolve them from a registry;
  a missing `workspace:` dependency fails at install time instead of silently pulling a published
  copy.
