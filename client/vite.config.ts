import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// O cliente é servido pelo próprio servidor do Vértice, então a build sai em
// client/dist com caminhos relativos.
const { version } = JSON.parse(
  readFileSync(resolve(__dirname, "..", "package.json"), "utf8"),
);

export default defineConfig({
  // A versão vem do package.json: o handshake precisa dizer quem é este cliente.
  define: { __VERSAO__: JSON.stringify(version) },
  root: __dirname,
  base: "./",
  plugins: [react()],
  // Fontes, sons e o worklet do mix-minus ficam em public/: são carregados em
  // tempo de execução, e o worklet roda em outro contexto de áudio — nada disso
  // pode passar pelo bundler.
  publicDir: resolve(__dirname, "public"),
  // O .env fica na raiz do repositório; só as variáveis VITE_* chegam ao cliente.
  envDir: resolve(__dirname, ".."),
  resolve: {
    alias: {
      "@": resolve(__dirname, "src"),
      "@shared": resolve(__dirname, "../shared"),
    },
  },
  build: {
    outDir: resolve(__dirname, "dist"),
    // Separa o bundle de assets/ (sons), que vem de public/ e é servido cru.
    assetsDir: "bundle",
    emptyOutDir: true,
    sourcemap: true,
  },
  server: {
    port: 5173,
    // Os locales moram em shared/, fora do root do cliente.
    fs: { allow: [resolve(__dirname, "..")] },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: [resolve(__dirname, "src/testing/setup.ts")],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
