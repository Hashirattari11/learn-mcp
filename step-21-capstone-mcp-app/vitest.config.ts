import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      // Placeholder connection string: tests that exercise auth/tenant code inject
      // their own fake DB; this only lets modules construct a lazy Pool.
      miniflare: { bindings: { DEV_NEON_URL: "postgresql://test:test@127.0.0.1:5432/test" } },
    }),
  ],
  test: { testTimeout: 30000 },
});