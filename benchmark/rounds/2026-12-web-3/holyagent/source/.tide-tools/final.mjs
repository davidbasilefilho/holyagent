// Final check: loads every route of the static export at 375, 768 and 1280 px, with and without
// reduced motion, presses Tab a few times, and reports console problems, remote requests and
// horizontal scroll. Writes a light capture per route and width to .tide-tools/captures/final/.
import { mkdirSync } from "node:fs"
import { closeBrowser, openPage } from "./shoot.mjs"

const routes = ["/", "/vision/1/", "/vision/2/", "/vision/3/", "/vision/4/", "/vision/5/"]
const widths = [
  [375, 812],
  [768, 1024],
  [1280, 800],
]
mkdirSync(".tide-tools/captures/final", { recursive: true })
let total = 0
for (const route of routes) {
  for (const [width, height] of widths) {
    for (const reducedMotion of ["no-preference", "reduce"]) {
      const { page, problems, close } = await openPage(route, { width, height }, { reducedMotion })
      await page.waitForTimeout(600)
      for (let i = 0; i < 6; i++) await page.keyboard.press("Tab")
      await page.waitForTimeout(300)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      )
      if (overflow) problems.push("[layout] horizontal scroll present")
      if (reducedMotion === "no-preference") {
        const name = route === "/" ? "home" : route.split("/")[2]
        await page.screenshot({ path: `.tide-tools/captures/final/${name}-${width}.png` })
      }
      for (const line of problems) console.log(`${route} ${width} ${reducedMotion} ${line}`)
      total += problems.length
      await close()
    }
  }
}
await closeBrowser()
console.log(total === 0 ? "all routes clean" : `${total} problems`)
process.exit(total === 0 ? 0 : 1)
