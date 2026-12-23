// The annotation script the export adds to every served design page. It runs inside the sandboxed
// frame, so it is the only code that can see the design's elements: it tells the evaluate page what
// a pointer gesture picked and draws the saved notes, and otherwise leaves the design alone.
import {
  CHANNEL,
  DRAG_PX,
  drawsAreaOnDrag,
  HOLD_MS,
  isToFrame,
  kindLabel,
  kindOf,
  markBox,
  patternOf,
  picksOnMenu,
  picksOnRelease,
  PIN_PX,
  SECONDARY,
} from "./protocol.ts"
import type { Box, FromFrame, Mark, Pick } from "./protocol.ts"

// The site's accent, so a pick on the design reads as part of the evaluate page around it.
const ACCENT = "#0b7a72"
// A press shows its ring only after this long, so a quick click on the design never flashes it.
const RING_DELAY_MS = 120

// The frame is sandboxed without its own origin, so storage throws in the design's scripts. An
// in-memory stand-in keeps a design that saves preferences working for the visit.
const standIn = (): Storage => {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear: () => store.clear(),
    getItem: (key) => store.get(key) ?? null,
    key: (index) => [...store.keys()][index] ?? null,
    removeItem: (key) => void store.delete(key),
    setItem: (key, value) => void store.set(key, String(value)),
  }
}
for (const name of ["localStorage", "sessionStorage"] as const) {
  try {
    window[name].getItem("designbench")
  } catch {
    Object.defineProperty(window, name, { configurable: true, value: standIn() })
  }
}

/** A message for the page, without the channel every message carries. */
type Outgoing = FromFrame extends infer M
  ? M extends FromFrame
    ? Omit<M, "channel">
    : never
  : never

const send = (message: Outgoing) => window.parent.postMessage({ ...message, channel: CHANNEL }, "*")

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
  .pin { position: absolute; left: -12px; top: -12px; width: ${PIN_PX}px; height: ${PIN_PX}px; border-radius: 12px; display: grid; border: 0; padding: 0;
    place-items: center; background: ${ACCENT}; color: #fff; font: 700 12px/1 system-ui, sans-serif;
    box-shadow: 0 2px 6px rgb(0 0 0 / .3); }
  .corner { position: fixed; left: 12px; bottom: 12px; display: flex; flex-wrap: wrap; gap: 6px; }
  .corner .pin { position: static; }
  .marks.on .pin { pointer-events: auto; cursor: pointer; }
  .pin:hover { filter: brightness(1.15); } .pin:active { filter: brightness(.9); }
  .pin:focus-visible { outline: 3px solid #fff; box-shadow: 0 0 0 5px ${ACCENT}; }
  .ring { position: fixed; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%; box-sizing: border-box;
    border: 3px solid ${ACCENT}; background: color-mix(in srgb, ${ACCENT} 14%, transparent); opacity: 0; transform: scale(2.2); }
  .ring.on { animation: hold ${HOLD_MS - RING_DELAY_MS}ms linear forwards; }
  .ring.armed { opacity: 1; transform: scale(.55); transition: transform 160ms cubic-bezier(.16,1,.3,1); }
  @keyframes hold { to { opacity: 1; transform: scale(1); } }
  @media (prefers-reduced-motion: reduce) {
    .box { transition: none; } .ring.on { animation: none; opacity: 1; transform: none; }
  }
</style><div class="marks"></div><div class="box" hidden><span class="chip"></span></div><div class="ring"></div>`
const hover = root.querySelector<HTMLDivElement>(".box")
const chip = root.querySelector<HTMLSpanElement>(".chip")
const marksLayer = root.querySelector<HTMLDivElement>(".marks")
const ring = root.querySelector<HTMLDivElement>(".ring")

let marks: ReadonlyArray<Mark> = []
// While a pick waits for its note, its box stays drawn so the person sees what the note is about.
let holding = false
// The design is used as it is until the page turns annotating on, and again when it turns it off:
// while off, no gesture, key or menu of the design's is handled here. The baseline shown beside the
// design is never turned on.
let annotating = false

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
const INTERACTIVE =
  "a,button,input,select,textarea,label,summary,[role=button],[role=tab],[role=link]"
// What keeps its own drag: a press that starts here and moves is the design's, not an area.
const OWN_DRAG = `${INTERACTIVE},[draggable=true],[role=slider],[contenteditable=true],canvas,video,audio,iframe`

/**
 * The component a pointer is over: an inline run of text or a piece of an icon stands for its
 * owner.
 */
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
    const same =
      parent === null
        ? []
        : [...parent.children].filter((child) => child.tagName === current?.tagName)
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
// A quick press, click or scroll uses the design. Pressing and dragging with a mouse or a pen draws
// an area at once, unless the press began on a control or something draggable, whose own drag it
// keeps. Holding a press arms it (a ring closes in on the pointer while it counts): released in
// place it picks the component under it, or the whole page on empty space; moved, it draws an area,
// which is how a finger draws one. The right button needs no hold and keeps no drag of the design's:
// moved it draws an area from anywhere, released in place it picks at once, and the browser's menu
// stays shut. Alt arms a press at once, and Alt+Enter picks the focused element from the keyboard.

interface Press {
  readonly id: number
  readonly button: number
  readonly pointerType: string
  readonly x: number
  readonly y: number
  readonly target: EventTarget | null
  armed: boolean
  dragged: boolean
  timers: ReadonlyArray<number>
}

let press: Press | null = null
let swallowClick = false

const areaBetween = (from: { x: number; y: number }, to: { x: number; y: number }): Box => ({
  x: Math.round(Math.min(from.x, to.x) + window.scrollX),
  y: Math.round(Math.min(from.y, to.y) + window.scrollY),
  width: Math.max(1, Math.round(Math.abs(to.x - from.x))),
  height: Math.max(1, Math.round(Math.abs(to.y - from.y))),
})

const showRing = (x: number, y: number) => {
  if (ring === null) return
  ring.style.left = `${x}px`
  ring.style.top = `${y}px`
  ring.className = "ring on"
}

const hideRing = () => {
  if (ring !== null) ring.className = "ring"
}

const showTarget = (target: EventTarget | null) => {
  const { element, box, kind } = describe(target)
  if (kind === "page" || element === null || box === null) showBox(pageBox(), "Whole page")
  else showBox(box, nameOf(element))
}

const arm = (started: Press) => {
  started.armed = true
  if (ring !== null) ring.className = "ring armed"
  window.getSelection()?.removeAllRanges()
  document.documentElement.style.userSelect = "none"
  document.documentElement.style.cursor = "crosshair"
  // Keep the events coming when the pointer leaves the design, so the release is never lost.
  try {
    document.documentElement.setPointerCapture(started.id)
  } catch {
    // The pointer may be gone already; the release then ends the press as it always does.
  }
  showTarget(started.target)
}

const settle = () => {
  for (const timer of press?.timers ?? []) window.clearTimeout(timer)
  press = null
  hideRing()
  document.documentElement.style.userSelect = ""
  document.documentElement.style.cursor = ""
}

/** Whether an event is on the overlay's own pins, which are the script's and not the design's. */
const onLayer = (event: Event): boolean => event.target === host

const pick = (value: Pick) => {
  holding = true
  if (value.region !== undefined) showBox(value.region, value.element)
  else showBox(pageBox(), value.element)
  send({ type: "pick", pick: value })
}

window.addEventListener(
  "pointerdown",
  (event) => {
    if ((event.button !== 0 && event.button !== SECONDARY) || !annotating || onLayer(event)) return
    if (holding) {
      holding = false
      hideBox()
    }
    const started: Press = {
      id: event.pointerId,
      button: event.button,
      pointerType: event.pointerType,
      x: event.clientX,
      y: event.clientY,
      target: event.target,
      armed: false,
      dragged: false,
      timers: [],
    }
    press = started
    if (event.altKey) {
      event.preventDefault()
      arm(started)
      return
    }
    // The right button picks or draws from its own release or drag, so nothing waits for a hold.
    if (event.button === SECONDARY) return
    started.timers = [
      window.setTimeout(() => {
        if (press === started && !started.dragged) showRing(started.x, started.y)
      }, RING_DELAY_MS),
      window.setTimeout(() => {
        if (press === started && !started.dragged) arm(started)
      }, HOLD_MS),
    ]
  },
  { capture: true },
)

window.addEventListener(
  "pointermove",
  (event) => {
    if (press !== null && press.id === event.pointerId) {
      const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y) > DRAG_PX
      if (!press.armed) {
        if (!moved) return
        // Moving before the hold completes draws an area for a mouse or a pen. For a finger, a
        // control or something draggable it is a scroll or a drag of the design's own.
        const own = press.target instanceof Element && press.target.closest(OWN_DRAG) !== null
        if (!drawsAreaOnDrag(press.pointerType, own, press.button)) {
          settle()
          return
        }
        for (const timer of press.timers) window.clearTimeout(timer)
        arm(press)
      }
      if (moved) press.dragged = true
      event.preventDefault()
      if (press.dragged) showBox(areaBetween(press, { x: event.clientX, y: event.clientY }), "Area")
      return
    }
    if (holding || !annotating || onLayer(event)) return
    if (event.altKey) showTarget(event.target)
    else hideBox()
  },
  { capture: true },
)

// A held finger must not scroll the page while it draws an area.
window.addEventListener(
  "touchmove",
  (event) => {
    if (press?.armed === true) event.preventDefault()
  },
  { capture: true, passive: false },
)

// An image or a link must not start its native drag, nor text start a selection, while an area is
// being drawn.
for (const name of ["dragstart", "selectstart"] as const)
  window.addEventListener(
    name,
    (event) => {
      if (press?.armed === true) event.preventDefault()
    },
    { capture: true },
  )

window.addEventListener(
  "pointerup",
  (event) => {
    const ended = press
    if (ended === null || ended.id !== event.pointerId) return
    settle()
    if (!picksOnRelease(ended.button, ended.armed)) return
    event.preventDefault()
    event.stopPropagation()
    // Only the left button is followed by a click, which must not reach the design.
    swallowClick = ended.button !== SECONDARY
    pick(
      ended.dragged
        ? {
            kind: kindOf(true, null, viewport()),
            element: "Area",
            region: areaBetween(ended, { x: event.clientX, y: event.clientY }),
            anchor: { x: event.clientX, y: event.clientY },
          }
        : pickAt(ended.target, event.clientX, event.clientY),
    )
  },
  { capture: true },
)

window.addEventListener("pointercancel", () => {
  if (annotating && press?.armed !== true) settle()
})

window.addEventListener(
  "click",
  (event) => {
    if (swallowClick) {
      swallowClick = false
      event.preventDefault()
      event.stopPropagation()
      return
    }
    // A link inside the design that starts at the root stays inside this design's own copy.
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null
    const href = link?.getAttribute("href") ?? ""
    const base = location.pathname.match(/^\/sites\/[^/]+\/[^/]+\//)?.[0]
    if (
      base !== undefined &&
      href.startsWith("/") &&
      !href.startsWith("//") &&
      !href.startsWith(base)
    ) {
      event.preventDefault()
      event.stopPropagation()
      location.assign(`${base}${href.slice(1)}`)
    }
  },
  { capture: true },
)

// The browser's menu never opens on the design. A right button already picked or drew from its own
// press and release, so its menu request (sent on the press or on the release, by platform) only
// has to be suppressed. A finger's long press, the menu key and Ctrl+click on macOS (a left press
// the browser reports as a menu request) pick what is under them here, at once.
window.addEventListener(
  "contextmenu",
  (event) => {
    if (!annotating) return
    event.preventDefault()
    if (onLayer(event) || !picksOnMenu(event.button) || press?.armed === true) return
    settle()
    pick(pickAt(event.target, event.clientX, event.clientY))
  },
  { capture: true },
)

window.addEventListener("keydown", (event) => {
  if (!annotating) return
  if (event.key === "Escape") {
    holding = false
    hideBox()
    send({ type: "escape" })
  }
  if (event.key === "Alt") document.documentElement.style.cursor = "crosshair"
  if (event.key === "Enter" && event.altKey) {
    const focused = document.activeElement
    event.preventDefault()
    if (focused === null || focused === document.body) {
      pick({ kind: "page", element: "Whole page", anchor: { x: window.innerWidth / 2, y: 80 } })
      return
    }
    const rect = focused.getBoundingClientRect()
    pick(pickAt(focused, rect.left + rect.width / 2, rect.bottom))
  }
})
window.addEventListener("keyup", (event) => {
  if (annotating && event.key === "Alt") {
    document.documentElement.style.cursor = ""
    if (!holding) hideBox()
  }
})

// ---- Saved notes ----

// A click on a saved note's pin asks the page to open that note for editing. The shadow root is
// closed, so the window only sees the layer's host; the root's own listener sees which pin it was.
root.addEventListener("click", (event) => {
  if (!annotating) return
  const pin = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>(".pin") : null
  const id = pin?.dataset["id"]
  if (pin === null || id === undefined) return
  event.stopPropagation()
  const rect = pin.getBoundingClientRect()
  send({ type: "pin", id, anchor: { x: rect.left, y: rect.top } })
})

/** A note's numbered pin: a button, so it opens from the keyboard too while annotating is on. */
const pinOf = (mark: Mark): HTMLButtonElement => {
  const pin = document.createElement("button")
  pin.type = "button"
  pin.className = "pin"
  pin.dataset["id"] = mark.id
  pin.textContent = mark.label
  pin.setAttribute("aria-label", `Open note ${mark.label}`)
  pin.tabIndex = annotating ? 0 : -1
  return pin
}

const drawMarks = () => {
  if (marksLayer === null) return
  const focused = root.activeElement instanceof HTMLElement ? root.activeElement : undefined
  const corner = document.createElement("div")
  corner.className = "corner"
  const frames = marks.flatMap((mark) => {
    const target = mark.selector === undefined ? null : document.querySelector(mark.selector)
    const box = markBox(mark, target === null ? undefined : documentBox(target))
    if (box === undefined) {
      corner.append(pinOf(mark))
      return []
    }
    const frame = document.createElement("div")
    frame.className = "mark"
    Object.assign(frame.style, {
      left: `${box.x}px`,
      top: `${box.y}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
    })
    frame.append(pinOf(mark))
    return [frame]
  })
  marksLayer.replaceChildren(...frames, corner)
  // The pins are new elements, so the one in focus gives its focus to its successor.
  if (focused?.dataset["id"] !== undefined)
    [...marksLayer.querySelectorAll<HTMLElement>(".pin")]
      .find((pin) => pin.dataset["id"] === focused.dataset["id"])
      ?.focus()
}

window.addEventListener("message", (event) => {
  if (event.source !== window.parent || !isToFrame(event.data)) return
  const message = event.data
  if (message.type === "marks") {
    marks = message.marks
    drawMarks()
  }
  if (message.type === "clear") {
    holding = false
    hideBox()
  }
  if (message.type === "annotate") {
    annotating = message.on
    marksLayer?.classList.toggle("on", annotating)
    drawMarks()
    if (!annotating) {
      // Hand the design back as it was: no pick waits, no press counts, no crosshair stays.
      holding = false
      swallowClick = false
      settle()
      hideBox()
    }
  }
  if (message.type === "scroll") {
    // The page asks for the position the other design is at; the scroll this causes is not sent
    // back, or the two would chase each other.
    askedAt = performance.now()
    window.scrollTo({ left: message.x, top: message.y, behavior: "instant" })
  }
})

// ---- Scroll ----
// The page keeps two designs at the same scroll: this one reports where it is after each frame of
// scrolling, except for the scroll the page itself just asked for. That one may stop short when
// this design is the shorter of the two, and reporting it would pull the other back with it.
let scrollFrame = 0
let askedAt = Number.NEGATIVE_INFINITY
/** How long after the page's request a scroll is taken to be its answer, not the person's. */
const ANSWER_MS = 150
window.addEventListener(
  "scroll",
  () => {
    if (scrollFrame !== 0) return
    scrollFrame = window.requestAnimationFrame(() => {
      scrollFrame = 0
      if (performance.now() - askedAt < ANSWER_MS) return
      send({ type: "scroll", x: window.scrollX, y: window.scrollY })
    })
  },
  { passive: true },
)

const mount = () => {
  document.documentElement.append(host)
  drawMarks()
  send({ type: "ready" })
}
window.addEventListener("resize", drawMarks)
// The design changes under its notes (a dialog closes, a list reorders), so the outlines are
// redrawn once per frame after any change outside the overlay.
let redraw = 0
new MutationObserver((records) => {
  if (records.every((record) => record.target === host || host.contains(record.target))) return
  if (redraw !== 0) return
  redraw = requestAnimationFrame(() => {
    redraw = 0
    drawMarks()
  })
}).observe(document.documentElement, {
  subtree: true,
  childList: true,
  attributes: true,
  attributeFilter: ["class", "style", "hidden", "open", "data-state", "data-open", "data-closed"],
})
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount)
else mount()
