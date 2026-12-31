import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
/** A build that plays duels against a server on this computer, with short countdowns. */
const DUELS_PORT = 4174;
const DUEL_TESTS = /[\\/](duel|group)-[^\\/]*\.spec\.ts$/;

const chrome = {
  ...devices['Desktop Chrome'],
  channel: 'chrome',
  // The real server is out of reach, as when it is down. `tests/live` tries it out.
  launchOptions: { args: ['--host-resolver-rules=MAP *.supabase.co ~NOTFOUND'] },
};

// Runs against the production build, so tests see what players get.
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 4,
  reporter: 'list',
  use: { trace: 'retain-on-failure' },
  projects: [
    {
      name: 'chrome',
      testIgnore: DUEL_TESTS,
      use: { ...chrome, baseURL: `http://localhost:${PORT}` },
    },
    {
      name: 'duels',
      testMatch: DUEL_TESTS,
      use: { ...chrome, baseURL: `http://localhost:${DUELS_PORT}` },
    },
  ],
  webServer: [
    {
      command: `bun run build && bun run preview --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: false,
    },
    {
      command: `bun run build:duels && bun run preview:duels --port ${DUELS_PORT} --strictPort`,
      url: `http://localhost:${DUELS_PORT}`,
      reuseExistingServer: false,
    },
  ],
});
