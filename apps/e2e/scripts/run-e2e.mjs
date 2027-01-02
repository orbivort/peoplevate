/**
 * Peoplevate E2E orchestration.
 *
 * Boots a REAL backend + REAL frontend against a dedicated, freshly-reset and
 * seeded E2E database, then runs the Playwright suite against them.
 *
 * Responsibilities:
 *   1. Resolve E2E env (repository-root `.env` or process env, with defaults).
 *   2. Drop + recreate the E2E database for a clean slate.
 *   3. Apply Prisma migrations, then run the backend seed (demo accounts).
 *   4. Start the backend (DATABASE_URL = E2E DB) and the frontend (no mock).
 *   5. Wait for the backend /health and the frontend to be reachable.
 *   6. Run `playwright test`, then tear down both servers.
 *
 * The script intentionally mirrors the existing integration-test DB handling
 * (which runs against `peoplevate_test`) but uses its own `peoplevate_e2e`
 * database so E2E never clobbers developer or CI data.
 *
 * Usage (from repo root):
 *   pnpm test:e2e
 */
import { spawn, spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotEnv } from 'dotenv';
import pg from 'pg';

const __dirname = dirname(fileURLToPath(import.meta.url));
const e2eRoot = resolve(__dirname, '..');
const repoRoot = resolve(e2eRoot, '../..');
const backendRoot = resolve(repoRoot, 'apps/api');

// Load the single repository-root `.env` (dotenv never overrides real env vars).
loadDotEnv({ path: resolve(repoRoot, '.env') });

const DEFAULT_FRONTEND_URL = 'http://localhost:5173';
const DEFAULT_BACKEND_URL = 'http://localhost:4000';
const DEFAULT_DB_URL =
  'postgresql://peoplevate:peoplevate@localhost:5432/peoplevate_e2e?schema=public';

// ---- Keycloak (real OIDC identity provider) --------------------------------
// The SSO suite runs against a real Keycloak container importing the committed
// test realm. Set E2E_OIDC_ENABLED=false to skip it, or E2E_KEYCLOAK_URL to
// reuse an external Keycloak you started yourself (the harness will not stop it).
const OIDC_ENABLED = process.env.E2E_OIDC_ENABLED !== 'false';
const KEYCLOAK_URL = (process.env.E2E_KEYCLOAK_URL || 'http://localhost:8080').replace(/\/$/, '');
const KEYCLOAK_CONTAINER_NAME = 'peoplevate-e2e-keycloak';
const KEYCLOAK_IMAGE = process.env.E2E_KEYCLOAK_IMAGE || 'quay.io/keycloak/keycloak:26.8.2';
const KEYCLOAK_REALM_PATH = resolve(e2eRoot, 'keycloak/peoplevate-e2e-realm.json');
const KEYCLOAK_REALM = 'peoplevate-e2e';
const KEYCLOAK_CLIENT_ID = 'peoplevate';
// Fixed, test-only values matching the committed realm JSON — not secrets.
const KEYCLOAK_CLIENT_SECRET = 'peoplevate-e2e-client-secret';
const KEYCLOAK_ADMIN_USERNAME = 'admin';
const KEYCLOAK_ADMIN_PASSWORD = 'peoplevate-e2e-admin';
const KEYCLOAK_DISCOVERY_URL = `${KEYCLOAK_URL}/realms/${KEYCLOAK_REALM}/.well-known/openid-configuration`;

/** Reads an E2E URL, validating it and naming the variable in any error. */
function readUrlEnv(name, fallback) {
  const raw = process.env[name] || fallback;
  try {
    return { raw, url: new URL(raw) };
  } catch {
    throw new Error(
      `${name} must be a valid absolute URL (got "${raw}"). Set it in the ` +
        'repository-root .env or the process environment.',
    );
  }
}

const frontend = readUrlEnv('E2E_BASE_URL', DEFAULT_FRONTEND_URL);
const backend = readUrlEnv('E2E_API_URL', DEFAULT_BACKEND_URL);
const FRONTEND_URL = frontend.raw;
const BACKEND_URL = backend.raw;
const FRONTEND_PORT = frontend.url.port;
const BACKEND_PORT = backend.url.port;

const DB_URL = process.env.E2E_DB_URL || DEFAULT_DB_URL;
try {
  new URL(DB_URL);
} catch {
  throw new Error(
    `E2E_DB_URL must be a valid PostgreSQL connection string (got "${DB_URL}"). Set it in ` +
      'the repository-root .env or the process environment.',
  );
}

/** Wait for an HTTP endpoint to respond with 2xx, with a timeout. */
async function waitForHttp(url, timeoutMs = 60_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (res.ok) return;
    } catch {
      // server not ready yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Timed out waiting for ${url} to become healthy`);
}

/**
 * Starts Keycloak for the SSO suite and waits for realm metadata.
 *
 * Returns the container name when this process started the container (so it
 * must be stopped on teardown), or null when an external instance is reused or
 * OIDC is disabled.
 */
async function startKeycloak() {
  if (!OIDC_ENABLED) {
    console.warn('\nE2E_OIDC_ENABLED=false — skipping Keycloak; SSO specs will be skipped.\n');
    return null;
  }

  if (process.env.E2E_KEYCLOAK_URL) {
    console.log(`Using external Keycloak at ${KEYCLOAK_URL}...`);
    await waitForHttp(KEYCLOAK_DISCOVERY_URL, 120_000);
    return null;
  }

  // Clean up a container left behind by an interrupted previous run.
  spawnSync('docker', ['rm', '-f', KEYCLOAK_CONTAINER_NAME], { stdio: 'ignore' });

  const keycloakPort = new URL(KEYCLOAK_URL).port || '8080';
  const dockerArgs = [
    'run',
    '--rm',
    '-d',
    '--name',
    KEYCLOAK_CONTAINER_NAME,
    '-p',
    `${keycloakPort}:8080`,
    '-e',
    `KC_BOOTSTRAP_ADMIN_USERNAME=${KEYCLOAK_ADMIN_USERNAME}`,
    '-e',
    `KC_BOOTSTRAP_ADMIN_PASSWORD=${KEYCLOAK_ADMIN_PASSWORD}`,
    '-v',
    `${KEYCLOAK_REALM_PATH}:/opt/keycloak/data/import/peoplevate-e2e-realm.json:ro`,
    KEYCLOAK_IMAGE,
    'start-dev',
    '--import-realm',
  ];
  console.log(`Starting Keycloak (${KEYCLOAK_IMAGE})...`);
  const result = spawnSync('docker', dockerArgs, { encoding: 'utf8' });
  if (result.error || result.status !== 0) {
    throw new Error(
      `Could not start the Keycloak container. Is Docker running and able to pull ` +
        `${KEYCLOAK_IMAGE}?\n${result.error?.message ?? result.stderr ?? ''}\n` +
        'Start Keycloak yourself and set E2E_KEYCLOAK_URL, or set E2E_OIDC_ENABLED=false to skip SSO.\n',
    );
  }

  try {
    await waitForHttp(KEYCLOAK_DISCOVERY_URL, 180_000);
  } catch (err) {
    spawnSync('docker', ['rm', '-f', KEYCLOAK_CONTAINER_NAME], { stdio: 'ignore' });
    throw new Error(
      `Keycloak did not become ready at ${KEYCLOAK_DISCOVERY_URL}. ` +
        `Inspect logs with: docker logs ${KEYCLOAK_CONTAINER_NAME}\n${err.message ?? err}`,
      { cause: err },
    );
  }
  console.log('Keycloak is ready.');
  return KEYCLOAK_CONTAINER_NAME;
}

/** Stops the Keycloak container started by this process, if any. */
function stopKeycloak(containerName) {
  if (!containerName) return;
  spawnSync('docker', ['rm', '-f', containerName], { stdio: 'ignore' });
}

/** Drops and recreates the E2E database so every run starts clean. */
async function resetDatabase() {
  const url = new URL(DB_URL);
  const dbName = url.pathname.replace(/^\//, '').split('?')[0] || 'peoplevate_test';
  const maintenance = new URL(DB_URL);
  maintenance.pathname = '/postgres';
  maintenance.search = '';

  const client = new pg.Client({ connectionString: maintenance.toString() });
  await client.connect();
  try {
    // Terminate lingering connections so DROP DATABASE succeeds. Retry a few
    // times: a backend that is still winding down can keep the DB from being
    // dropped, which would otherwise leave a stale (partially-seeded / locked)
    // database for the run and break login.
    for (let attempt = 1; attempt <= 5; attempt++) {
      await client.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
        [dbName],
      );
      try {
        await client.query(`DROP DATABASE IF EXISTS "${dbName}"`);
        break;
      } catch (dropErr) {
        if (attempt === 5) throw dropErr;
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    await client.query(`CREATE DATABASE "${dbName}"`);
  } catch (err) {
    throw new Error(
      `Could not reset the E2E database "${dbName}". Is the development database container ` +
        `running (pnpm db:up), and is the role in ${DB_URL} able to create databases?\n` +
        `Original error: ${err.message ?? err}`,
      { cause: err },
    );
  } finally {
    await client.end().catch(() => undefined);
  }
}

/** Runs a command and waits for it to exit successfully, streaming output. */
function run(cmd, args, opts) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(cmd, args, {
      stdio: 'inherit',
      env: { ...process.env, ...opts?.env },
      cwd: opts?.cwd,
      shell: process.platform === 'win32',
    });
    child.on('error', rejectPromise);
    child.on('exit', (code) => {
      if (code === 0) resolvePromise();
      else rejectPromise(new Error(`${cmd} ${args.join(' ')} exited with code ${code}`));
    });
  });
}

/** Applies migrations + runs the seed against the E2E database. */
async function provisionDatabase() {
  // prisma.config.ts resolves .env
  // and injecting DATABASE_URL ensures the CLI targets the E2E database.
  const env = { ...process.env, DATABASE_URL: DB_URL };

  await run('pnpm', ['db:migrate'], { cwd: backendRoot, env });
  // The seed reads the same env; run it via the backend package script.
  await run('pnpm', ['db:seed'], { cwd: backendRoot, env });
  // E2E-only local accounts paired with the Keycloak test realm users.
  await run('pnpm', ['db:seed:sso-e2e'], { cwd: backendRoot, env });
}

/** Spawns the backend, returns the child. */
function startBackend() {
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    E2E_MODE: 'true',
    // Deliver emails to the in-process mock mailbox so the E2E run never tries
    // to reach an SMTP server (avoids ECONNREFUSED noise on 127.0.0.1:587).
    EMAIL_MODE: 'mock',
    PORT: BACKEND_PORT,
    DATABASE_URL: DB_URL,
    CORS_ORIGIN: FRONTEND_URL,
    // OIDC against the real Keycloak container (issuer must be reachable from
    // both the API process and the browser — http is allowed outside production).
    ...(OIDC_ENABLED
      ? {
          OIDC_ENABLED: 'true',
          OIDC_ISSUER_URL: `${KEYCLOAK_URL}/realms/${KEYCLOAK_REALM}`,
          OIDC_CLIENT_ID: KEYCLOAK_CLIENT_ID,
          OIDC_CLIENT_SECRET: KEYCLOAK_CLIENT_SECRET,
          OIDC_REDIRECT_URI: `${FRONTEND_URL}/api/auth/oidc/callback`,
          OIDC_POST_LOGOUT_REDIRECT_URI: `${FRONTEND_URL}/login`,
          OIDC_ROLES_CLAIM: 'groups',
          OIDC_ROLE_MAP: JSON.stringify({
            ADMIN: ['pv-admins'],
            HR_MANAGER: ['pv-hr'],
            MANAGER: ['pv-managers'],
            EMPLOYEE: ['pv-employees'],
          }),
          OIDC_LABEL: 'Sign in with Keycloak',
        }
      : { OIDC_ENABLED: 'false' }),
  };
  return spawn('pnpm', ['--filter', '@peoplevate/api', 'dev'], {
    stdio: 'inherit',
    cwd: repoRoot,
    env,
    shell: process.platform === 'win32',
  });
}

/** Spawns the frontend dev server (real API, no mock), returns the child. */
function startFrontend() {
  const env = {
    ...process.env,
    VITE_USE_MOCK: 'false',
    VITE_API_PROXY_TARGET: BACKEND_URL,
    // Bind Vite to the same port the orchestrator probes (FRONTEND_URL) and that
    // Playwright navigates to. Without this, vite.config.ts falls back to 5173 and
    // the server comes up on the wrong port while E2E_BASE_URL points elsewhere.
    VITE_DEV_PORT: FRONTEND_PORT,
  };
  return spawn('pnpm', ['--filter', '@peoplevate/web', 'dev'], {
    stdio: 'inherit',
    cwd: repoRoot,
    env,
    shell: process.platform === 'win32',
  });
}

/** Stops a spawned dev server and, on Windows, its whole process tree. */
function stopChild(child) {
  if (!child?.pid) return;
  if (process.platform === 'win32') {
    // `shell: true` means the child is cmd.exe. Killing only that shell leaves
    // the pnpm -> node server chain alive with inherited stdio pipes, so the
    // orchestrator (and any piping parent) would never see EOF.
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  child.kill('SIGTERM');
}

async function main() {
  console.log('\n=== Peoplevate E2E ===\n');

  if (process.env.E2E_SKIP_DB_RESET !== 'true') {
    console.log(`Resetting E2E database...`);
    await resetDatabase();
    console.log(`Provisioning schema + seed...`);
    await provisionDatabase();
  } else {
    console.log('Skipping DB reset (E2E_SKIP_DB_RESET=true). Assuming DB is ready.');
  }

  let keycloakContainer = null;
  let backend = null;
  let frontend = null;
  let backendHealthy = false;
  let frontendHealthy = false;

  try {
    keycloakContainer = await startKeycloak();

    backend = startBackend();
    frontend = startFrontend();

    await waitForHttp(`${BACKEND_URL}/health`);
    backendHealthy = true;
    await waitForHttp(FRONTEND_URL);
    frontendHealthy = true;

    console.log('\nBackend and frontend are up. Running Playwright...\n');
    await run('pnpm', ['--filter', '@peoplevate/e2e', 'test'], {
      cwd: repoRoot,
      env: {
        // The suite reads these to drive Keycloak (login form + Admin REST API).
        E2E_OIDC_ENABLED: OIDC_ENABLED ? 'true' : 'false',
        E2E_KEYCLOAK_URL: KEYCLOAK_URL,
        E2E_KEYCLOAK_REALM: KEYCLOAK_REALM,
        E2E_KEYCLOAK_ADMIN_USERNAME: KEYCLOAK_ADMIN_USERNAME,
        E2E_KEYCLOAK_ADMIN_PASSWORD: KEYCLOAK_ADMIN_PASSWORD,
        E2E_API_URL: BACKEND_URL,
        E2E_BASE_URL: FRONTEND_URL,
      },
    });
  } finally {
    console.log('\nTearing down E2E servers...');
    stopChild(backend);
    stopChild(frontend);
    stopKeycloak(keycloakContainer);
    if (!backendHealthy) console.warn('Backend never became healthy.');
    if (!frontendHealthy) console.warn('Frontend never became healthy.');
  }
}

main().catch((err) => {
  console.error('\nE2E failed:', err.message ?? err);
  process.exit(1);
});
