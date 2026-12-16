// Viewport-sized frames at 200% zoom on a 375 px phone (a 187 px layout), at real size.
//   bash .tide-tools/locked.sh node .tide-tools/captures/v4/zoom-views.mjs
import { closeBrowser, openPage } from "../../shoot.mjs"

const out = new URL("./", import.meta.url).pathname
const { page, problems } = await openPage("/vision/4/", { width: 375, height: 812 })
await page.waitForSelector('[role="grid"]')
await page.evaluate(() => {
  document.documentElement.style.zoom = "2"
})
await page.waitForTimeout(600)

const frames = [
  ["top", 0],
  ["card", 520],
  ["readout", 2300],
  ["queue", 3500],
]
for (const [name, y] of frames) {
  await page.evaluate((top) => window.scrollTo(0, top), y)
  await page.waitForTimeout(250)
  await page.screenshot({ path: `${out}zoomview-${name}.png` })
}
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
console.log(overflow ? "horizontal scroll present" : "no horizontal scroll", problems.join(" ; ") || "console clean")
await closeBrowser()
