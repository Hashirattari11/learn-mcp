import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
    }),
  ],
  // Durable Objects cold-start and storage writes can exceed Vitest's 5s default.
  test: { testTimeout: 30000 },
});
