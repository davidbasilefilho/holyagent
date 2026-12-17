import babel from "@rolldown/plugin-babel"
import react, { reactCompilerPreset } from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// The renderer is loaded from disk (`file://`), so its asset paths are relative.
export default defineConfig({
  base: "./",
  plugins: [react(), babel({ presets: [reactCompilerPreset()] })],
  build: { outDir: "dist/renderer", emptyOutDir: true, target: "esnext" },
})
