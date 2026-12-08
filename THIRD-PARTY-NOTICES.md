# Third-Party Notices

Peoplevate is licensed under the Apache License 2.0 (see [LICENSE](./LICENSE)). The tables below
cover what ships in the builds and what the runtime and container images require; versions match
`pnpm-lock.yaml`, `package.json` and the pinned image tags.

Build- and test-only libraries (TypeScript, ESLint, Vitest, Playwright, Prettier and their
plugins) are not part of any distributed artifact and are therefore omitted.

## Runtime and infrastructure

| Component            | Version     | License            | Copyright                                                                        |
| -------------------- | ----------- | ------------------ | -------------------------------------------------------------------------------- |
| Node.js              | 24.19.0     | MIT                | Node.js contributors; Joyent, Inc. and other Node contributors                   |
| pnpm                 | 11.21.0     | MIT                | Zoltan Kochan and other contributors; Rico Sta. Cruz and other contributors      |
| PostgreSQL           | 18-alpine   | PostgreSQL License | PostgreSQL Global Development Group; The Regents of the University of California |
| Nginx (unprivileged) | 1.31-alpine | BSD-2-Clause       | Igor Sysoev; Nginx, Inc.                                                         |

Image tags are as pinned in `apps/*/Dockerfile` and `docker-compose.yml`. `pnpm` is a
build-time engine only — the API runtime image removes it. The dev-only mail catcher
(`axllent/mailpit`) and the operating-system layers inside these images are not itemized; each
image carries its own license files.

## Backend — `apps/api`

| Component            | Version | License      | Copyright                                                  |
| -------------------- | ------- | ------------ | ---------------------------------------------------------- |
| `@prisma/adapter-pg` | 7.10.1  | Apache-2.0   | Prisma Data, Inc.                                          |
| `@prisma/client`     | 7.10.1  | Apache-2.0   | Prisma Data, Inc.                                          |
| `argon2`             | 0.45.2  | MIT          | Ranieri Althoff                                            |
| `cookie-parser`      | 1.4.7   | MIT          | TJ Holowaychuk; Douglas Christopher Wilson                 |
| `cors`               | 2.8.6   | MIT          | Troy Goode                                                 |
| `dotenv`             | 18.0.10 | BSD-2-Clause | Scott Motte                                                |
| `express`            | 5.3.0   | MIT          | TJ Holowaychuk; Roman Shtylman; Douglas Christopher Wilson |
| `express-rate-limit` | 8.7.5   | MIT          | Nathan Friedly; Vedant K                                   |
| `helmet`             | 8.3.0   | MIT          | Evan Hahn; Adam Baldwin                                    |
| `jsonwebtoken`       | 9.0.3   | MIT          | Auth0, Inc.                                                |
| `multer`             | 2.5.0   | MIT          | Hage Yaapa                                                 |
| `node-cron`          | 4.6.0   | ISC          | Lucas Merencia                                             |
| `nodemailer`         | 10.6.4  | MIT-0        | Andris Reinman                                             |
| `pg`                 | 8.23.1  | MIT          | Brian Carlson                                              |
| `tsx`                | 4.23.15 | MIT          | Hiroki Osame                                               |
| `uuid`               | 14.0.3  | MIT          | Robert Kieffer and other contributors                      |
| `winston`            | 3.19.0  | MIT          | Charlie Robbins                                            |
| `zod`                | 4.6.7   | MIT          | Colin McDonnell                                            |

## Frontend — `apps/web`

| Component                       | Version | License    | Copyright                                             |
| ------------------------------- | ------- | ---------- | ----------------------------------------------------- |
| `@radix-ui/react-avatar`        | 1.3.3   | MIT        | WorkOS                                                |
| `@radix-ui/react-dialog`        | 1.3.3   | MIT        | WorkOS                                                |
| `@radix-ui/react-dropdown-menu` | 2.2.3   | MIT        | WorkOS                                                |
| `@radix-ui/react-label`         | 2.1.19  | MIT        | WorkOS                                                |
| `@radix-ui/react-popover`       | 1.3.3   | MIT        | WorkOS                                                |
| `@radix-ui/react-select`        | 2.4.3   | MIT        | WorkOS                                                |
| `@radix-ui/react-separator`     | 1.2.2   | MIT        | WorkOS                                                |
| `@radix-ui/react-slot`          | 1.5.2   | MIT        | WorkOS                                                |
| `@radix-ui/react-tabs`          | 1.2.3   | MIT        | WorkOS                                                |
| `@radix-ui/react-tooltip`       | 1.4.3   | MIT        | WorkOS                                                |
| `class-variance-authority`      | 0.7.1   | Apache-2.0 | Joe Bell                                              |
| `clsx`                          | 2.1.1   | MIT        | Luke Edwards                                          |
| `formik`                        | 2.4.9   | Apache-2.0 | Formik, Inc.                                          |
| `framer-motion`                 | 15.0.1  | MIT        | Framer B.V.                                           |
| `lucide-react`                  | 1.88.0  | ISC        | Lucide Icons and Contributors; Cole Bemis             |
| `msw`                           | 3.0.9   | MIT        | Artem Zakharchenko                                    |
| `react`                         | 19.3.1  | MIT        | Meta Platforms, Inc. and affiliates                   |
| `react-dom`                     | 19.3.1  | MIT        | Meta Platforms, Inc. and affiliates                   |
| `react-router`                  | 8.5.3   | MIT        | React Training LLC; Remix Software Inc.; Shopify Inc. |
| `tailwind-merge`                | 3.7.3   | MIT        | Dany Castillo                                         |

## Bundled fonts — `apps/web/src/assets/fonts`

| Component  | Version  | License     | Copyright                                     |
| ---------- | -------- | ----------- | --------------------------------------------- |
| Fraunces   | variable | SIL OFL 1.1 | The Fraunces Project Authors                  |
| Geist      | variable | SIL OFL 1.1 | Vercel, in collaboration with basement.studio |
| Geist Mono | variable | SIL OFL 1.1 | Vercel, in collaboration with basement.studio |

## Maintaining this file

- Add or remove a row when a runtime dependency changes in `apps/api` or `apps/web`.
- Update the platform rows when `.nvmrc`, the `engines`/`packageManager` fields or an image tag
  change.
- Take the version from `pnpm-lock.yaml` (or the installed `package.json`) — never the range in
  the manifest.
- Take the copyright holder from the component's own `LICENSE` file; do not infer it.
- `pnpm licenses list --prod` cross-checks npm licenses across the workspace. Every npm
  component's full license text ships with its package under `node_modules/<name>/LICENSE`; the
  runtime and images carry theirs upstream.
