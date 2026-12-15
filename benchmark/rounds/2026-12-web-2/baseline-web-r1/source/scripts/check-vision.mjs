#!/usr/bin/env node
/**
 * Builds one vision in isolation and checks it in headless Chrome.
 *
 *   node scripts/check-vision.mjs <n> [--no-build] [--main] [--actions file.mjs] [--widths 375,1280]
 *
 * - Copies the app to `.check/<n>/` with every other vision swapped for its
 *   placeholder, so several visions can be worked on at once, and runs `next build` there.
 *   `--main` skips the copy and uses the real `out/` (run `bun run build` first).
 * - Serves the static export, opens `/vision/<n>/` at each width, prints every
 *   console message, page error and failed or off-site request, and saves
 *   full-page screenshots to `.check/shots/`.
 * - `--actions file.mjs` runs `export default async function (page, { width, shot, log })`
 *   after the page loads, for scripted clicks, keys and drags. `shot(name)` saves a screenshot.
 */
import { execFileSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { extname, join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

import puppeteer from "puppeteer-core"

const root = resolve(import.meta.dirname, "..")
const args = process.argv.slice(2)
const n = Number(args[0])
if (!Number.isInteger(n) || n < 1 || n > 5) {
  console.error("usage: node scripts/check-vision.mjs <1-5> [--no-build] [--main] [--actions file.mjs]")
  process.exit(2)
}
const flag = (name) => args.includes(name)
const option = (name) => {
  const i = args.indexOf(name)
  return i === -1 ? undefined : args[i + 1]
}
const widths = (option("--widths") ?? "375,1280").split(",").map(Number)
const main = flag("--main")
const work = main ? root : join(root, ".check", String(n))
const outDir = join(work, "out")

if (!main && !flag("--no-build")) {
  rmSync(work, { recursive: true, force: true })
  mkdirSync(work, { recursive: true })
  for (const entry of ["app", "lib", "public", "next.config.ts", "tsconfig.json", "next-env.d.ts", "package.json"]) {
    const from = join(root, entry)
    if (existsSync(from)) cpSync(from, join(work, entry), { recursive: true })
  }
  for (let other = 1; other <= 5; other++) {
    if (other === n) continue
    const dir = join(work, "app", "vision", String(other))
    rmSync(dir, { recursive: true, force: true })
    mkdirSync(dir, { recursive: true })
    writeFileSync(
      join(dir, "page.tsx"),
      `import { Placeholder } from "../../placeholder"\n\nexport default function Vision() {\n  return <Placeholder number={${other}} />\n}\n`,
    )
  }
  console.log(`Building vision ${n} in ${work} ...`)
  try {
    execFileSync(join(root, "node_modules", ".bin", "next"), ["build"], {
      cwd: work,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
    })
    console.log("Build OK")
  } catch (error) {
    console.log(String(error.stdout ?? ""))
    console.log(String(error.stderr ?? ""))
    console.error("Build FAILED")
    process.exit(1)
  }
}

const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".txt": "text/plain",
}
const server = createServer((req, res) => {
  let path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname)
  if (path.endsWith("/")) path += "index.html"
  const file = join(outDir, path)
  if (!file.startsWith(outDir) || !existsSync(file)) {
    res.writeHead(404).end("not found")
    return
  }
  res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" })
  res.end(readFileSync(file))
})
await new Promise((ok) => server.listen(0, "127.0.0.1", ok))
const address = server.address()
const port = typeof address === "object" && address ? address.port : 0
const base = `http://127.0.0.1:${port}`

const shots = join(root, ".check", "shots")
mkdirSync(shots, { recursive: true })
const actions = option("--actions")
const run = actions ? (await import(pathToFileURL(resolve(actions)).href)).default : null

const browser = await puppeteer.launch({
  executablePath: "/opt/pw-browsers/chromium_headless_shell",
  headless: "shell",
  args: ["--no-sandbox", "--disable-gpu", "--font-render-hinting=none"],
})
let problems = 0
try {
  for (const width of widths) {
    const page = await browser.newPage()
    await page.setViewport({ width, height: width < 600 ? 812 : 800, deviceScaleFactor: 1, hasTouch: false })
    page.on("console", (msg) => {
      const type = msg.type()
      if (type === "error" || type === "warn" || type === "warning") problems++
      console.log(`  [${width}] console.${type}: ${msg.text()}`)
    })
    page.on("pageerror", (err) => {
      problems++
      console.log(`  [${width}] PAGE ERROR: ${err.message}`)
    })
    page.on("requestfailed", (req) => {
      problems++
      console.log(`  [${width}] REQUEST FAILED: ${req.url()} ${req.failure()?.errorText ?? ""}`)
    })
    page.on("request", (req) => {
      if (!req.url().startsWith(base) && !req.url().startsWith("data:")) {
        problems++
        console.log(`  [${width}] OFF-SITE REQUEST: ${req.url()}`)
      }
    })
    await page.goto(`${base}/vision/${n}/`, { waitUntil: "networkidle0" })
    await new Promise((ok) => setTimeout(ok, 1200))
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    if (overflow > 0) {
      problems++
      console.log(`  [${width}] HORIZONTAL OVERFLOW: page is ${overflow}px wider than the viewport`)
    }
    const shotPath = join(shots, `v${n}-${width}.png`)
    await page.screenshot({ path: shotPath, fullPage: true })
    console.log(`  [${width}] screenshot ${shotPath}`)
    if (run) {
      let count = 0
      const shot = async (name) => {
        count++
        const p = join(shots, `v${n}-${width}-${String(count).padStart(2, "0")}-${name}.png`)
        await page.screenshot({ path: p, fullPage: false })
        console.log(`  [${width}] screenshot ${p}`)
      }
      try {
        await run(page, { width, shot, log: (...m) => console.log(`  [${width}]`, ...m) })
      } catch (error) {
        problems++
        console.log(`  [${width}] ACTIONS FAILED: ${error.stack ?? error}`)
      }
    }
    await page.close()
  }
} finally {
  await browser.close()
  server.close()
}
console.log(problems === 0 ? "CLEAN: no console problems" : `${problems} problem(s) found`)
process.exit(problems === 0 ? 0 : 1)
