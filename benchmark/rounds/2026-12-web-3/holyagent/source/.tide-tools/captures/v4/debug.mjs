import { closeBrowser, openPage } from "../../shoot.mjs"

const { page, problems } = await openPage("/vision/4/", { width: 375, height: 812 })
await page.waitForSelector('[role="grid"]')
await page.evaluate(() => {
  document.documentElement.style.zoom = "2"
})
await page.waitForTimeout(800)
const report = await page.evaluate(() => {
  const root = document.documentElement
  const out = {
    scrollWidth: root.scrollWidth,
    clientWidth: root.clientWidth,
    innerWidth: window.innerWidth,
    bodyScrollWidth: document.body.scrollWidth,
    wide: [],
  }
  for (const el of document.querySelectorAll("body *")) {
    const r = el.getBoundingClientRect()
    if (r.width === 0) continue
    if (r.right > root.clientWidth + 0.5 || r.left < -0.5) {
      out.wide.push(
        `${el.tagName}.${String(el.className).slice(0, 60)} left=${Math.round(r.left)} right=${Math.round(r.right)} w=${Math.round(r.width)} ${(el.textContent ?? "").slice(0, 24)}`,
      )
    }
  }
  out.wide = out.wide.slice(0, 25)
  return out
})
console.log(JSON.stringify(report, null, 1))
console.log(problems.join("\n"))
await closeBrowser()
