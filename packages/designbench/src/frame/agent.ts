// The annotation script the export adds to every served design page. It runs inside the sandboxed
// frame, so it is the only code that can see the design's elements: it tells the evaluate page what
// a pointer gesture picked and draws the saved notes, and otherwise leaves the design alone.
import { CHANNEL, isToFrame, kindLabel, kindOf, patternOf } from "./protocol.ts"
import type { Box, FromFrame, Mark, Pick } from "./protocol.ts"

const ACCENT = "#e4572e"
const DRAG_PX = 6
const LONG_PRESS_MS = 450

const send = (message: Omit<FromFrame, "channel"> & { readonly type: FromFrame["type"] }) =>
  window.parent.postMessage({ ...message, channel: CHANNEL }, "*")

/** The layer the script draws in, kept out of the design's styles by a shadow root. */
const host = document.createElement("designbench-layer")
const root = host.attachShadow({ mode: "closed" })
root.innerHTML = `<style>
  :host { all: initial; position: absolute; inset: 0 auto auto 0; z-index: 2147483647; pointer-events: none; }
  .box { position: absolute; box-sizing: border-box; border: 2px solid ${ACCENT}; border-radius: 4px;
    background: color-mix(in srgb, ${ACCENT} 10%, transparent); transition: all 120ms cubic-bezier(.2,.8,.2,1); }
  .box[hidden] { display: none; }
  .chip { position: absolute; left: -2px; top: -26px; padding: 2px 8px; border-radius: 6px; white-space: nowrap;
    background: ${ACCENT}; color: #fff; font: 600 12px/20px system-ui, sans-serif; }
  .mark { position: absolute; box-sizing: border-box; border: 2px dashed ${ACCENT}; border-radius: 4px; }
  .pin { position: absolute; left: -12px; top: -12px; width: 24px; height: 24px; border-radius: 12px; display: grid;
    place-items: center; background: ${ACCENT}; color: #fff; font: 700 12px/1 system-ui, sans-serif;
    box-shadow: 0 2px 6px rgb(0 0 0 / .3); }
</style><div class="marks"></div><div class="box" hidden><span class="chip"></span></div>`
const hover = root.querySelector<HTMLDivElement>(".box")
const chip = root.querySelector<HTMLSpanElement>(".chip")
const marksLayer = root.querySelector<HTMLDivElement>(".marks")

let annotating = false
let marks: ReadonlyArray<Mark> = []

const viewport = () => ({ width: window.innerWidth, height: window.innerHeight })

const documentBox = (element: Element): Box => {
  const rect = element.getBoundingClientRect()
  return {
    x: Math.round(rect.left + window.scrollX),
    y: Math.round(rect.top + window.scrollY),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  }
}

const INLINE = new Set(["SPAN", "STRONG", "EM", "B", "I", "SMALL", "MARK", "SUB", "SUP", "BR"])
const INTERACTIVE = "a,button,input,select,textarea,label,summary,[role=button],[role=tab],[role=link]"

/** The component a pointer is over: an inline run of text or a piece of an icon stands for its owner. */
const componentAt = (target: EventTarget | null): Element | null => {
  if (!(target instanceof Element)) return null
  if (target === document.documentElement || target === document.body) return null
  const interactive = target.closest(INTERACTIVE)
  if (interactive !== null) return interactive
  const svg = target.closest("svg")
  if (svg !== null) return svg
  let element: Element = target
  while (INLINE.has(element.tagName) && element.parentElement !== null)
    element = element.parentElement
  return element === document.body ? null : element
}

const looksLikeCard = (element: Element): boolean => {
  if (element.tagName === "ARTICLE") return true
  const style = getComputedStyle(element)
  const framed = style.boxShadow !== "none" || style.borderStyle !== "none"
  const siblings = element.parentElement?.children ?? []
  const alike = [...siblings].filter(
    (sibling) => sibling !== element && sibling.className === element.className,
  )
  return framed && element.className !== "" && alike.length >= 2
}

const nameOf = (element: Element): string => {
  const pattern = patternOf(element.tagName, element.getAttribute("role"), looksLikeCard(element))
  const label =
    element.getAttribute("aria-label") ??
    element.getAttribute("alt") ??
    element.querySelector("h1,h2,h3,h4,h5,h6")?.textContent ??
    (element instanceof HTMLElement ? element.innerText : element.textContent) ??
    ""
  const words = label.replaceAll(/\s+/g, " ").trim()
  const short = words.length > 40 ? `${words.slice(0, 39)}…` : words
  return short === "" ? kindLabel(pattern) : `${kindLabel(pattern)} "${short}"`
}

/** The shortest selector, from the element upward, that finds exactly this element. */
const selectorOf = (element: Element): string => {
  if (element.id !== "" && document.querySelectorAll(`#${CSS.escape(element.id)}`).length === 1)
    return `#${CSS.escape(element.id)}`
  const parts: Array<string> = []
  let current: Element | null = element
  while (current !== null && current !== document.body && parts.length < 8) {
    const tag = current.tagName.toLowerCase()
    const parent: Element | null = current.parentElement
    const same = parent === null ? [] : [...parent.children].filter((child) => child.tagName === current?.tagName)
    parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(current) + 1})` : tag)
    const selector = parts.join(" > ")
    if (document.querySelectorAll(selector).length === 1) return selector
    current = parent
  }
  return ["body", ...parts].join(" > ")
}

const showBox = (box: Box, label: string) => {
  if (hover === null || chip === null) return
  hover.hidden = false
  Object.assign(hover.style, {
    left: `${box.x}px`,
    top: `${box.y}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
  })
  chip.textContent = label
}

const hideBox = () => {
  if (hover !== null) hover.hidden = true
}

const pageBox = (): Box => ({
  x: window.scrollX,
  y: window.scrollY,
  width: document.documentElement.clientWidth,
  height: window.innerHeight,
})

/** What the pointer is over right now, as the gesture would pick it without dragging. */
const describe = (target: EventTarget | null) => {
  const element = componentAt(target)
  const box = element === null ? null : documentBox(element)
  const kind = kindOf(false, box, viewport())
  return { element, box, kind }
}

const pickAt = (target: EventTarget | null, x: number, y: number): Pick => {
  const { element, box, kind } = describe(target)
  if (kind === "page" || element === null || box === null)
    return { kind: "page", element: "Whole page", anchor: { x, y } }
  return {
    kind: "component",
    element: nameOf(element),
    selector: selectorOf(element),
    pattern: patternOf(element.tagName, element.getAttribute("role"), looksLikeCard(element)),
    region: box,
    anchor: { x, y },
  }
}

// ---- Gestures ----

interface Press {
  readonly id: number
  readonly x: number
  readonly y: number
  readonly annotate: boolean
  dragged: boolean
  timer: number | undefined
}

let press: Press | null = null
let swallowClick = false

const areaBetween = (from: { x: number; y: number }, to: { x: number; y: number }): Box => ({
  x: Math.round(Math.min(from.x, to.x) + window.scrollX),
  y: Math.round(Math.min(from.y, to.y) + window.scrollY),
  width: Math.max(1, Math.round(Math.abs(to.x - from.x))),
  height: Math.max(1, Math.round(Math.abs(to.y - from.y))),
})

const begin = (event: PointerEvent, annotate: boolean) => {
  press = { id: event.pointerId, x: event.clientX, y: event.clientY, annotate, dragged: false, timer: undefined }
  if (annotate) {
    event.preventDefault()
    event.stopPropagation()
    return
  }
  // A long press with a finger starts a note straight from the design, without any button.
  if (event.pointerType === "touch") {
    const started = press
    started.timer = window.setTimeout(() => {
      if (press !== started || started.dragged) return
      swallowClick = true
      send({ type: "pick", pick: pickAt(event.target, started.x, started.y) })
      press = null
    }, LONG_PRESS_MS)
  }
}

window.addEventListener(
  "pointerdown",
  (event) => {
    if (event.button !== 0) return
    begin(event, annotating || event.altKey)
  },
  { capture: true },
)

window.addEventListener(
  "pointermove",
  (event) => {
    if (press !== null && press.id === event.pointerId) {
      const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y) > DRAG_PX
      if (moved && !press.dragged) {
        press.dragged = true
        window.clearTimeout(press.timer)
      }
      if (press.annotate && press.dragged) {
        event.preventDefault()
        showBox(areaBetween(press, { x: event.clientX, y: event.clientY }), "Area")
      }
      return
    }
    if (!(annotating || event.altKey)) {
      hideBox()
      return
    }
    const { element, box, kind } = describe(event.target)
    if (kind === "page" || element === null || box === null) showBox(pageBox(), "Whole page")
    else showBox(box, nameOf(element))
  },
  { capture: true },
)

window.addEventListener(
  "pointerup",
  (event) => {
    const ended = press
    press = null
    if (ended === null || ended.id !== event.pointerId) return
    window.clearTimeout(ended.timer)
    if (!ended.annotate) return
    event.preventDefault()
    event.stopPropagation()
    swallowClick = true
    const pick: Pick = ended.dragged
      ? {
          kind: kindOf(true, null, viewport()),
          element: "Area",
          region: areaBetween(ended, { x: event.clientX, y: event.clientY }),
          anchor: { x: event.clientX, y: event.clientY },
        }
      : pickAt(event.target, event.clientX, event.clientY)
    if (!annotating) hideBox()
    send({ type: "pick", pick })
  },
  { capture: true },
)

window.addEventListener("pointercancel", () => {
  if (press !== null) window.clearTimeout(press.timer)
  press = null
})

// While annotating, a press never reaches the design: no link opens and no button fires.
window.addEventListener(
  "click",
  (event) => {
    if (swallowClick || annotating) {
      swallowClick = false
      event.preventDefault()
      event.stopPropagation()
      return
    }
    // A link inside the design that starts at the root stays inside this design's own copy.
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null
    const href = link?.getAttribute("href") ?? ""
    const base = location.pathname.match(/^\/sites\/[^/]+\/[^/]+\//)?.[0]
    if (base !== undefined && href.startsWith("/") && !href.startsWith("//") && !href.startsWith(base)) {
      event.preventDefault()
      event.stopPropagation()
      location.assign(`${base}${href.slice(1)}`)
    }
  },
  { capture: true },
)

window.addEventListener(
  "contextmenu",
  (event) => {
    if (press !== null && !press.annotate && swallowClick) event.preventDefault()
  },
  { capture: true },
)

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") send({ type: "escape" })
  if (event.key === "Alt") document.documentElement.style.cursor = "crosshair"
})
window.addEventListener("keyup", (event) => {
  if (event.key === "Alt") {
    document.documentElement.style.cursor = annotating ? "crosshair" : ""
    if (!annotating) hideBox()
  }
})

// ---- Saved notes ----

const drawMarks = () => {
  if (marksLayer === null) return
  marksLayer.replaceChildren(
    ...marks.flatMap((mark) => {
      const target = mark.selector === undefined ? null : document.querySelector(mark.selector)
      const box = target === null ? mark.region : documentBox(target)
      if (box === undefined) return []
      const frame = document.createElement("div")
      frame.className = "mark"
      Object.assign(frame.style, {
        left: `${box.x}px`,
        top: `${box.y}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
      })
      const pin = document.createElement("span")
      pin.className = "pin"
      pin.textContent = mark.label
      frame.append(pin)
      return [frame]
    }),
  )
}

window.addEventListener("message", (event) => {
  if (event.source !== window.parent || !isToFrame(event.data)) return
  const message = event.data
  if (message.type === "annotate") {
    annotating = message.on
    document.documentElement.style.cursor = annotating ? "crosshair" : ""
    document.documentElement.style.touchAction = annotating ? "none" : ""
    if (!annotating) hideBox()
  }
  if (message.type === "marks") {
    marks = message.marks
    drawMarks()
  }
  if (message.type === "clear") hideBox()
})

const mount = () => {
  document.documentElement.append(host)
  drawMarks()
  send({ type: "ready" })
}
window.addEventListener("resize", drawMarks)
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount)
else mount()
