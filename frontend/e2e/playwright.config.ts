import { defineConfig, devices } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

/* End-to-end tests for "Book the Boss for a Day".
   They start their own backend on a fresh temporary database, serving the BUILT website and /me, plus a fake
   SMTP server that writes every email to a file — no real email is ever sent and the developer's .env is ignored.
   Build first:  npm run build -w @smile/web && npm run build -w @smile/me      Run:  npx playwright test -c e2e */

const BACKEND = resolve(__dirname, "../../backend");
const PY = process.platform === "win32" ? join(BACKEND, ".venv", "Scripts", "python.exe") : join(BACKEND, ".venv", "bin", "python");
const RUN = process.env.SMILE_E2E_DIR || mkdtempSync(join(tmpdir(), "smile-e2e-"));
process.env.SMILE_E2E_DIR = RUN;
export const SMTP_PORT = 2526;
export const API_PORT = 8040;
export const OWNER_PASSWORD = "e2e-owner-passphrase-2026"; // test-only, never a real password

export default defineConfig({
  testDir: ".",
  timeout: 60_000,
  workers: 1,
  fullyParallel: false,
  reporter: [["list"]],
  use: { baseURL: `http://127.0.0.1:${API_PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /mobile\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec/ },
  ],
  webServer: [
    {
      command: `"${PY}" -m tests.smtp_sink ${SMTP_PORT} "${join(RUN, "mail.jsonl")}"`,
      cwd: BACKEND,
      port: SMTP_PORT,
      reuseExistingServer: false,
    },
    {
      command: `"${PY}" -m uvicorn app.main:app --host 127.0.0.1 --port ${API_PORT}`,
      cwd: BACKEND,
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      reuseExistingServer: false,
      env: {
        SMILE_SKIP_DOTENV: "1",
        SMILE_DB_PATH: join(RUN, "e2e.db"),
        SMILE_SETTINGS_KEY: "e2e-settings-key-0123456789abcdef",
        SMILE_ADMIN_PASSWORD: OWNER_PASSWORD,
        SMILE_ADMIN_IP_GATE: "false",
        SMILE_AI_PROVIDER: "offline",
        SMILE_WEB_STATIC: resolve(__dirname, "../apps/smile/dist"),
        SMILE_ADMIN_STATIC: resolve(__dirname, "../apps/me/dist"),
        SMILE_ADMIN_ORIGINS: `http://127.0.0.1:${API_PORT}`,
        SMILE_ALLOWED_ORIGINS: `http://127.0.0.1:${API_PORT}`,
        SMILE_API_RATE_PER_MIN: "1000",
        SMILE_BOOKING_SUBMITS_PER_HOUR: "100",
        SMILE_BOOKING_ACCESS_PER_HOUR: "500",
        SMILE_BOOKING_ACCESS_PER_MIN: "500",
        SMILE_BOOKING_SUBMITS_PER_MIN: "100",
      },
    },
  ],
});
