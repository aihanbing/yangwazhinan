import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const packageSource = (name: string) =>
  fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@yangwa/api-composition-root": packageSource("api-composition-root"),
      "@yangwa/authz": packageSource("authz"),
      "@yangwa/content-snapshot-poc": packageSource("content-snapshot-poc"),
      "@yangwa/contracts": packageSource("contracts"),
      "@yangwa/outbox-poc": packageSource("outbox-poc"),
      "@yangwa/safety-rules-poc": packageSource("safety-rules-poc"),
      "@yangwa/test-fixtures": packageSource("test-fixtures"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    reporters: ["default"],
  },
});
