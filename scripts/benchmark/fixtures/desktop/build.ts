// A real Bun build of the three parts of the app, as the starter's build makes them; fails when
// `src/` is gone.
import { cp, mkdir } from "node:fs/promises"

const parts = [
  { entry: "./src/main/index.ts", outdir: "./dist/main", target: "node", format: "cjs" },
  { entry: "./src/preload/index.ts", outdir: "./dist/preload", target: "node", format: "cjs" },
  { entry: "./src/renderer/main.ts", outdir: "./dist/renderer", target: "browser", format: "esm" },
] as const

for (const part of parts) {
  const result = await Bun.build({
    entrypoints: [part.entry],
    outdir: part.outdir,
    target: part.target,
    format: part.format,
    naming: part.target === "node" ? "index.cjs" : "main.js",
    external: ["electron"],
  })
  if (!result.success) {
    for (const log of result.logs) console.error(log)
    process.exit(1)
  }
}
await mkdir("./dist/renderer", { recursive: true })
await cp("./src/renderer/index.html", "./dist/renderer/index.html")
await cp("./src/renderer/styles.css", "./dist/renderer/styles.css")
