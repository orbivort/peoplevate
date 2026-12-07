import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { ErrorBoundary } from '@/components/error-boundary';
import { AppRouter } from '@/router';
import '@/index.css';

async function bootstrap() {
  // In mock mode, start the MSW service worker so HTTP requests are intercepted
  // at the network layer and answered from the in-memory mock store.
  //
  // The comparison must be written inline as `import.meta.env.VITE_USE_MOCK`:
  // Vite substitutes it with a literal (`"false"`) in production, so the
  // condition folds to a constant and the bundler drops the whole branch — and
  // with it the ~440 kB MSW chunk carrying the mock handlers and demo data.
  // Reading `config.useMock` here instead would hide the value behind a property
  // access that cannot be folded, shipping that chunk in every real-API bundle.
  // Gating on this env flag rather than `import.meta.env.DEV` also lets mock
  // mode run in a static production build (e.g. the Cloudflare Pages demo,
  // which has no backend).
  if (import.meta.env.VITE_USE_MOCK === 'true') {
    try {
      const { startMockWorker } = await import('@/mocks/browser');
      await startMockWorker();
    } catch (err) {
      // Never let a worker failure blank the page. Log it and continue so the
      // app still renders (requests will pass through unhandled).
      console.error('[mock] Failed to start MSW worker:', err);
    }
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <AppRouter />
      </ErrorBoundary>
    </StrictMode>,
  );
}

void bootstrap();
