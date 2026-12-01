import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  use: {
    baseURL: "http://localhost:3013",
    trace: "retain-on-failure",
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  },
  webServer: {
    command: "npm run start -- --port 3013",
    url: "http://localhost:3013",
    reuseExistingServer: false,
    // Browser tests never spend credits or evaluate with a real API key.
    env: { OPENAI_API_KEY: "" },
  },
});
