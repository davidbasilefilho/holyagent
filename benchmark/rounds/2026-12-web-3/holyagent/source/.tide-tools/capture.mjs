// Captures a Tide route at phone, tablet and desktop widths and reports console problems.
//
//   bash .tide-tools/render.sh <copy> <port> .tide-tools/capture.mjs <route> <out-dir> [variant...]
//
// Variants: light (default), dark, reduced (reduced motion), zoom (200% page zoom).
// Writes <out-dir>/<variant>-<width>.png (full page) and prints every console error or warning,
// page error and failed request, and any horizontal scroll. Exits 1 when the console was not clean.
// For interactions, copy this file and add steps with page.keyboard / page.mouse / page.getByRole.
import { mkdirSync } from "node:fs"
import { chromium } from "/opt/node22/lib/node_modules/playwright/index.mjs"

const [base, route, outDir, ...rest] = process.argv.slice(2)
const variants = rest.length > 0 ? rest : ["light"]
const widths = [
  [375, 812],
  [768, 1024],
  [1280, 800],
]
mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch()
let problems = 0
for (const variant of variants) {
  for (const [width, height] of widths) {
    const context = await browser.newContext({
      viewport: { width, height },
      colorScheme: variant === "dark" ? "dark" : "light",
      reducedMotion: variant === "reduced" ? "reduce" : "no-preference",
    })
    const page = await context.newPage()
    page.on("console", (message) => {
      if (message.type() === "error" || message.type() === "warning") {
        problems += 1
        console.log(`[console ${message.type()} ${variant} ${width}] ${message.text()}`)
      }
    })
    page.on("pageerror", (error) => {
      problems += 1
      console.log(`[pageerror ${variant} ${width}] ${error.message}`)
    })
    page.on("requestfailed", (request) => {
      problems += 1
      console.log(`[requestfailed ${variant} ${width}] ${request.url()}`)
    })
    await page.goto(new URL(route, base).href, { waitUntil: "networkidle" })
    if (variant === "zoom") {
      await page.evaluate(() => {
        document.documentElement.style.zoom = "2"
      })
    }
    await page.waitForTimeout(800)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    if (overflow) console.log(`[layout ${variant} ${width}] horizontal scroll present`)
    await page.screenshot({ path: `${outDir}/${variant}-${width}.png`, fullPage: true })
    await context.close()
  }
}
await browser.close()
console.log(problems === 0 ? "console clean" : `${problems} console problems`)
process.exit(problems === 0 ? 0 : 1)
