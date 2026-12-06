/**
 * Shared Vitest `test` options for the peoplevate monorepo.
 *
 * Centralises the conventions that every package should follow so they cannot
 * silently drift apart:
 *  - Retry flaky async tests once in CI only (keeps local runs fast).
 *  - Clear mock call history before every test so assertions cannot leak state
 *    between tests.
 *  - Restore spies and unstub env/globals after every test, so an implementation
 *    or stub installed in one test cannot change the behaviour of the next.
 *  - A generous default timeout for Node/jsdom + Tailwind boot time.
 *  - Consistent v8 coverage provider and reporters.
 *
 * Package-specific concerns (environment, setupFiles, include/exclude, and
 * coverage include/exclude/thresholds) are deliberately left to each package's
 * `vitest.config.ts` — this file only carries the shared defaults.
 */
export const sharedTestOptions = {
  // Retry flaky async tests once in CI only.
  retry: process.env.CI ? 1 : 0,
  // Vitest 5 made this the default; stating it explicitly documents the
  // isolation guarantee and keeps it in place if the default ever changes.
  // NOTE: call history recorded at module-load time (e.g. a router registering
  // `requireRoles(...)` while it is imported) is cleared before the first test,
  // so such calls must be snapshotted at module scope to be assertable.
  clearMocks: true,
  // `clearMocks` only clears call history; it keeps implementations. Tests that
  // install a spy implementation must not leak it into the next test, so spies
  // are restored (v5 default is `false`).
  restoreMocks: true,
  // Tests stub environment variables and globals (JWT secrets, `fetch`, timers);
  // without these two options a stub survives until the file ends and can make
  // a later test pass or fail depending on ordering.
  unstubEnvs: true,
  unstubGlobals: true,
  // jsdom + Tailwind CSS parser and Node async I/O are slow to boot; give tests
  // a generous timeout.
  testTimeout: 15000,
  // Hooks (`beforeAll` starting MSW, test-DB setup) do real I/O, so the hook
  // timeout is raised above Vitest's 10s default as well.
  hookTimeout: 30000,
  coverage: {
    provider: 'v8',
    reporter: ['text', 'lcov', 'html'],
  },
};
