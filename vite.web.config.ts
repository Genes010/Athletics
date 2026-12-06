import { resolve } from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: "src/renderer",
  base: "./",
  resolve: { alias: { "@": resolve("src/renderer/src") } },
  build: { outDir: resolve("out/web"), emptyOutDir: true },
  plugins: [react()],
});
