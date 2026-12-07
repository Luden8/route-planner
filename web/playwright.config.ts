import { defineConfig, devices } from '@playwright/test'

// Own ports and database: a run does not touch the demo data or a running dev server.
const API = '127.0.0.1:8181'
const WEB = 'http://localhost:5183'
// A stand-in for the road server, see e2e/router.mjs.
const ROUTER = 'http://127.0.0.1:8182'

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  // All tests share one database.
  workers: 1,
  reporter: [['list']],
  use: { baseURL: WEB, viewport: { width: 1440, height: 900 }, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: [
    { command: 'node e2e/router.mjs', url: `${ROUTER}/health` },
    { command: './e2e/api.sh', url: `http://${API}/api/v1/routes`, env: { ADDR: API, SEED_ROUTES: '200', ROUTER_URL: ROUTER, GEOCODER_URL: ROUTER, SOLVER_URL: ROUTER }, timeout: 180_000 },
    { command: 'pnpm exec vite --port 5183 --strictPort', url: WEB, env: { API_URL: `http://${API}` } },
  ],
})
