import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: ["**/smile-e2e.spec.ts"],
  timeout: 35_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 1,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL: "http://127.0.0.1:8010",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    launchOptions: {
      args: [
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-webgl",
        "--enable-unsafe-swiftshader",
        "--ignore-gpu-blocklist",
      ],
    },
  },
  projects: [
    {
      name: "desktop",
      use: {
        viewport: { width: 1280, height: 800 },
        hasTouch: false,
      },
    },
    {
      name: "tablet",
      use: {
        viewport: { width: 820, height: 1080 },
        hasTouch: true,
      },
    },
    {
      name: "mobile",
      use: {
        ...devices["Pixel 5"],
        viewport: { width: 390, height: 844 },
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: "..\\backend\\.venv\\Scripts\\python.exe ..\\backend\\scripts\\run_e2e_server.py",
    url: "http://127.0.0.1:8010/api/health",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
