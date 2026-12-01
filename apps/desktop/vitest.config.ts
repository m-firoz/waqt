import { defineConfig } from "vitest/config";

// Unit tests for the desktop app's non-UI code (storage etc.), run in Node.
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
});
