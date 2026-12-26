import { afterAll, beforeAll, describe, expect, test } from "bun:test"

import { chromium } from "playwright"
import type { Browser, Page } from "playwright"

import { CHANNEL, HOLD_MS } from "../src/frame/protocol.ts"

// The annotation script is the only code that sees a design from inside its frame, so it is run for
// real: built as the export builds it, loaded into a page of its own and driven with the mouse. The
// page is its own parent, so what the script sends to the evaluate page it also receives, which is
// how the test hears it.

const browser = await chromium
  .launch()
  .catch(() => chromium.launch({ channel: "chrome" }))
  .catch(() => undefined)

const built = await Bun.build({
  entrypoints: [new URL("../src/frame/agent.ts", import.meta.url).pathname],
  target: "browser",
})
const agent = await built.outputs[0]?.text()

const PAGE = `<!doctype html><html><body style="margin:0">
  <button id="app" type="button" style="position:absolute;left:20px;top:20px;width:120px;height:40px">Use me</button>
  <div id="card" style="position:absolute;left:300px;top:120px;width:300px;height:160px;background:#eee">Card</div>
</body></html>`

interface Seen {
  readonly messages: Array<{ readonly type: string; readonly [key: string]: unknown }>
  readonly menus: Array<boolean>
  clicks: number
}

declare global {
  interface Window {
    __seen: Seen
    __drawn: () =>
      | { x: number; y: number; width: number; height: number; label: string }
      | undefined
    __pin: () => { dots: number; name: string; words: string; inside: boolean }
    __marks: () => ReadonlyArray<{
      id: string
      shown: boolean
      x: number
      y: number
      clip: string
    }>
  }
}

const CATCH_LAYER = `const attach = Element.prototype.attachShadow
Element.prototype.attachShadow = function (init) {
  const root = attach.call(this, init)
  window.__drawn = () => {
    const box = root.querySelector(".box")
    if (box.hidden) return undefined
    const { x, y, width, height } = box.getBoundingClientRect()
    return { x, y, width, height, label: root.querySelector(".chip").textContent }
  }
  window.__marks = () =>
    [...root.querySelectorAll(".mark")].map((mark) => {
      const { x, y } = mark.getBoundingClientRect()
      const pin = mark.querySelector(".pin")
      return { id: pin?.dataset.id ?? "", shown: !mark.hidden, x, y, clip: mark.style.clipPath }
    })
  window.__pin = () => {
    const pin = root.querySelector(".pin")
    const dots = [...pin.querySelectorAll("i")]
    const edge = pin.getBoundingClientRect()
    const middle = { x: edge.x + edge.width / 2, y: edge.y + edge.height / 2 }
    return {
      dots: dots.length,
      name: pin.getAttribute("aria-label"),
      words: pin.textContent,
      inside: dots.every((dot) => {
        const { x, y, width } = dot.getBoundingClientRect()
        const away = Math.hypot(x + width / 2 - middle.x, y + width / 2 - middle.y)
        return width > 2 && away + width / 2 < edge.width / 2
      }),
    }
  }
  return root
}`

/** A page running the script, with a record of what the script sent and what the design received. */
const open = async (instance: Browser): Promise<Page> => {
  const page = await instance.newPage({ viewport: { width: 900, height: 500 } })
  await page.setContent(PAGE)
  await page.evaluate((channel) => {
    window.__seen = { messages: [], menus: [], clicks: 0 }
    window.addEventListener("message", (event) => {
      const data = event.data as { channel?: string; type: string }
      if (data.channel === channel && ["pick", "pin", "escape"].includes(data.type))
        window.__seen.messages.push(data)
    })
    // Bubble phase, after the script's own capture listeners had their say.
    document.addEventListener("contextmenu", (event) =>
      window.__seen.menus.push(event.defaultPrevented),
    )
    document.getElementById("app")?.addEventListener("click", () => (window.__seen.clicks += 1))
  }, CHANNEL)
  // The script's layer is a closed shadow root, so it is caught as it is made to read the preview.
  await page.addScriptTag({ content: CATCH_LAYER })
  await page.addScriptTag({ content: agent ?? "" })
  return page
}

// A posted message is delivered later, so wait for it: the agent's listener was added first and
// runs before this one, so the message has been handled when this one fires.
const tell = (page: Page, message: Record<string, unknown>) =>
  page.evaluate(
    ([channel, body]) =>
      new Promise<void>((done) => {
        window.addEventListener("message", () => done(), { once: true })
        window.postMessage({ ...(body as object), channel }, "*")
      }),
    [CHANNEL, message] as const,
  )

/** What happened so far, after the messages posted by the last gesture have been delivered. */
const seen = async (page: Page, messages = 0) => {
  await page.waitForFunction((count) => window.__seen.messages.length >= count, messages)
  // A message that should not come would arrive in this turn of the event loop or the next.
  await page.evaluate(() => new Promise((done) => setTimeout(done, 50)))
  return page.evaluate(() => window.__seen)
}

describe.skipIf(browser === undefined || agent === undefined)(
  "the annotation script in a design",
  () => {
    let instance: Browser
    // A busy machine can take longer than one test may to open a cold browser's first page.
    beforeAll(async () => {
      instance = browser as Browser
      await (await open(instance)).close()
    }, 60_000)
    afterAll(() => browser?.close())

    test("handles no gesture until annotating is turned on", async () => {
      const page = await open(instance)
      await page.mouse.click(40, 40)
      await page.mouse.click(400, 200, { button: "right" })
      await page.mouse.move(320, 140)
      await page.mouse.down()
      await page.mouse.move(500, 250, { steps: 5 })
      await page.mouse.up()
      await page.keyboard.press("Alt+Enter")
      await page.keyboard.press("Escape")
      const result = await seen(page)
      // The button got its click, the menu request was left alone and nothing was picked.
      expect(result.clicks).toBe(1)
      expect(result.menus).toEqual([false])
      expect(result.messages).toEqual([])
      expect(
        await page.evaluate(() => getComputedStyle(document.getElementById("app")!).cursor),
      ).toBe("default")
      await page.close()
    })

    test.each(["left", "right"] as const)(
      "picks with a %s click and draws with its drag, from a control too, which hears none of it",
      async (button) => {
        const page = await open(instance)
        await page.evaluate(() => {
          const app = document.getElementById("app")!
          for (const name of ["pointerdown", "mousedown", "pointerup", "mouseup", "dblclick"])
            app.addEventListener(name, () => (window.__seen.clicks += 1))
          app.draggable = true
        })
        await tell(page, { type: "annotate", on: true })
        await page.mouse.click(400, 200, { button })
        await page.mouse.dblclick(40, 40, { button })
        await page.mouse.move(40, 40)
        await page.mouse.down({ button })
        await page.mouse.move(520, 260, { steps: 5 })
        await page.mouse.up({ button })
        const result = await seen(page, 4)
        expect(result.messages.map((message) => message["pick"])).toMatchObject([
          { kind: "component", selector: "#card" },
          { kind: "component", selector: "#app" },
          { kind: "component", selector: "#app" },
          { kind: "area", region: { x: 40, y: 40, width: 480, height: 220 } },
        ])
        expect(result).toMatchObject({ clicks: 0, menus: [] })
        await page.close()
      },
    )

    test("a finger taps to pick, scrolls when it moves, and draws once it was held", async () => {
      const page = await open(instance)
      await tell(page, { type: "annotate", on: true })
      const finger = await page.context().newCDPSession(page)
      const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
        finger.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: type === "touchEnd" ? [] : [{ x, y }],
        })
      await touch("touchStart", 40, 40)
      await touch("touchEnd")
      expect((await seen(page, 1)).messages).toMatchObject([{ pick: { selector: "#app" } }])
      await touch("touchStart", 400, 200)
      await touch("touchMove", 400, 150)
      await touch("touchMove", 400, 100)
      await touch("touchEnd")
      expect((await seen(page)).messages).toHaveLength(1)
      await touch("touchStart", 320, 140)
      await page.waitForTimeout(HOLD_MS + 80)
      await touch("touchMove", 400, 200)
      await touch("touchMove", 520, 260)
      await touch("touchEnd")
      expect((await seen(page, 2)).messages.at(-1)).toMatchObject({
        pick: { kind: "area", region: { x: 320, y: 140, width: 200, height: 120 } },
      })
      expect((await seen(page)).clicks).toBe(0)
      await page.close()
    })

    test("gives the design every gesture back when it is turned off again", async () => {
      const page = await open(instance)
      await tell(page, { type: "annotate", on: true })
      await tell(page, { type: "annotate", on: false })
      await page.mouse.click(400, 200, { button: "right" })
      await page.mouse.click(40, 40)
      const result = await seen(page)
      expect(result.menus).toEqual([false])
      expect(result.clicks).toBe(1)
      expect(result.messages).toEqual([])
      await page.close()
    })

    test("previews under the pointer what a pick there would note, and only while it is on", async () => {
      const page = await open(instance)
      await page.evaluate(() => {
        document.body.insertAdjacentHTML(
          "beforeend",
          `<p id="words" style="position:absolute;left:20px;top:300px;width:600px;margin:0">Short</p>
           <div id="veil" style="position:absolute;inset:0"></div>`,
        )
      })
      const outlined = () => page.evaluate(() => window.__drawn())
      await page.mouse.move(400, 200)
      await page.waitForTimeout(60)
      expect(await outlined()).toBeUndefined()
      await tell(page, { type: "annotate", on: true })
      // The empty layer over the design is looked through.
      await page.mouse.move(410, 200)
      await page.waitForTimeout(60)
      expect(await outlined()).toMatchObject({ x: 300, y: 120, width: 300, height: 160 })
      // Text is as wide as its words, and beside them the pointer means the page.
      await page.mouse.move(30, 308)
      await page.waitForTimeout(60)
      expect((await outlined())?.width).toBeLessThan(80)
      await page.mouse.move(400, 308)
      await page.waitForTimeout(60)
      expect((await outlined())?.label).toBe("Whole page")
      await page.mouse.click(410, 200, { button: "right" })
      expect((await seen(page, 1)).messages).toMatchObject([
        { pick: { selector: "#card", region: { x: 300, y: 120, width: 300, height: 160 } } },
      ])
      await page.close()
    })

    test("previews only what a scrolling container shows, and each shape of a drawing", async () => {
      const page = await open(instance)
      await page.evaluate(() =>
        document.body.insertAdjacentHTML(
          "beforeend",
          `<div style="position:absolute;left:20px;top:100px;width:200px;height:100px;overflow:auto">
             <ul id="long" style="margin:0;height:900px;background:#ddd"><li>One</li></ul></div>
           <svg style="position:absolute;left:640px;top:100px" width="200" height="200">
             <rect id="bar" x="20" y="20" width="40" height="150" /><text x="80" y="60">8</text></svg>`,
        ),
      )
      await tell(page, { type: "annotate", on: true })
      await page.mouse.move(100, 170)
      await page.waitForTimeout(60)
      expect(await page.evaluate(() => window.__drawn())).toMatchObject({ y: 100, height: 100 })
      await page.mouse.move(680, 200)
      await page.waitForTimeout(60)
      expect(await page.evaluate(() => window.__drawn())).toMatchObject({ x: 660, width: 40 })
      await page.close()
    })

    test("picks nothing for a reader, whose pins still open", async () => {
      const page = await open(instance)
      await tell(page, { type: "marks", marks: [{ id: "n1", label: "1", selector: "#card" }] })
      await tell(page, { type: "annotate", on: true, reading: true })
      await page.mouse.click(450, 200, { button: "right" })
      await page.mouse.click(300, 120)
      expect((await seen(page, 1)).messages.map((message) => message.type)).toEqual(["pin"])
      await page.close()
    })

    test("tells the page which note's pin was clicked, only while it is on", async () => {
      const page = await open(instance)
      await tell(page, {
        type: "marks",
        marks: [{ id: "n1", label: "1", region: { x: 300, y: 120, width: 300, height: 160 } }],
      })
      // The pin sits on the top left corner of the note's box.
      await page.mouse.click(300, 120)
      expect((await seen(page)).messages).toEqual([])
      await tell(page, { type: "annotate", on: true })
      await page.mouse.click(300, 120)
      expect((await seen(page, 1)).messages).toMatchObject([
        { type: "pin", id: "n1", anchor: { x: 290, y: 110 } },
      ])
      await page.close()
    })

    test("shows a dot for each note a pin stands for, inside the pin", async () => {
      const page = await open(instance)
      for (const [count, dots] of [
        [2, 2],
        [4, 4],
        [9, 9],
        [30, 9],
      ] as const) {
        await tell(page, {
          type: "marks",
          marks: [{ id: "n1", label: "1", count, selector: "#card" }],
        })
        const pin = await page.evaluate(() => window.__pin())
        expect(pin).toEqual({ dots, name: `Open ${count} notes`, words: "", inside: true })
      }
      await page.close()
    })

    test("keeps a pin in the corner for a note on the whole page or on a component that is gone", async () => {
      const page = await open(instance)
      await tell(page, {
        type: "marks",
        marks: [
          { id: "whole", label: "1" },
          { id: "gone", label: "2", selector: "#closed-dialog" },
        ],
      })
      await tell(page, { type: "annotate", on: true })
      await page.mouse.click(24, 476)
      await page.mouse.click(54, 476)
      expect((await seen(page, 2)).messages).toMatchObject([
        { type: "pin", id: "whole" },
        { type: "pin", id: "gone" },
      ])
      await page.close()
    })

    test("opens a note from the keyboard, and keeps its pin in focus while the design changes", async () => {
      const page = await open(instance)
      await tell(page, { type: "marks", marks: [{ id: "n1", label: "1", selector: "#card" }] })
      await tell(page, { type: "annotate", on: true })
      await page.locator("#app").focus()
      await page.keyboard.press("Tab")
      await page.evaluate(() => {
        document.getElementById("card")!.className = "moved"
      })
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(0))))
      await page.keyboard.press("Enter")
      expect((await seen(page, 1)).messages).toMatchObject([{ type: "pin", id: "n1" }])
      await page.close()
    })

    /** Changes the design, then reads the outlines after the frame that change is drawn in. */
    const marksAfter = async (page: Page, change: () => void) => {
      await page.evaluate(change)
      return page.evaluate(
        () =>
          new Promise<ReturnType<Window["__marks"]>>((done) => {
            requestAnimationFrame(() => setTimeout(() => done(window.__marks())))
          }),
      )
    }

    test("moves an outline with a list that scrolls inside the design, in the same frame", async () => {
      const page = await open(instance)
      await page.evaluate(() => {
        document.body.insertAdjacentHTML(
          "beforeend",
          `<div id="list" style="position:absolute;left:20px;top:200px;width:200px;height:200px;overflow:auto">
             <div style="height:120px"></div><div id="row" style="height:40px;background:#ddd">Row</div>
             <div style="height:900px"></div></div>`,
        )
      })
      await tell(page, { type: "marks", marks: [{ id: "n1", label: "1", selector: "#row" }] })
      expect(await marksAfter(page, () => undefined)).toMatchObject([
        { shown: true, x: 20, y: 320 },
      ])
      expect(
        await marksAfter(page, () => document.querySelector("#list")?.scrollTo(0, 70)),
      ).toMatchObject([{ shown: true, y: 250 }])
      // Scrolled out of the list it is not seen, and it comes back with its row.
      expect(
        await marksAfter(page, () => document.querySelector("#list")?.scrollTo(0, 400)),
      ).toMatchObject([{ shown: false }])
      expect(
        await marksAfter(page, () => document.querySelector("#list")?.scrollTo(0, 0)),
      ).toMatchObject([{ shown: true, y: 320 }])
      await page.close()
    })

    test("draws no outline over a dialog, keeps the part beside it, and leaves the dialog's own", async () => {
      const page = await open(instance)
      await page.evaluate(() => {
        document.body.insertAdjacentHTML(
          "beforeend",
          `<div id="sheet" role="dialog" hidden>
             <div style="position:fixed;inset:0;background:rgba(0,0,0,.4)"></div>
             <div style="position:fixed;z-index:5;left:450px;top:80px;width:300px;height:300px;background:#fff">
               <button id="save" type="button">Save</button></div></div>
           <p id="under" style="position:absolute;left:500px;top:300px;width:100px;height:20px;margin:0;background:#eee">Under</p>`,
        )
      })
      await tell(page, {
        type: "marks",
        marks: [
          { id: "app", label: "1", selector: "#app" },
          { id: "card", label: "2", selector: "#card" },
          { id: "under", label: "3", selector: "#under" },
          { id: "save", label: "4", selector: "#save" },
        ],
      })
      const closed = await marksAfter(page, () => undefined)
      expect(closed.map(({ shown, clip }) => [shown, clip])).toEqual([
        [true, "none"],
        [true, "none"],
        [true, "none"],
        [false, ""],
      ])
      const opened = await marksAfter(page, () =>
        document.querySelector("#sheet")?.removeAttribute("hidden"),
      )
      expect(opened.map(({ shown }) => shown)).toEqual([true, true, false, true])
      // The card runs from 300 to 600 and the dialog starts at 450: its first half stays.
      expect(opened[1]?.clip).toBe('path("M -24 -24 h 174 v 208 h -174 Z")')
      expect(opened[0]?.clip).toBe("none")
      expect(opened[3]?.clip).toBe("none")
      const again = await marksAfter(page, () =>
        document.querySelector("#sheet")?.setAttribute("hidden", ""),
      )
      expect(again.map(({ shown }) => shown)).toEqual(closed.map(({ shown }) => shown))
      expect(again[1]?.clip).toBe("none")
      await page.close()
    })
  },
)
