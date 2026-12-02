import { svelte } from "@sveltejs/vite-plugin-svelte"
import { fileURLToPath } from "node:url"
import { defineConfig } from "vite"
import { viteSingleFile } from "vite-plugin-singlefile"

// Studio loads the interface as one document with no network access, so
// every script, style, font and image is inlined.
export default defineConfig({
  root: "ui",
  base: "./",
  plugins: [
    svelte({ configFile: fileURLToPath(new URL("./svelte.config.js", import.meta.url)) }),
    viteSingleFile(),
  ],
  build: {
    outDir: "../build/ui",
    emptyOutDir: true,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    target: "es2022",
  },
  server: { port: 5178 },
})
