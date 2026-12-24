import { mkdir, stat } from "node:fs/promises"
import { join } from "node:path"

import { launchBrowser, staticCandidates } from "./axe-scan"

// Screenshots of the built export, for looking at the work: `bun scripts/shots.ts <vision...>`.
// Each vision is opened at the three widths, side by side, and any console error is printed.

const ORIGIN = "http://localhost"
const root = join(import.meta.dirname, "..")
const out = join(root, "out")
const target = join(root, ".next", "shots")
const visions = process.argv.slice(2).map(Number)

await mkdir(target, { recursive: true })
const browser = await launchBrowser()
await Promise.all(
  (visions.length > 0 ? visions : [1, 2, 3, 4, 5]).flatMap((vision) =>
    [375, 768, 1280].map(async (width) => {
      const context = await browser.newContext({ viewport: { width, height: 800 } })
      await context.route(`${ORIGIN}/**`, async (route) => {
        for (const path of staticCandidates(out, new URL(route.request().url()).pathname) ?? [])
          if ((await stat(path).catch(() => undefined))?.isFile() === true)
            return route.fulfill({ path })
        return route.fulfill({ status: 404, body: "" })
      })
      const page = await context.newPage()
      page.on("console", (message) => {
        if (message.type() === "error") console.log(vision, width, message.text())
      })
      page.on("pageerror", (error) => console.log(vision, width, error.message))
      await page.goto(`${ORIGIN}/vision/${vision}/`, { waitUntil: "load" })
      await page.waitForTimeout(3000)
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      if (wide > 0) console.log(`vision ${vision} at ${width}: ${wide}px too wide`)
      await page.screenshot({ path: join(target, `v${vision}-${width}.png`), fullPage: true })
      const week = page
        .getByRole("tab", { name: "Week" })
        .or(page.getByRole("button", { name: /week/i }))
      if (
        await week
          .first()
          .isVisible()
          .catch(() => false)
      ) {
        await week.first().click()
        await page.waitForTimeout(900)
        await page.screenshot({
          path: join(target, `v${vision}-${width}-week.png`),
          fullPage: true,
        })
      }
      await context.close()
    }),
  ),
)
await browser.close()
console.log(target)
