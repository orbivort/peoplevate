/// <reference types="vite/client" />

declare module '*.css';

/**
 * Version of the web package, replaced at build time by a Vite `define` in
 * `vite.config.ts`. Surfaced through `config.appVersion` (see `src/lib/config.ts`)
 * and rendered in the sidebar footer.
 */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /**
   * When 'true', the frontend uses the local mock data source
   * (src/data/mock-data.ts) instead of calling the real backend API.
   */
  readonly VITE_USE_MOCK: 'true' | 'false';

  /** Optional API base URL; empty means same-origin (the dev proxy forwards /api). */
  readonly VITE_API_BASE?: string;

  /** Dev-server proxy target for `/api` (read by vite.config.ts only). */
  readonly VITE_API_PROXY_TARGET?: string;

  /** Vite dev-server port (read by vite.config.ts only). */
  readonly VITE_DEV_PORT?: string;

  /** `vite preview` port (read by vite.config.ts only). */
  readonly VITE_PREVIEW_PORT?: string;

  /** Comma-separated extra hostnames the dev server accepts (default: none). */
  readonly VITE_ALLOWED_HOSTS?: string;

  /** Sub-path the SPA is served under, e.g. `/peoplevate/` (default `/`). */
  readonly VITE_BASE_PATH?: string;

  /** When 'true', production builds emit source maps. */
  readonly VITE_SOURCEMAP?: 'true' | 'false';

  /** When 'true', the dev server polls for changes (Docker bind mounts). */
  readonly VITE_USE_POLLING?: 'true' | 'false';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
