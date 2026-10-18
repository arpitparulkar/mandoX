import { defineConfig } from "vitest/config";
import { resolve } from "node:path";

export default defineConfig({
  cacheDir: "./work/vite-cache",
  resolve: { alias: { "@": resolve(process.cwd(), "src") } },
  test: { environment: "node", setupFiles: ["./tests/setup.ts"], pool: "threads" },
});
