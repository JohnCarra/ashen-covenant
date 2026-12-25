import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    exclude: ["tests/e2e/**", "node_modules/**", "dist/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      reportsDirectory: "coverage",
      include: ["src/core/**/*.ts"],
      exclude: ["src/core/index.ts"],
      thresholds: {
        statements: 85,
        branches: 75,
        functions: 88,
        lines: 85,
      },
    },
  },
});
