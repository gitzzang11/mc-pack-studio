import { defineConfig } from "@playwright/test";

const PORT = 4173;

export default defineConfig({
  testDir: "tests",
  forbidOnly: Boolean(process.env.CI),
  projects: [
    { name: "unit", testDir: "tests/unit" },
    {
      name: "e2e",
      testDir: "tests/e2e",
      use: {
        baseURL: `http://localhost:${PORT}`,
        channel: "chrome",
        viewport: { width: 1600, height: 900 },
      },
    },
  ],
  webServer: process.argv.includes("--project=unit")
    ? undefined
    : {
        command: `npx next start -p ${PORT}`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: false,
      },
});
