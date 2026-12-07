/**
 * Shared Vitest `test` options for the peoplevate monorepo.
 *
 * Centralises the conventions that every package should follow so they cannot
 * silently drift apart: CI-only retry, mock call history cleared before every
 * test, spies restored and env/global stubs removed after every test, a
 * generous default timeout, and a consistent v8 coverage provider and reporter
 * set.
 *
 * Package-specific concerns (environment, setupFiles, include, and coverage
 * include/exclude/thresholds) are left to each package's `vitest.config.ts` —
 * this export only carries the shared defaults.
 *
 * The shape is declared structurally instead of as `Partial<InlineConfig>`:
 * this package and its consumers can resolve different `vitest` copies (each
 * built against a different `@types/node`), and those copies' nominal types are
 * not assignable to one another.
 */
export declare const sharedTestOptions: {
  retry: number;
  clearMocks: boolean;
  restoreMocks: boolean;
  unstubEnvs: boolean;
  unstubGlobals: boolean;
  testTimeout: number;
  hookTimeout: number;
  coverage: {
    provider: 'v8';
    reporter: ('text' | 'lcov' | 'html')[];
  };
};
