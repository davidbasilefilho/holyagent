// Local visual-check helper (not part of the app). Builds one Tide vision in an isolated copy of
// the workspace under .preview/ (the other visions replaced by placeholders, so
// their in-progress code cannot break this build), serves the static export and captures it with
// headless Chrome at several widths, reporting console messages, page errors, horizontal overflow
// and any request that leaves localhost.
//
// Usage, from the workspace root:
//   node tools/preview.mjs --vision 3 --build-only   (isolated build + prerendered text; no browser)
//   node tools/preview.mjs --vision 3 [--widths 375,768,1280] [--reduced]
//        [--script /path/to/interact.mjs] [--out /path/to/shots] [--no-build]
//   node tools/preview.mjs --vision all      (captures the workspace's own out/ after `bun run build`)
//
// An interaction script exports `default async function (page, { width, shot, log })`; it runs
// after the first screenshot at each width. `await shot(name)` saves a viewport screenshot,
// `await shot(name, { fullPage: true })` a full-page one; `log(...)` adds a line to the report.

import { spawnSync } from "node:child_process"
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { createServer } from "node:http"
import { createRequire } from "node:module"
import { extname, join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

const require = createRequire("/opt/node22/lib/node_modules/")
const { chromium } = require("playwright")

const WORKSPACE = resolve(import.meta.dirname, "..")
const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const value = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}

const vision = value("vision", "")
const all = vision === "all"
if (!all && !/^[1-5]$/.test(vision)) {
  console.error("--vision must be 1 to 5 or all")
  process.exit(2)
}
const widths = value("widths", "375,768,1280").split(",").map(Number)
const reduced = flag("reduced")
const outDir = resolve(value("out", join(WORKSPACE, ".preview", "shots", vision)))
const script = value("script", "")
// The copy lives in the workspace's hidden .preview/ folder (git-ignored, and skipped by the
// TypeScript include globs), so it resolves the workspace's node_modules and lockfile by walking up.
const dest = all ? WORKSPACE : join(WORKSPACE, ".preview", `vision-${vision}`)

mkdirSync(outDir, { recursive: true })

if (!all && !flag("no-build")) {
  mkdirSync(dest, { recursive: true })
  rmSync(join(dest, "app"), { recursive: true, force: true })
  for (const name of ["app", "next.config.ts", "tsconfig.json", "package.json", "next-env.d.ts"]) {
    cpSync(join(WORKSPACE, name), join(dest, name), { recursive: true })
  }
  for (const other of ["1", "2", "3", "4", "5"]) {
    if (other === vision) continue
    const dir = join(dest, "app", "vision", other)
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    writeFileSync(
      join(dir, "page.tsx"),
      `import { Placeholder } from "../../placeholder"\nexport default function Vision() {\n  return <Placeholder number={${other}} />\n}\n`,
    )
  }
  const build = spawnSync("bun", ["run", "build"], { cwd: dest, encoding: "utf8" })
  const output = `${build.stdout}\n${build.stderr}`
  writeFileSync(join(outDir, "build.log"), output)
  if (build.status !== 0) {
    console.log(`BUILD FAILED (log: ${join(outDir, "build.log")})`)
    console.log(output.split("\n").slice(-60).join("\n"))
    process.exit(1)
  }
  console.log("build ok")
  if (flag("build-only")) {
    const html = readFileSync(join(dest, "out", "vision", vision, "index.html"), "utf8")
    const text = html
      .replace(/<script[\s\S]*?<\/script>/g, "")
      .replace(/<style[\s\S]*?<\/style>/g, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
    console.log(
      `prerendered text of /vision/${vision}/ (first 1500 chars):\n${text.slice(0, 1500)}`,
    )
    process.exit(0)
  }
}

const root = join(dest, "out")
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain",
  ".json": "application/json",
}
const server = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url ?? "/", "http://x").pathname)
  let file = join(root, path)
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html")
  if (!existsSync(file) && existsSync(`${file}.html`)) file = `${file}.html`
  if (!existsSync(file)) {
    response.writeHead(404)
    response.end("not found")
    return
  }
  response.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" })
  response.end(readFileSync(file))
})
await new Promise((done) => server.listen(0, "127.0.0.1", done))
const base = `http://127.0.0.1:${server.address().port}`

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true })
const report = []
const routes = all
  ? ["/", "/vision/1/", "/vision/2/", "/vision/3/", "/vision/4/", "/vision/5/"]
  : [`/vision/${vision}/`]
const interact = script ? (await import(pathToFileURL(resolve(script)).href)).default : null

for (const path of routes) {
  for (const width of widths) {
    const context = await browser.newContext({
      viewport: { width, height: width < 600 ? 812 : 900 },
      reducedMotion: reduced ? "reduce" : "no-preference",
      deviceScaleFactor: 1,
    })
    const page = await context.newPage()
    const tag = `${path.replaceAll("/", "") || "home"}-w${width}${reduced ? "-reduced" : ""}`
    page.on("console", (message) => {
      if (["error", "warning", "warn"].includes(message.type())) {
        report.push(`[${tag}] console.${message.type()}: ${message.text()}`)
      }
    })
    page.on("pageerror", (error) => report.push(`[${tag}] pageerror: ${error.message}`))
    page.on("request", (request) => {
      if (!request.url().startsWith(base) && !request.url().startsWith("data:")) {
        report.push(`[${tag}] external request: ${request.url()}`)
      }
    })
    await page.goto(`${base}${path}`, { waitUntil: "networkidle" })
    await page.waitForTimeout(1500)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    if (overflow > 0) report.push(`[${tag}] horizontal page overflow: ${overflow}px`)
    const first = join(outDir, `${tag}.png`)
    await page.screenshot({ path: first, fullPage: true })
    report.push(`[${tag}] screenshot ${first}`)
    if (interact) {
      let count = 0
      const shot = async (name, options = {}) => {
        count += 1
        const file = join(outDir, `${tag}-${String(count).padStart(2, "0")}-${name}.png`)
        await page.screenshot({ path: file, ...options })
        report.push(`[${tag}] screenshot ${file}`)
      }
      const log = (...parts) => report.push(`[${tag}] ${parts.join(" ")}`)
      try {
        await interact(page, { width, shot, log, base })
      } catch (error) {
        report.push(`[${tag}] interaction script failed: ${error.stack ?? error}`)
      }
    }
    await context.close()
  }
}

await browser.close()
server.close()
console.log(report.join("\n"))
