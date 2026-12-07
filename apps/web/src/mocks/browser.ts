/**
 * MSW browser worker setup.
 *
 * Starts the service worker that intercepts requests in mock mode. Only loaded
 * and started when mock mode is enabled (see `main.tsx`).
 */
import { setupWorker } from 'msw/browser';
import { config } from '@/lib/config';
import { handlers } from './handlers';

export const worker = setupWorker(...handlers);

/**
 * Resolves the service worker script URL relative to the deployment base.
 *
 * MSW defaults to an absolute root path (`/mockServiceWorker.js`), which works
 * on the dev server but breaks when the app is hosted under a subpath: the
 * worker script 404s, MSW never intercepts requests, and API calls fall through
 * to the static host, which answers them with HTML instead of JSON. Prefixing
 * with `config.basePath` keeps the worker scoped correctly in both cases.
 */
function mockWorkerUrl(): string {
  const { basePath } = config;
  return basePath === '/' ? '/mockServiceWorker.js' : `${basePath}/mockServiceWorker.js`;
}

/** Starts the worker and waits until it is ready. */
export async function startMockWorker(): Promise<void> {
  await worker.start({
    onUnhandledFrame: 'bypass',
    serviceWorker: { url: mockWorkerUrl() },
  });
}
