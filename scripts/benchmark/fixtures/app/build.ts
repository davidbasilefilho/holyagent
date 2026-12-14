// Stands in for a project build: copies `public/` to `out/` and writes one page per vision, the
// way a static export lays out its routes (`out/vision/<n>/index.html`).
import { cp, mkdir, rm } from "node:fs/promises"

await rm("out", { recursive: true, force: true })
await cp("public", "out", { recursive: true })
for (const vision of [1, 2, 3, 4, 5]) {
  await mkdir(`out/vision/${vision}`, { recursive: true })
  await cp("public/index.html", `out/vision/${vision}/index.html`)
}
