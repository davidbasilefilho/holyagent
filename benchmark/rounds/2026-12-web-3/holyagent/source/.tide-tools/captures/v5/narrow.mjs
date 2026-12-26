// Narrow-width check for Pebble: the three tabs at 320 px (the reflow floor) and at 187 px (a
// 375 px phone at 200% zoom), plus a real 200% zoom of a 1280 px window (a 640 px viewport).
// Writes narrow-<width>-<tab>.png and prints every element that sticks out of the viewport.
//
//   bash .tide-tools/locked.sh node .tide-tools/captures/v5/narrow.mjs
import { openPage, closeBrowser } from "../../shoot.mjs"

const OUT = new URL(".", import.meta.url).pathname
const cases = [
  { width: 320, height: 640 },
  { width: 187, height: 406 },
  { width: 640, height: 400 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
]
let bad = 0

for (const size of cases) {
  const { page, close, problems } = await openPage("/vision/5/", size)
  await page.waitForTimeout(600)
  // The panes are tab panels only while the tab bar shows (one column); side by side they are
  // plain regions and the tab bar is hidden.
  const panels = await page.locator('[role="tabpanel"]').count()
  const tabBar = await page.getByRole("tablist").count()
  console.log(`${size.width}: ${panels} tabpanel roles, ${tabBar} visible tablist`)
  if (size.width >= 720) {
    if (panels !== 0 || tabBar !== 0) bad++
    await close()
    continue
  }
  if (panels !== 3 || tabBar !== 1) bad++
  for (const tab of ["Today", "Focus", "Week"]) {
    await page.getByRole("tab", { name: new RegExp(`^${tab}`) }).click()
    await page.waitForTimeout(500)
    const out = await page.evaluate(() => {
      const width = document.documentElement.clientWidth
      const stuck = []
      for (const el of document.querySelectorAll("main *")) {
        const box = el.getBoundingClientRect()
        if (box.width === 0 || box.height === 0) continue
        // Ignore anything inside a scroller the user can pan (the pile) or an sr-only box.
        if (el.closest("[data-scroll-ok]") || getComputedStyle(el).clip === "rect(0px, 0px, 0px, 0px)")
          continue
        if (box.right > width + 1 || box.left < -1) {
          stuck.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} ${Math.round(box.left)}..${Math.round(box.right)}`)
        }
      }
      return {
        overflow: document.documentElement.scrollWidth > width,
        stuck: stuck.slice(0, 12),
      }
    })
    await page.screenshot({ path: `${OUT}narrow-${size.width}-${tab.toLowerCase()}.png` })
    console.log(`${size.width} ${tab}: page overflow=${out.overflow}; outside viewport: ${out.stuck.join(" | ") || "none"}`)
    if (out.overflow) bad++
  }
  for (const line of problems) {
    console.log(`${size.width} ${line}`)
    bad++
  }
  await close()
}
await closeBrowser()
console.log(bad === 0 ? "narrow: no page overflow, console clean" : `narrow: ${bad} problems`)
process.exit(bad === 0 ? 0 : 1)
