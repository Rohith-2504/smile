import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Owner dashboard. Built into dist/ and served by the backend at /me behind the IP gate.
// In development it runs on 127.0.0.1 only and proxies /api to the backend (whose gate still applies).
export default defineConfig({
  plugins: [react()],
  base: "/me/",
  server: {
    port: 5175,
    strictPort: true,
    host: "127.0.0.1",
    proxy: { "/api": { target: "http://127.0.0.1:8000", changeOrigin: false } },
  },
  preview: { port: 5175, host: "127.0.0.1" },
  build: { sourcemap: false },
});
