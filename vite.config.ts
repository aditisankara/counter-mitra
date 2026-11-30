import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The web app talks to the local proxy backend (server/index.mjs) for Wispr Flow.
// In dev we proxy /api/* to that backend so the browser never sees the API key.
const API_TARGET = process.env.VITE_API_TARGET || "http://localhost:8787";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": {
        target: API_TARGET,
        changeOrigin: true,
      },
    },
  },
});
