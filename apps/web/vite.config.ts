import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Peoplevate frontend Vite configuration.
 *
 * Optimisation decisions (see project docs for rationale):
 *  - Route-level code splitting is already done via React.lazy() in router.tsx.
 *    This config adds vendor grouping so third-party code is cached
 *    independently and the shared entry chunk stays small.
 *  - Source maps are opt-in (VITE_SOURCEMAP=true) and, when enabled, omit
 *    `sourcesContent` so a map cannot be turned back into the original sources.
 *  - Mock mode (VITE_USE_MOCK) is read through `import.meta.env`, which Vite
 *    replaces with a literal in production builds, so the MSW worker and its
 *    handlers are dropped from real-API bundles; the public worker script is
 *    pruned from those builds as well.
 */

// Path alias shared by Vite, TypeScript (tsconfig) and Vitest.
const alias = {
  '@': fileURLToPath(new URL('./src', import.meta.url)),
};

/**
 * Injects the app version from package.json into the page <title> so the
 * version shown in the browser tab always stays in sync with the published
 * package (e.g. "Peoplevate v0.1.0"). Applied at both build and dev time.
 *
 * The existing `<title>` from index.html is replaced rather than appended to:
 * two <title> elements are invalid HTML and browsers only honour the first.
 */
function injectAppVersion(): Plugin {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as {
    version: string;
  };
  const title = `Peoplevate v${pkg.version}`;

  return {
    name: 'inject-app-version',
    transformIndexHtml(html) {
      if (/<title>[\s\S]*?<\/title>/i.test(html)) {
        return html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`);
      }
      return {
        html,
        tags: [{ tag: 'title', children: title, injectTo: 'head-prepend' }],
      };
    },
  };
}

/**
 * Emits source maps without their embedded original sources.
 *
 * Rolldown supports `output.sourcemapExcludeSources`, but when driven through
 * Vite the flag is not honoured (Vite assembles the output options and
 * regenerates the map at write time, so mutating the bundle is ignored too).
 * Stripping `sourcesContent` from the emitted files is the only reliable point:
 * the maps still resolve to file paths, but can no longer be expanded back into
 * the original source tree.
 */
function excludeSourcemapSources(): Plugin {
  let outDir = '';

  return {
    name: 'exclude-sourcemap-sources',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    writeBundle() {
      let files: string[];
      try {
        files = readdirSync(outDir, { recursive: true }).map(String);
      } catch {
        return;
      }
      for (const file of files) {
        if (!file.endsWith('.map')) continue;
        const full = resolve(outDir, file);
        const map = JSON.parse(readFileSync(full, 'utf-8')) as { sourcesContent?: unknown };
        if (map.sourcesContent === undefined) continue;
        delete map.sourcesContent;
        writeFileSync(full, JSON.stringify(map));
      }
    },
  };
}

/**
 * Removes the MSW service worker from production output unless mock mode is
 * enabled. `public/` is copied verbatim, so without this the worker would ship
 * in real-API deployments where nothing can ever register it.
 */
function pruneMockServiceWorker(enabled: boolean): Plugin {
  let root = '';
  let outDir = 'dist';

  return {
    name: 'prune-mock-service-worker',
    apply: 'build',
    configResolved(config) {
      root = config.root;
      outDir = config.build.outDir;
    },
    writeBundle() {
      if (enabled) return;
      rmSync(resolve(root, outDir, 'mockServiceWorker.js'), { force: true });
    },
  };
}

export default defineConfig(({ mode }) => {
  // All applications read the single repository-root `.env`. Loading it through
  // `envDir` keeps Vite's `import.meta.env` in sync with what the API and
  // Compose use. Real environment variables win over the file so CI,
  // `run-e2e.mjs` and the Docker build can override individual values.
  const envDir = fileURLToPath(new URL('../..', import.meta.url));
  const fileEnv = loadEnv(mode, envDir, 'VITE_');
  const readEnv = (key: string, fallback = ''): string =>
    process.env[key] ?? fileEnv[key] ?? fallback;

  const useMock = readEnv('VITE_USE_MOCK') === 'true';
  const apiProxyTarget = readEnv('VITE_API_PROXY_TARGET', 'http://localhost:4000');
  // Extra hostnames the dev server may be reached through (comma-separated).
  // Vite already allows localhost, *.localhost and bare IPs; this exists for
  // LAN names, reverse proxies and host.docker.internal.
  const allowedHosts = readEnv('VITE_ALLOWED_HOSTS')
    .split(',')
    .map((host) => host.trim())
    .filter(Boolean);

  // Same target for `vite` and `vite preview`, so `pnpm preview` can exercise
  // a real-API build without a second proxy layer.
  const proxy = {
    '/api': {
      target: apiProxyTarget,
      changeOrigin: true,
      // No rewrite: the backend serves routes under the /api prefix, so the
      // incoming path is forwarded as-is.
    },
  };

  return {
    // Base path for asset URLs. Defaults to '/' (root), which is what the
    // Docker image and Cloudflare Pages expect. When the SPA is hosted under a
    // subpath (e.g. https://example.com/tools/peoplevate/), set VITE_BASE_PATH
    // to '/<prefix>/' at build time so assets and the router basename resolve
    // correctly.
    base: readEnv('VITE_BASE_PATH', '/') || '/',
    // Read `.env` from the repository root so `import.meta.env` exposes the same
    // values the API and Compose see (overridden by real env vars).
    envDir,
    plugins: [
      react(),
      tailwindcss(),
      injectAppVersion(),
      excludeSourcemapSources(),
      pruneMockServiceWorker(useMock),
    ],
    // NOTE: For bundle-size analysis, optionally add rollup-plugin-visualizer
    // (devDependency) and uncomment below to emit ./dist/bundle-report.html:
    //
    //   import { visualizer } from 'rollup-plugin-visualizer';
    //   visualizer({ filename: './dist/bundle-report.html', gzipSize: true, open: false })

    resolve: {
      alias,
    },

    build: {
      // Off by default for production: emitting .map files would expose the full
      // source of this private admin app to anyone who can reach the assets. Set
      // `VITE_SOURCEMAP=true` locally or in CI when you need maps for error
      // tracking (e.g. Sentry) — they are then emitted next to the bundles with
      // `sourcesContent` stripped by the exclude-sourcemap-sources plugin.
      sourcemap: readEnv('VITE_SOURCEMAP') === 'true',
      // Alert on genuinely oversized chunks without flagging the largest
      // expected vendor group (react-vendor sits around 530 kB).
      chunkSizeWarningLimit: 600,
      // Aligned with the TypeScript compilerOptions.target/lib (ES2024) in
      // tsconfig.json — Vite should not down-level below the baseline TS assumes.
      target: 'es2024',
      cssCodeSplit: true,
      // Cache-friendly, content-hashed filenames with a stable directory layout.
      assetsDir: 'assets',
      rolldownOptions: {
        output: {
          // Vendor groups are independent, long-lived cache entries: each is
          // emitted only when actually used, and app code stays in its own
          // route-level chunks. Rolldown picks the first group that matches,
          // so the more specific React patterns come first.
          codeSplitting: {
            groups: [
              {
                name: 'react-vendor',
                test: /node_modules[\\/](react|react-dom|react-router)[\\/]/,
              },
              { name: 'radix-ui', test: /node_modules[\\/]@radix-ui[\\/]/ },
              { name: 'animation', test: /node_modules[\\/]framer-motion[\\/]/ },
              { name: 'forms', test: /node_modules[\\/]formik[\\/]/ },
              { name: 'icons', test: /node_modules[\\/]lucide-react[\\/]/ },
              {
                name: 'utils',
                test: /node_modules[\\/](clsx|class-variance-authority|tailwind-merge)[\\/]/,
              },
            ],
          },
        },
      },
    },

    server: {
      port: Number(readEnv('VITE_DEV_PORT')) || 5173,
      strictPort: true,
      // Bind mounts on Windows/macOS often miss native filesystem events. Set
      // VITE_USE_POLLING=true (the Docker dev overlay does) to fall back to
      // interval polling for hot reload.
      watch: {
        usePolling: readEnv('VITE_USE_POLLING') === 'true',
      },
      // Only set when configured, so Vite's own host allow-list stays in force.
      ...(allowedHosts.length > 0 ? { allowedHosts } : {}),
      proxy,
    },

    preview: {
      port: Number(readEnv('VITE_PREVIEW_PORT')) || 4173,
      strictPort: true,
      proxy,
    },

    optimizeDeps: {
      // Pre-bundle the large libraries up front; discovered mid-session they
      // trigger a full-page reload on first navigation.
      include: [
        'react',
        'react-dom',
        'react-router',
        'framer-motion',
        'formik',
        'lucide-react',
        '@radix-ui/react-avatar',
        '@radix-ui/react-dialog',
        '@radix-ui/react-dropdown-menu',
        '@radix-ui/react-label',
        '@radix-ui/react-popover',
        '@radix-ui/react-select',
        '@radix-ui/react-separator',
        '@radix-ui/react-slot',
        '@radix-ui/react-tabs',
        '@radix-ui/react-tooltip',
      ],
    },
  };
});
