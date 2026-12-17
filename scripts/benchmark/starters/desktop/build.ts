// Builds the three parts of the app into `dist/`: the main process and the preload script with Bun
// (CommonJS, because a sandboxed preload cannot load ES modules; `electron` stays external) and the
// renderer with Vite, which runs the React Compiler. `bun run start` runs the result.
import { build as buildRenderer } from "vite"

for (const part of ["main", "preload"] as const) {
  const result = await Bun.build({
    entrypoints: [`./src/${part}/index.ts`],
    outdir: `./dist/${part}`,
    target: "node",
    format: "cjs",
    naming: "index.cjs",
    external: ["electron"],
  })
  if (!result.success) {
    for (const log of result.logs) console.error(log)
    process.exit(1)
  }
}

await buildRenderer()
