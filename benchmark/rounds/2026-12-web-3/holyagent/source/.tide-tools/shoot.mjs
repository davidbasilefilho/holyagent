// Renders pages of the static export (`out/`, made by `bun run build`) in headless Chromium without
// any server: every request to http://tide.test is answered from the out/ folder by Playwright's
// request routing, and any other request is refused and reported (Tide must load nothing remote).
//
//   node .tide-tools/shoot.mjs <route> <out-dir> [variant...]
//
// Variants: light (default), dark, reduced (reduced motion), zoom (200% page zoom).
// Writes <out-dir>/<variant>-<width>.png (full page) at 375, 768 and 1280 px, prints every console
// error or warning, page error, refused request and horizontal scroll. Exits 1 if anything printed.
//
// For interactions, import { openPage } from this file in your own script:
//   const { page, close, problems } = await openPage("/vision/1/", { width: 375, height: 812 })
import { readFile } from "node:fs/promises"
import { mkdirSync } from "node:fs"
import { extname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { chromium } from "/opt/node22/lib/node_modules/playwright/index.mjs"

const OUT = resolve(fileURLToPath(import.meta.url), "../../out")
const ORIGIN = "http://tide.test"
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain",
  ".json": "application/json",
}

let browser = null

/** Opens a route of the export in a fresh context and collects console problems. */
export async function openPage(route, viewport, options = {}) {
  browser ??= await chromium.launch()
  const context = await browser.newContext({
    viewport,
    colorScheme: options.colorScheme ?? "light",
    reducedMotion: options.reducedMotion ?? "no-preference",
  })
  const problems = []
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== ORIGIN) {
      problems.push(`[remote request refused] ${url.href}`)
      return route.abort()
    }
    let path = decodeURIComponent(url.pathname)
    if (path.endsWith("/")) path += "index.html"
    try {
      const body = await readFile(join(OUT, path))
      return route.fulfill({
        status: 200,
        body,
        contentType: TYPES[extname(path)] ?? "application/octet-stream",
      })
    } catch {
      problems.push(`[404] ${url.pathname}`)
      return route.fulfill({ status: 404, body: "not found" })
    }
  })
  const page = await context.newPage()
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") {
      problems.push(`[console ${message.type()}] ${message.text()}`)
    }
  })
  page.on("pageerror", (error) => problems.push(`[pageerror] ${error.message}`))
  await page.goto(ORIGIN + route, { waitUntil: "networkidle" })
  return { page, context, problems, close: () => context.close() }
}

export async function closeBrowser() {
  await browser?.close()
  browser = null
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const [route, outDir, ...rest] = process.argv.slice(2)
  const variants = rest.length > 0 ? rest : ["light"]
  const widths = [
    [375, 812],
    [768, 1024],
    [1280, 800],
  ]
  mkdirSync(outDir, { recursive: true })
  let count = 0
  for (const variant of variants) {
    for (const [width, height] of widths) {
      const { page, problems, close } = await openPage(
        route,
        { width, height },
        {
          colorScheme: variant === "dark" ? "dark" : "light",
          reducedMotion: variant === "reduced" ? "reduce" : "no-preference",
        },
      )
      if (variant === "zoom") {
        await page.evaluate(() => {
          document.documentElement.style.zoom = "2"
        })
      }
      await page.waitForTimeout(800)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      )
      if (overflow) problems.push("[layout] horizontal scroll present")
      await page.screenshot({ path: `${outDir}/${variant}-${width}.png`, fullPage: true })
      for (const line of problems) console.log(`${variant} ${width} ${line}`)
      count += problems.length
      await close()
    }
  }
  await closeBrowser()
  console.log(count === 0 ? "clean" : `${count} problems`)
  process.exit(count === 0 ? 0 : 1)
}
