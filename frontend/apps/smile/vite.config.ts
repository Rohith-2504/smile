import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The character assets (GLBs) are shared with the Character Lab: one copy, served from its public folder.
export default defineConfig({
  plugins: [react()],
  publicDir: "../character-lab/public",
  server: {
    port: 5174,
    host: "127.0.0.1",
    proxy: { "/api": { target: "http://127.0.0.1:8000", changeOrigin: false } },
  },
  build: { chunkSizeWarningLimit: 1600 },
});
