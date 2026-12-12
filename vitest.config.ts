import { defineConfig } from "vitest/config";

// Tests run in Node against the pure modules (parser, wav, stats, csv). The web
// app's dev server config lives separately in vite.config.ts.
export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["src/**/*.{test,spec}.{ts,tsx}", "server/**/*.{test,spec}.{js,mjs}"],
  },
});
