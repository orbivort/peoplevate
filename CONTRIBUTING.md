# Contributing to Peoplevate

Thanks for taking the time to contribute! Please read this document before opening issues or pull requests.

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [How to Contribute](#how-to-contribute)
- [Development Setup](#development-setup)
- [Project Conventions](#project-conventions)
- [Testing](#testing)
- [Commit Conventions](#commit-conventions)
- [Dependency Updates](#dependency-updates)
- [Release Process](#release-process)

## Code of Conduct

This project adheres to a [Code of Conduct](./CODE_OF_CONDUCT.md). By participating, you are expected to uphold this code.

## How to Contribute

### Reporting Bugs

- Search existing [issues](https://github.com/orbivort/peoplevate/issues) before opening a new one.
- Use the provided [issue templates](.github/ISSUE_TEMPLATE/).
- Provide a clear, minimal reproduction, expected vs. actual behavior, and environment details (OS, Node/pnpm versions).

### Requesting Features

- Open an issue describing the problem you want to solve, the proposed behavior, and why it matters.

### Submitting Changes

1. Fork the repository.
2. Create a feature branch: `git checkout -b feat/my-feature`.
3. Make your changes following the [project conventions](#project-conventions).
4. Ensure all checks pass: `pnpm run ci`.
5. Open a pull request targeting `main`.

## Development Setup

Prerequisites: Node.js `^24`, pnpm `^11`, and Docker (runs the development PostgreSQL container).
A locally installed PostgreSQL is not required.

```bash
pnpm install

# One root env for the API, web app, tests and Compose.
cp .env.example .env
#   required: DATABASE_URL, JWT_SECRET (>= 32), FIELD_ENCRYPTION_KEY (>= 32)
#   tests use TEST_DATABASE_URL (default peoplevate_test)

# Start the development database container, generate the Prisma client, apply
# pending migrations and run both dev servers. Idempotent — re-run it any time.
pnpm dev

# After editing prisma/schema.prisma, create a migration (interactive):
pnpm db:migrate
```

## Project Conventions

- **Monorepo:** pnpm workspaces. Use `pnpm --filter <package>` for package-scoped commands.
- **TypeScript strict + ESM.** Avoid `any`.
- **Backend ESM:** relative imports must include the `.js` extension.
- **Do not edit `apps/api/generated/prisma`** — change `prisma/schema.prisma` and run `pnpm db:generate`.
- **Formatting:** Prettier (see `.prettierrc`). Run `pnpm format:write` before committing.
- **Linting:** shared flat config. Unused variables are errors unless prefixed with `_`.
- **Architecture boundaries:** `apps/*` may depend on `packages/*`; `packages/*` must never import an app. Enforced by `eslint-plugin-boundaries` in `@peoplevate/eslint-config`. The repository map is in [`docs/architecture.md`](./docs/architecture.md) and the rationale in [`docs/adr/`](./docs/adr/).
- **Shared wire values:** roles, enum labels and API primitives live in `@peoplevate/contracts`; import them rather than re-declaring unions.

### Package manifest checklist

Every workspace manifest must declare:

- `private: true`, `engines.node`, `license`, `repository.directory`, and `type: "module"` for packages that ship JavaScript;
- `files`/`exports` for packages that expose code (deep imports stay out of the `exports` map);
- its versioning tier: released apps (`apps/api`, `apps/web`) and the root carry the release version; `apps/e2e`, `packages/*` are versionless internal tooling.
- **Naming:** `*Service`, `*Routes`; co-located `*.test.ts(x)`.
- **Database:** snake_case columns, camelCase relations, `_at` suffix on `DateTime`, soft deletes via `deleted_at`, UUID primary keys.
- **API:** base path `/api/<resource>`, health check at `/health`.

## Testing

Run tests before considering work done.

```bash
pnpm test                 # frontend + backend unit tests
pnpm test:coverage        # with coverage
pnpm test:integration     # backend integration tests (run `pnpm db:up` first)
pnpm test:integration:n8n # n8n endpoints only; uses the dedicated test database
pnpm test:typecheck       # type-check test files
```

Integration tests run against the dedicated test database resolved from
`INTEGRATION_DATABASE_URL` or `TEST_DATABASE_URL` (falling back to `DATABASE_URL`); the harness
refuses to use a database named `peoplevate`, applies migrations, and resets tables. The n8n
suite resets the test tables before each test and again before closing the connection. Run
`pnpm db:up` first.

- Keep tests co-located with the code they cover.
- Update or add tests for any behavior you change or add.

## Pull Request Guidelines

- Keep PRs focused on a single concern. Prefer small, reviewable changes.
- Ensure the PR description clearly explains the what and why, and references related issues.
- Make sure `pnpm run ci` passes (typecheck, test typecheck, lint, CSS lint, format check, coverage).
- Keep your branch up to date with `main`.

## Commit Conventions

We follow [Conventional Commits](https://www.conventionalcommits.org/):

- `feat: ...` — a new feature
- `fix: ...` — a bug fix
- `chore: ...` — maintenance/tooling
- `refactor: ...` — refactoring
- `test: ...` — test-only changes
- `docs: ...` — documentation changes
- `perf: ...` — performance improvements

Example: `feat(attendance): add clock-in/clock-out validation`

Commit messages drive releases: the release tooling derives the next SemVer
bump and the changelog from them. Mark breaking changes with `!` after the
type (e.g. `feat(api)!:`) or a `BREAKING CHANGE:` footer in the commit body.

## Dependency Updates

[Dependabot](https://docs.github.com/en/code-security/dependabot) keeps
dependencies current through [`.github/dependabot.yml`](./.github/dependabot.yml).
It opens pull requests on a weekly schedule for four ecosystems:

| Ecosystem        | Scope                                                                         |
| ---------------- | ----------------------------------------------------------------------------- |
| `npm` (pnpm)     | Root + all workspace packages, via the shared `pnpm-lock.yaml`                |
| `github-actions` | Workflows in `.github/workflows/` and composite actions in `.github/actions/` |
| `docker`         | Base images in `apps/api/Dockerfile` and `apps/web/Dockerfile`                |
| `docker-compose` | Service images in `docker-compose.yml` and `docker-compose.images.yml`        |

Conventions:

- Routine minor/patch updates are grouped into a single PR per ecosystem; major
  updates open individually so breaking changes get a dedicated review.
- The Node.js runtime (`node`/`node.js`, `typescript`, `npm`) is excluded from
  automated version updates because it must stay aligned with `engines.node`,
  `packageManager` and the `node:<version>-alpine` base images; `@types/node` is
  updated within the pinned major (`24.x`) only. Security updates for these
  packages still arrive on their own.
- Commits use Conventional-Commit prefixes (`chore(deps)`, `chore(deps-dev)`,
  `chore(ci)`, `chore(docker)`).
- A cooldown delays version updates so a freshly published release has time to
  be vetted — mirroring the `minimumReleaseAge` policy in
  `pnpm-workspace.yaml`. Security updates bypass the cooldown.
- Transitive fixes that Dependabot cannot express (e.g. a patched transitive
  version) are pinned with `overrides` in `pnpm-workspace.yaml`; see the
  comments there.

Dependabot **alerts** and **security updates** must be enabled under
_Settings → Code security_ for the security-update PRs to be created. Before
merging a dependency PR, run `pnpm run ci` and, when a container base image
changes, rebuild the affected image with `docker compose build`.

## Release Process

Releases are automated across three GitHub Actions workflows; maintainers
review a release pull request before anything is tagged or published.

### Release notes vocabulary

Describe Peoplevate as an **auditable HR system of record**. Do not claim employee-lifecycle
breadth, payroll, enterprise readiness or tamper-evident auditing; the current limits are stated in
the [README](./README.md).

### Phase 1 — Prepare (`Prepare Release` workflow)

Run **Prepare Release** (`release-prepare.yml`) via _Actions → Prepare Release
→ Run workflow_. Inputs:

- **bump** — `auto` (default) derives the bump from conventional commits since
  the last tag: breaking → `major`, `feat` → `minor`, `fix`/`perf` → `patch`.
  You can also force `major`, `minor`, or `patch`.
- **version** — an explicit version (e.g. `1.2.3`) that overrides **bump**.

The workflow:

1. Computes the next version and fails early if the tag already exists.
2. Bumps the `version` field in the release manifests — the root
   `package.json`, `apps/api/package.json`, and
   `apps/web/package.json` — kept in lockstep with the git tag. The
   other workspace packages (`@peoplevate/e2e`, `@peoplevate/eslint-config`,
   `@peoplevate/vitest-config`) are versionless internal tooling.
3. Updates `CHANGELOG.md` with a
   [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) section. An existing
   `## [Unreleased]` section is promoted in place to the new version, content
   preserved. Otherwise the section is generated from the conventional commits
   since the last tag (`feat` → Added, `fix` → Fixed, `refactor`/`perf` →
   Changed), or added blank when no commit maps to one of those types.
4. Pushes a `release/vX.Y.Z` branch and opens a **release pull request**
   titled `chore(release): vX.Y.Z` containing the changelog section.

### Required repo/org setup for release pull requests

The Prepare Release workflow opens its pull request with the default
`GITHUB_TOKEN`, which GitHub only allows to create pull requests while the
**Allow GitHub Actions to create and approve pull requests** setting is
enabled (_Settings → Actions → General_). When it is disabled the run fails
after pushing the `release/vX.Y.Z` branch with:

```text
pull request create failed: GraphQL: GitHub Actions is not permitted to
create or approve pull requests (createPullRequest)
```

Fix it with one of the following:

1. Enable **Allow GitHub Actions to create and approve pull requests** under
   _Settings → Actions → General_. For organization repositories the checkbox
   may be greyed out; an organization owner must then enable it at the
   organization level (_Organization settings → Actions → General_).
2. Add a `RELEASE_BOT_TOKEN` repository secret: a fine-grained personal access
   token with `Contents: read/write` and `Pull requests: write` on this
   repository. The workflow detects that the default token was rejected and
   retries with this secret automatically.

The workflow is safe to re-run: pushing the `release/vX.Y.Z` branch again is
idempotent, and an already-open release PR for the branch is detected and
reported instead of duplicated. Alternatively, open the pull request manually
from the pushed `release/vX.Y.Z` branch with the title `chore(release): vX.Y.Z`.

### Phase 2 — Review

Review the release PR like any other: check the version bump and the
changelog section, and make sure `pnpm run ci` passes. Note that CI may not run
automatically on the PR because the branch is pushed with the default
`GITHUB_TOKEN` (GitHub suppresses workflow runs it triggers itself); run the
checks locally or approve workflows from the Actions tab if prompted.

### Phase 3 — Publish (`Publish Release` + `Release` workflows)

Merging the release PR triggers **Publish Release** (`release-publish.yml`),
which verifies `package.json` and `CHANGELOG.md` match the release version,
tags `main` with an annotated `vX.Y.Z` tag, and dispatches the existing
**Release** (`release.yml`) workflow for the tag. That workflow first runs the
CI checks (`pnpm run ci`) against the tagged commit, then builds and publishes
three Docker images to GHCR — `backend`, `frontend` and the one-shot `migrate`
job — each with a signed provenance attestation and an SBOM. It then pulls the
published digests back, scans them for fixable CRITICAL vulnerabilities, and
signs those same digests keylessly with cosign only if every scan passed;
nothing is signed or released otherwise. Setting the `SKIP_IMAGE_SCAN`
repository variable to `true` skips both the scan and the signature for an
urgent fix. Finally it creates the GitHub Release with the reviewed changelog
section as its body. See
[docs/deployment.md](./docs/deployment.md#11-published-container-images) for
how operators consume them.

If that run fails, **Publish Release** can be re-run by hand: _Actions → Publish
Release → Run workflow_ takes the version to publish (e.g. `1.0.3` or `v1.0.3`).
Run it on `main` (or on the interrupted release commit); the metadata guard
rejects a version that `package.json`/`CHANGELOG.md` on that ref do not match.
Re-running the _failed run_ from the UI is not equivalent: it replays the
workflow file as it existed at that run's commit, so a fix pushed to `main`
afterwards only takes effect through a freshly started run.

### Manual fallback

Manually pushing a tag (`git tag vX.Y.Z && git push origin vX.Y.Z`) still
triggers the Release workflow. In that case the GitHub Release notes are
generated from conventional commits instead of the changelog file, so prefer
dispatching **Publish Release** (which tags with the reviewed metadata) and
treat a raw tag push as a last resort.

## Questions

If you're unsure about anything, open an issue or ask in your pull request.
