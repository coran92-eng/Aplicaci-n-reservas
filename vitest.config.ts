import { defineConfig } from "vitest/config";

// Solo pruebas unitarias; las de e2e/ son de Playwright (npm run test:e2e).
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
  },
});
