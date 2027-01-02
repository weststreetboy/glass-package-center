import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "tailwindcss";
import autoprefixer from "autoprefixer";
import { resolve } from "node:path";

// Corbel 套件中心独立构建链：单独入口、单独输出目录，不触碰套件中心 dist/ 与 Web3 预览页。
export default defineConfig({
  plugins: [react()],
  base: "./",
  css: {
    postcss: {
      plugins: [tailwindcss({ config: resolve(process.cwd(), "tailwind.corbel.config.js") }), autoprefixer()],
    },
  },
  build: {
    outDir: "dist-corbel",
    assetsDir: "assets",
    cssCodeSplit: false,
    rollupOptions: {
      input: resolve(process.cwd(), "corbel.html"),
      output: { manualChunks: undefined },
    },
  },
});
