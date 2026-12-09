import { defineConfig } from "vite";

// GitHub Pages serves this project site from /snake-mat/.
// The dev server keeps "/" so local URLs stay short.
export default defineConfig(({ command }) => ({
  base: command === "build" ? "/snake-mat/" : "/",
}));
