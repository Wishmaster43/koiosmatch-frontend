/// <reference types="vitest/config" />
import { defineConfig, configDefaults } from 'vitest/config'
import { loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
import { buildCsp } from './src/lib/csp.ts'
import { cspMetaPlugin } from './src/lib/cspPlugin.ts'
import { STATIC_HOST_SECURITY_HEADERS } from './src/lib/securityHeaders.ts'

// The production Content-Security-Policy <meta> of index.html: the policy comes from buildCsp (the admin
// app's measured hosts), the build-only insertion from the shared cspMetaPlugin the career site uses too
// (CAREERSITE-CSP-META-1); dev keeps no CSP (HMR). `env` comes from `loadEnv` below, not `process.env`:
// Vite does not auto-load .env files into process.env.
function cspPlugin(env) {
  return cspMetaPlugin(buildCsp({
    VITE_API_URL: env.VITE_API_URL,
    VITE_WORKFLOW_API_URL: env.VITE_WORKFLOW_API_URL,
    VITE_CSRF_URL: env.VITE_CSRF_URL,
    VITE_MAP_TILE_URL: env.VITE_MAP_TILE_URL,
  }))
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Load .env / .env.production so the CSP plugin sees the real deploy hosts
  // even though they are not exported to process.env by default.
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    plugins: [react(), tailwindcss(), cspPlugin(env)],
    // "@/" resolves to src/ — no deep ../../../ chains (CLAUDE.md §11).
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    // Always run on 5173; fail loudly if it's taken instead of silently using 5174.
    // D1 same-origin proxy (cookie mode): the browser only ever talks to localhost, so the
    // Sanctum session cookie is FIRST-party (localhost ↔ .test is cross-site — browsers drop
    // the cookie, D1-DEV-1). Harmless in bearer mode: absolute API URLs bypass the proxy.
    server: {
      port: 5173, strictPort: true,
      // L-004-DEV-1: the dev server sends the static-host security headers (frame-ancestors 'none' etc.)
      // so the iframe check can be rehearsed locally; production sends them from the static host.
      headers: STATIC_HOST_SECURITY_HEADERS,
      // Poll for changes instead of relying on fs events (measured 25-07-2026): after a
      // long-running dev session with many file writes from outside the editor, the
      // native watcher silently stopped firing — the server kept serving the CACHED
      // transform of changed modules (same URL returned old code, only a cache-busting
      // query returned the new one), so the browser showed stale UI while the files on
      // disk were correct. Polling src/ costs little (node_modules is ignored) and makes
      // "I don't see my change" impossible.
      watch: { usePolling: true, interval: 400 },
      proxy: {
        '/api':     { target: 'http://koiosmatch-api.test', changeOrigin: true },
        '/sanctum': { target: 'http://koiosmatch-api.test', changeOrigin: true },
      },
    },
    // `vite preview` serves the production build locally: same headers as the dev server.
    preview: { headers: STATIC_HOST_SECURITY_HEADERS },
    // DEV-ICON-CHUNKS-1 (measured 04-12-2026 on the login page, dev only): pre-bundling
    // lucide-react/dynamicIconImports (src/lib/lazyLucide.ts, 1500+ lazy icon thunks) made the
    // optimizer emit one chunk per icon and the browser fetch all 1731 of them on EVERY page
    // (login: 1980 requests, 1035 ms warm). Excluded, the thunks stay lazy ESM imports resolved
    // only when an icon slug is actually rendered. The production build is untouched (Rollup
    // code-splits the same thunks on its own).
    optimizeDeps: { exclude: ['lucide-react/dynamicIconImports'] },
    // Use the automatic JSX runtime everywhere (incl. test files), so test JSX
    // doesn't need an explicit `import React`.
    esbuild: { jsx: 'automatic' },
    build: {
      rolldownOptions: {
        output: {
          // ONIX-RECHECK-1 #74: recharts and its redux/d3 dependencies form one `charts` chunk that
          // only the chart components import, instead of riding inside the EntityDrawer chunk that
          // index.html preloads on first paint (measured 28-10: 88 kB gzip of chart library on login).
          advancedChunks: {
            // Match the listed modules only: with the recursive default the group swallowed react-dom
            // (a recharts dependency) and the entry then preloaded the whole chunk again (measured 29-10).
            includeDependenciesRecursively: false,
            groups: [{
              name: 'charts',
              // Only recharts and its exclusive helpers: a shared library (d3-*, immer, fast-equals) in this group
              // would make the entry depend on the whole chunk again (measured 29-10: the charts chunk stayed in
              // index.html's modulepreload until the group was narrowed).
              test: /node_modules[\\/](recharts|victory-vendor|react-smooth|recharts-scale|decimal\.js-light)[\\/]/,
            }],
          },
        },
      },
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: './src/test/setup.js',
      css: false,
      // vitest 5 clears every mock before each test by default; the suites were written against the vitest 2
      // behaviour (call history survives between tests unless a file clears it itself), so keep that contract.
      clearMocks: false,
      // Pin the relative API base the dev .env ships, so a checkout without that gitignored
      // file (CI, a fresh worktree) runs the suite exactly as every local gate does.
      env: { VITE_API_URL: '/api' },
      // The per-test budget is the OUTER bound and sits above the one testing-library wait cap (15 s in
      // src/test/setup.js, CI-TIMING-2): with both at 15 s a failing findBy reported "Test timed out" instead of
      // the missing element (06-11, NoteTypesSettings). The landing gates pass the same value (land.sh
      // --testTimeout=30000); a test that is merely slow on a loaded runner is not a red build (GitHub 24-10: 5027ms).
      testTimeout: 30000,
      // Agent worktrees under .claude/ carry their own stale copies of every suite;
      // they must never run against this checkout's src (09-09: 67 phantom failures).
      exclude: [...configDefaults.exclude, '.claude/**'],
    },
  }
})
