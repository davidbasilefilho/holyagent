import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { chromium } from "playwright"

const SCRIPT = join(
  import.meta.dir,
  "../src/instructions/claude-5.6/skills/gui-design/scripts/capture.mjs",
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
  .card { width: 200px; height: 60px; margin: 0; border: 1px solid #ccc }
  .menu button { padding: 0 14px }
  .tight { padding: 0 2px; border: 1px solid; transition: color 0.1s }
  .line { border: 0; border-bottom: 1px solid; background: none }
  small { font-weight: 300 }
  .over { position: fixed; left: 0; top: 0; width: 120px; height: 40px; background: #fff }
</style><main>
  <h1>Covered title</h1>
  <p class="cut">A title too long for its box</p>
  <button class="tick" style="width: 20px; height: 20px" aria-label="Tiny"></button>
  <button class="tick" style="width: 20px; height: 20px" aria-label="Small"></button>
  <button style="width: 200px; height: 48px">Under a menu</button>
  <input style="width: 200px; height: 48px">
  <section aria-label="Side"><p>Alone at the top</p>
    <ul><li id="with"><button class="tight">Has a menu</button></li><li><button class="tight">Has none</button></li></ul>
    <input class="line" aria-label="Line"><small>Thin words</small></section>
  <div class="card"><p class="card">In a box</p></div><p class="card">Two</p><button class="card"><b>Three</b> <i>3</i></button>
  <p class="card" style="position: absolute">Placed on a grid</p>
  <div class="over">Message</div>
  <div class="menu"><div role="menu"><button role="menuitem">Edit</button></div></div>
</main><script>
  document.querySelector("#with").addEventListener("contextmenu", (event) => event.preventDefault())
  addEventListener("mouseup", () => console.error("dropped"))
  addEventListener("touchend", () => console.error("finger lifted"))
</script>`

describe.skipIf(!browserAvailable)("the capture script of the gui design skill", () => {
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
      const drop = await look.drag(page, page.getByText("Alone"), page.getByText("Covered"))
      if (width === 375) await drop()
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
    expect(only("boxes hold")).toEndWith(
      "4 boxes hold the content, 1 of them inside another: div.card, p.card, button.card",
    )
    expect(only("label under 12")).toEndWith('button.tight "Has a menu" and 1 more')
    expect(only("only a line under it")).toEndWith('input.line "Line"')
    expect(only("thin text")).toEndWith('small "Thin words"')
    expect(lines.filter((line) => line.includes("no transition")).join()).not.toContain("tight")
    // The message's cover counts; the open menu covers a button on purpose.
    expect(only("covered by")).toEndWith('covered by div.over "Message": h1 "Covered title"')
    expect(only("not there")).toStartWith("a missing button: ")
    // A phone drags by finger; a drag stops before the drop, so it can be captured mid-gesture.
    expect(only("finger lifted")).toStartWith("/week/ at 375: ")
    expect(lines.join("\n")).not.toContain("dropped")

    // A PNG's header holds its width and height.
    const header = new DataView(await Bun.file(join(folder, "png/week.png")).arrayBuffer())
    expect([header.getUint32(16), header.getUint32(20)]).toEqual([375 + 8 + 640, 800])
  }, 30_000)

  test("covers a page at every size and condition that changes it", async () => {
    await Bun.write(
      join(folder, "site/plain/index.html"),
      `<!doctype html><html lang="en"><title>Plain</title><style>
        body { font: 16px sans-serif }
        @media (prefers-color-scheme: dark) { body { background: #000; color: #fff } }
      </style><h1>Plain</h1><p></p><script>
        document.querySelector("p").textContent = new Date().getHours() < 6 ? "Night" : "Day"
      </script>`,
    )
    // `bun test` keeps its own clock in UTC, and the browser it starts has to read the same one.
    process.env["TZ"] = "UTC"
    const { capture } = await import(SCRIPT)
    const look = await capture({
      browser: await launch(),
      site: join(folder, "site"),
      folder: join(folder, "png"),
    })
    await look.cover("/plain/", "plain")
    await look.cover("/week/", "covered")
    const log = spyOn(console, "log").mockImplementation(() => {})
    await look.done()
    const lines = String(log.mock.calls[0]?.[0]).split("\n")
    log.mockRestore()

    const shown = (name: string) =>
      lines.find((line) => line.includes(`${name}.png shows `))?.split(" shows ")[1]
    expect(shown("plain")).toBe("375, 768, 1280")
    // Its two lines sit at the top, and the rest of the view shows only the page.
    expect(lines.filter((line) => line.includes("is bare")).join()).toContain("plain")
    // Its text keeps its size and it reads the same late in the day, so neither is shown again.
    const night = new Date().getHours() < 6 ? "late" : "night"
    expect(shown("plain-more")).toBe(
      ["560, 1024, 1440, 1920, entry, dark, reduced motion", night].join(", "),
    )
    expect(shown("covered-more")).toBe("560, 1024, 1440, 1920, entry, reduced motion")
    expect(lines.filter((line) => line.includes("less motion is asked for"))).toEqual([
      "/week/ at 1280: animations that run although less motion is asked for: 1",
    ])
    expect(lines.filter((line) => line.includes("no context menu"))).toEqual([
      'covered 1280: no context menu on 1 items with actions: "Has none"',
    ])
    expect(await Bun.file(join(folder, "png/covered-more.png")).exists()).toBe(true)
  }, 60_000)

  test("counts filled, bordered and nested boxes even on a small page, ignoring transparent borders", async () => {
    await Bun.write(
      join(folder, "site/boxes/index.html"),
      `<!doctype html><html lang="en"><title>Boxes</title><style>
        body { margin: 0; background: #fff; font: 16px sans-serif }
        .filled { width: 320px; height: 140px; padding: 12px; background: #f3f4f6 }
        .framed { width: 220px; height: 60px; border: 1px solid #cbd5e1 }
        .ghost { width: 220px; height: 60px; border: 1px solid transparent }
      </style><main>
        <section class="filled"><div class="framed">Nested</div></section>
        <div class="ghost">Not visibly bordered</div>
        <input style="width: 220px; height: 48px" aria-label="Amount">
      </main>`,
    )
    const { capture } = await import(SCRIPT)
    const look = await capture({
      browser: await launch(),
      site: join(folder, "site"),
      folder: join(folder, "png"),
    })
    const page = await look.open("/boxes/", 1280, 800)
    await look.measure(page, "boxes 1280")
    await page.context().close()

    const log = spyOn(console, "log").mockImplementation(() => {})
    await look.done()
    const lines = String(log.mock.calls[0]?.[0]).split("\n")
    log.mockRestore()

    expect(lines.filter((line) => line.includes("boxes hold"))).toEqual([
      "boxes 1280: 2 boxes hold the content, 1 of them inside another: section.filled, div.framed",
    ])
  }, 30_000)
})
