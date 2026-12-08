/**
 * Centralized runtime configuration for the frontend.
 *
 * The `VITE_USE_MOCK` flag (set in the repository-root `.env`) controls whether
 * the UI reads from the local mock data source (`src/data/mock-data.ts`) or
 * from the real backend API.
 *
 *   - When `'true'`: mock mode is enabled. HTTP requests are intercepted at the
 *     network layer by MSW and answered from the in-memory mock store. No
 *     backend required.
 *   - Any other value (unset, `'false'`, etc.): API mode. Pages call the real
 *     backend via `VITE_API_BASE`.
 *
 * Mock mode is an explicit opt-in so developers never unknowingly see mock data.
 * This module is the single source of truth for the switch.
 *
 * Note: startup code that needs the bundler to drop mock-only code (see
 * `main.tsx`) must compare `import.meta.env.VITE_USE_MOCK` inline rather than
 * reading `config.useMock`, because only the env access is statically replaced.
 */
export const config = {
  useMock: import.meta.env.VITE_USE_MOCK === 'true',
  apiBase: import.meta.env.VITE_API_BASE ?? '',
  /**
   * Base path the app is served under. Used as the React Router `basename` so
   * routes work correctly when the SPA is hosted under a subpath (e.g.
   * `https://example.com/tools/peoplevate/`). Root deployments (the Docker
   * image and Cloudflare Pages) leave it at `/`.
   * Derived from the same `VITE_BASE_PATH` env var that Vite uses for asset
   * URLs so routing and asset resolution always stay in sync.
   */
  basePath: (import.meta.env.VITE_BASE_PATH || '/').replace(/\/$/, '') || '/',
  /**
   * Version of this build, injected from `apps/web/package.json` by
   * `vite.config.ts` (see `__APP_VERSION__`). Rendered as chrome in the sidebar
   * footer so support can identify a deployment from a screenshot; it is not a
   * user-facing feature, so it never takes space on the work surface.
   */
  appVersion: __APP_VERSION__,
} as const;

/** True when the app is talking to the real backend (mock mode disabled). */
export function isRealBackend(): boolean {
  return !config.useMock;
}
