import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { chromium } from "playwright"

const SCRIPT = join(
  import.meta.dir,
  "../src/instructions/claude-5.6/skills/web-design/scripts/capture.mjs",
)

const launch = () => chromium.launch().catch(() => chromium.launch({ channel: "chrome" }))
const browserAvailable = await launch().then(
  async (browser) => {
    await browser.close()
    return true
  },
  () => false,
)

const PAGE = `<!doctype html><html lang="en"><title>Day</title><style>
  body { margin: 0; font: 16px sans-serif }
  h1 { animation: enter 60s }
  @keyframes enter { from { visibility: hidden } to { visibility: visible } }
  .cut { width: 60px; overflow: hidden; white-space: nowrap }
  section { height: 400px }
  .menu { position: fixed; left: 40px; top: 90px; width: 200px; height: 120px; background: #fff }
  .over { position: fixed; left: 0; top: 0; width: 120px; height: 40px; background: #fff }
</style><main>
  <h1>Covered title</h1>
  <p class="cut">A title too long for its box</p>
  <button class="tick" style="width: 20px; height: 20px" aria-label="Tiny"></button>
  <button class="tick" style="width: 20px; height: 20px" aria-label="Small"></button>
  <button style="width: 200px; height: 48px">Under a menu</button>
  <input style="width: 200px; height: 48px">
  <section aria-label="Side"><p>Alone at the top</p></section>
  <div class="over">Message</div>
  <div class="menu"><div role="menu"><button role="menuitem">Edit</button></div></div>
</main><script>addEventListener("mouseup", () => console.error("dropped"))</script>`

describe.skipIf(!browserAvailable)("the capture script of the web design skill", () => {
  let folder = ""

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), "capture-script-"))
    await mkdir(join(folder, "site/week"), { recursive: true })
    await Bun.write(join(folder, "site/index.html"), PAGE)
    await Bun.write(join(folder, "site/week/index.html"), PAGE)
  })
  afterAll(() => rm(folder, { recursive: true, force: true }))

  test("measures a page, sizes its sheet and reports each finding once", async () => {
    const { capture } = await import(SCRIPT)
    const look = await capture({
      browser: await launch(),
      site: join(folder, "site"),
      folder: join(folder, "png"),
    })
    for (const width of [375, 1280]) {
      const page = await look.open("/week/", width, 800)
      await look.measure(page, `week ${width}`)
      await look.shot(page, `week-${width}`)
      await look.drag(page, page.getByText("Alone"), page.getByText("Covered"))
    }
    await look.step("a missing button", () => Promise.reject(new Error("not there")))
    await look.sheet(["week-375", "week-1280"], "week")

    const log = spyOn(console, "log").mockImplementation(() => {})
    await look.done()
    const lines = String(log.mock.calls[0]?.[0]).split("\n")
    log.mockRestore()

    const only = (words: string) => {
      const found = lines.filter((line) => line.includes(words))
      expect(found, `${words} in\n${lines.join("\n")}`).toHaveLength(1)
      return found[0]
    }
    expect(only("wider than its box")).toStartWith("week 375, week 1280: ")
    expect(only("target 20x20")).toEndWith('button.tick "Tiny" and 1 more')
    expect(only("axe critical label")).toStartWith("week 375, week 1280: ")
    expect(only("% is empty")).toContain("section")
    // The message's cover counts; the open menu covers a button on purpose.
    expect(only("covered by")).toEndWith('covered by div.over "Message": h1 "Covered title"')
    expect(only("not there")).toStartWith("a missing button: ")
    // A drag stops before the drop, so the caller captures the page mid-gesture.
    expect(lines.join("\n")).not.toContain("dropped")

    // A PNG's header holds its width and height.
    const header = new DataView(await Bun.file(join(folder, "png/week.png")).arrayBuffer())
    expect([header.getUint32(16), header.getUint32(20)]).toEqual([375 + 8 + 640, 800])
  }, 30_000)
})
