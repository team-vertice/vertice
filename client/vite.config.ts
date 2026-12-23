import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// The client is served by the Vértice server itself, so the build goes to
// client/dist with relative paths.
const { version, minimumVersion } = JSON.parse(
  readFileSync(resolve(__dirname, "..", "package.json"), "utf8"),
);

export default defineConfig({
  // The version comes from package.json: the handshake must say which client this is.
  define: {
    __VERSAO__: JSON.stringify(version),
    __MIN_VERSION__: JSON.stringify(minimumVersion ?? version),
  },
  root: __dirname,
  base: "./",
  plugins: [react()],
  // Fonts, sounds and the mix-minus worklet live in public/: they are loaded at
  // runtime, and the worklet runs in another audio context — none of that
  // can go through the bundler.
  publicDir: resolve(__dirname, "public"),
  // The .env lives at the repository root; only VITE_* variables reach the client.
  envDir: resolve(__dirname, ".."),
  resolve: {
    alias: {
      "@": resolve(__dirname, "src"),
      "@shared": resolve(__dirname, "../shared"),
    },
  },
  build: {
    outDir: resolve(__dirname, "dist"),
    // Separates the assets/ bundle (sounds), which comes from public/ and is served raw.
    assetsDir: "bundle",
    emptyOutDir: true,
    sourcemap: true,
    rollupOptions: {
      output: {
        // Keep the big, stable vendors cacheable without letting one of them
        // turn into a second monolithic chunk. Feature code is split by its
        // own dynamic imports.
        manualChunks(id) {
          if (/\/lib\/theme\/(presets|retro-presets|variants)\.ts$/.test(id))
            return "theme-presets";
          if (/\/stores\/theme\.ts$/.test(id)) return "store-theme";
          if (!id.includes("node_modules")) return undefined;
          if (
            id.includes("/react-dom/") ||
            id.includes("/react/") ||
            id.includes("/scheduler/")
          )
            return "vendor-react";
          if (
            id.includes("i18next") ||
            id.includes("react-i18next")
          )
            return "vendor-i18n";
          if (id.includes("react-icons")) return "vendor-icons";
          if (id.includes("highlight.js")) return "highlight";
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    // The locales live in shared/, outside the client root.
    fs: { allow: [resolve(__dirname, "..")] },
  },
  test: {
    environment: "jsdom",
    globals: true,
    pool: "vmThreads",
    setupFiles: [resolve(__dirname, "src/testing/setup.ts")],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
