// The annotation script the export adds to every served design page. It runs inside the sandboxed
// frame, so it is the only code that can see the design's elements: it tells the evaluate page what
// a pointer gesture picked and draws the saved notes, and otherwise leaves the design alone.
import {
  CHANNEL,
  dotsOf,
  DRAG_PX,
  HIT_SLACK,
  HOLD_MS,
  isToFrame,
  kindLabel,
  kindOf,
  markBox,
  near,
  patternOf,
  picksOnMenu,
  PIN_PX,
  pinName,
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
  /* --k undoes the scale the page draws the design at, so what is drawn here keeps its size on the screen. */
  .box { position: absolute; box-sizing: border-box; border: calc(2px * var(--k, 1)) solid ${ACCENT}; border-radius: calc(4px * var(--k, 1));
    background: color-mix(in srgb, ${ACCENT} 16%, transparent); box-shadow: 0 0 0 calc(1.5px * var(--k, 1)) #fff; }
  .box.page { background: none; box-shadow: none; }
  .box.large { background: color-mix(in srgb, ${ACCENT} 6%, transparent); }
  .box[hidden], .chip[hidden] { display: none; }
  .chip { position: absolute; box-sizing: border-box; padding: calc(2px * var(--k, 1)) calc(8px * var(--k, 1)); border-radius: calc(6px * var(--k, 1));
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; background: ${ACCENT}; color: #fff;
    font: 600 calc(12px * var(--k, 1))/calc(20px * var(--k, 1)) system-ui, sans-serif; box-shadow: 0 0 0 calc(1.5px * var(--k, 1)) #fff; }
  .mark { position: absolute; box-sizing: border-box; border: calc(2px * var(--k, 1)) dashed ${ACCENT}; border-radius: calc(4px * var(--k, 1)); }
  .pin { position: absolute; left: calc(-12px * var(--k, 1)); top: calc(-12px * var(--k, 1)); width: calc(${PIN_PX}px * var(--k, 1)); height: calc(${PIN_PX}px * var(--k, 1)); border-radius: 50%; display: grid; border: 0; padding: 0;
    place-items: center; background: ${ACCENT}; color: #fff; font: 700 calc(12px * var(--k, 1))/1 system-ui, sans-serif;
    box-shadow: 0 2px 6px rgb(0 0 0 / .3); }
  .dots { display: grid; grid-template-columns: repeat(2, auto); gap: calc(2.5px * var(--k, 1)); }
  .dots.many { grid-template-columns: repeat(3, auto); gap: calc(2px * var(--k, 1)); }
  .dots i { width: calc(4.5px * var(--k, 1)); height: calc(4.5px * var(--k, 1)); border-radius: 50%; background: currentColor; }
  .dots.many i { width: calc(3.5px * var(--k, 1)); height: calc(3.5px * var(--k, 1)); }
  .corner { position: fixed; left: calc(12px * var(--k, 1)); bottom: calc(12px * var(--k, 1)); display: flex; flex-wrap: wrap; gap: calc(6px * var(--k, 1)); }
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
    .ring.on { animation: none; opacity: 1; transform: none; }
  }
</style><div class="marks"></div><div class="box" hidden></div><div class="chip" hidden></div><div class="ring"></div>`
const hover = root.querySelector<HTMLDivElement>(".box")
const chip = root.querySelector<HTMLDivElement>(".chip")
const marksLayer = root.querySelector<HTMLDivElement>(".marks")
const ring = root.querySelector<HTMLDivElement>(".ring")

let marks: ReadonlyArray<Mark> = []
// While a pick waits for its note, its box stays drawn so the person sees what the note is about.
let holding = false
// The design is used as it is until the page turns annotating on, and again when it turns it off:
// while off, no gesture, key or menu of the design's is handled here. The baseline shown beside the
// design is never turned on.
let annotating = false
// Annotating by someone who may write; a reader's opens pins and picks nothing.
let noting = false
// Where a mouse or a pen is over the design, for the preview of what it would pick.
let pointer: { readonly x: number; readonly y: number } | undefined

const viewport = () => ({ width: window.innerWidth, height: window.innerHeight })

const INLINE = new Set(["SPAN", "STRONG", "EM", "B", "I", "SMALL", "MARK", "SUB", "SUP", "BR"])

const hasInk = (color: string): boolean => color !== "transparent" && !/[,/]\s*0\)$/.test(color)

/** Whether an element draws something of its own: a fill, a picture, an edge or a shadow. */
const isPainted = (element: Element): boolean => {
  const style = getComputedStyle(element)
  return (
    hasInk(style.backgroundColor) ||
    style.backgroundImage !== "none" ||
    style.boxShadow !== "none" ||
    (["Top", "Right", "Bottom", "Left"] as const).some(
      (side) =>
        Number.parseFloat(style[`border${side}Width`]) > 0 && hasInk(style[`border${side}Color`]),
    )
  )
}

const hasText = (element: Element): boolean => (element.textContent ?? "").trim() !== ""

/** The box of an element, or of its words alone when nothing is drawn around them. */
const drawnRect = (element: Element): DOMRect => {
  const own = element.getBoundingClientRect()
  const wordsOnly =
    [...element.children].every((child) => INLINE.has(child.tagName)) &&
    hasText(element) &&
    !isPainted(element)
  if (!wordsOnly) return own
  const range = document.createRange()
  range.selectNodeContents(element)
  const words = range.getBoundingClientRect()
  return words.width === 0 || words.height === 0 ? own : words
}

/**
 * The box a person sees as the component, in the frame's viewport. Text with nothing drawn around
 * it is as wide as its words, not as the column it sits in, and what a scrolling container cuts off
 * is left out.
 */
const seenRect = (element: Element): DOMRect => {
  const { left, top, right, bottom } = drawnRect(element)
  const seen = { left, top, right, bottom }
  for (
    let parent = element.parentElement;
    parent !== null && parent !== document.body;
    parent = parent.parentElement
  ) {
    const { overflowX, overflowY } = getComputedStyle(parent)
    if (overflowX === "visible" && overflowY === "visible") continue
    const cut = parent.getBoundingClientRect()
    seen.left = Math.max(seen.left, cut.left)
    seen.top = Math.max(seen.top, cut.top)
    seen.right = Math.min(seen.right, cut.right)
    seen.bottom = Math.min(seen.bottom, cut.bottom)
  }
  return new DOMRect(
    seen.left,
    seen.top,
    Math.max(0, seen.right - seen.left),
    Math.max(0, seen.bottom - seen.top),
  )
}

const documentBox = (element: Element): Box => {
  const rect = seenRect(element)
  return {
    x: Math.round(rect.left + window.scrollX),
    y: Math.round(rect.top + window.scrollY),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  }
}
/** The largest side of a picture that is an icon and not a chart or a drawing, in pixels. */
const ICON_PX = 64

const isIcon = (svg: Element): boolean => {
  const { width, height } = svg.getBoundingClientRect()
  return Math.max(width, height) <= ICON_PX
}

const INTERACTIVE =
  "a,button,input,select,textarea,label,summary,[role=button],[role=tab],[role=link]"

/**
 * The component a pointer is over: an inline run of text or a piece of an icon stands for its
 * owner.
 */
const componentAt = (target: EventTarget | null): Element | null => {
  if (!(target instanceof Element)) return null
  if (target === document.documentElement || target === document.body) return null
  const interactive = target.closest(INTERACTIVE)
  if (interactive !== null) return interactive
  // An icon is one thing; in a chart or a drawing each shape is.
  const svg = target.closest("svg")
  if (svg !== null) return isIcon(svg) ? svg : target
  let element: Element = target
  while (INLINE.has(element.tagName) && element.parentElement !== null)
    element = element.parentElement
  return element === document.body ? null : element
}

/** What an element shows by itself, so a pointer over it means it and not what is under it. */
const isSeen = (element: Element): boolean =>
  element.childElementCount > 0 ||
  hasText(element) ||
  !(element instanceof HTMLElement) ||
  element.matches(`${INTERACTIVE},img,picture,canvas,video,audio,iframe,progress,meter,hr`) ||
  isPainted(element)

/**
 * The component a person means at a point, which the preview shows and the pick takes. An empty,
 * invisible layer over the design is looked through, and a component is meant only on what is seen
 * of it, or just beside it; elsewhere in its reach the point means what contains it.
 */
const componentAtPoint = (x: number, y: number): Element | null => {
  const top = document
    .elementsFromPoint(x, y)
    .find((element) => element !== host && isSeen(element))
  let element = componentAt(top ?? null)
  while (element !== null && !near(seenRect(element), { x, y }, HIT_SLACK)) {
    const parent: Element | null = element.parentElement
    element = parent === document.body || parent === document.documentElement ? null : parent
  }
  return element
}

const looksLikeCard = (element: Element): boolean => {
  if (element.tagName === "ARTICLE") return true
  const siblings = element.parentElement?.children ?? []
  const alike = [...siblings].filter(
    (sibling) => sibling !== element && sibling.className === element.className,
  )
  const style = getComputedStyle(element)
  const framed = style.boxShadow !== "none" || style.borderStyle !== "none"
  return framed && element.className !== "" && alike.length >= 2
}

const patternAt = (element: Element): string =>
  element.tagName.toLowerCase() === "svg" && !isIcon(element)
    ? "image"
    : patternOf(element.tagName, element.getAttribute("role"), looksLikeCard(element))

const nameOf = (element: Element): string => {
  const pattern = patternAt(element)
  const label =
    element.getAttribute("aria-label") ??
    element.getAttribute("alt") ??
    element.querySelector("h1,h2,h3,h4,h5,h6")?.textContent ??
    // The texts of a drawing run into one another, so only its title names it.
    (element instanceof HTMLElement
      ? element.innerText
      : element.querySelector("title")?.textContent) ??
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

/**
 * Draws the box of what would be noted, or is being noted, with its name on a chip: above the box,
 * else under it, else inside its top edge, and never past the design's sides.
 */
const showBox = (box: Box, label: string, page = false) => {
  if (hover === null || chip === null) return
  hover.hidden = false
  hover.classList.toggle("page", page)
  // A tint over much of the design would hide what is being judged.
  const { width, height } = viewport()
  hover.classList.toggle("large", box.width * box.height > (width * height) / 5)
  Object.assign(hover.style, {
    left: `${box.x}px`,
    top: `${box.y}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
  })
  const view = {
    left: window.scrollX,
    top: window.scrollY,
    width: document.documentElement.clientWidth,
    bottom: window.scrollY + window.innerHeight,
  }
  chip.hidden = false
  chip.textContent = label
  chip.style.maxWidth = `${view.width}px`
  const gap = 4
  const above = box.y - chip.offsetHeight - gap
  const below = box.y + box.height + gap
  const top =
    above >= view.top
      ? above
      : below + chip.offsetHeight <= view.bottom
        ? below
        : Math.max(box.y, view.top) + gap
  chip.style.top = `${top}px`
  chip.style.left = `${Math.max(view.left, Math.min(page ? box.x + gap : box.x, view.left + view.width - chip.offsetWidth))}px`
}

const hideBox = () => {
  if (hover !== null) hover.hidden = true
  if (chip !== null) chip.hidden = true
}

const pageBox = (): Box => ({
  x: window.scrollX,
  y: window.scrollY,
  width: document.documentElement.clientWidth,
  height: window.innerHeight,
})

const describe = (element: Element | null) => {
  const box = element === null ? null : documentBox(element)
  return { box, kind: kindOf(false, box, viewport()) }
}

const pickOf = (element: Element | null, x: number, y: number): Pick => {
  const { box, kind } = describe(element)
  if (kind === "page" || element === null || box === null)
    return { kind: "page", element: "Whole page", anchor: { x, y } }
  return {
    kind: "component",
    element: nameOf(element),
    selector: selectorOf(element),
    pattern: patternAt(element),
    region: box,
    anchor: { x, y },
  }
}

// ---- Gestures ----
// While annotating, a press never reaches the design: a click notes the component under it (or the
// whole page on empty space) and a drag draws an area from wherever it starts, with either button of
// a mouse or a pen. A finger that moves scrolls, so it taps to note a component and holds before it
// draws (a ring closes in on it while the hold counts). Alt+Enter picks the focused element from the
// keyboard.

interface Press {
  readonly id: number
  readonly pointerType: string
  readonly x: number
  readonly y: number
  /** The component the press began on, which a click picks. */
  readonly component: Element | null
  /** Whether moving draws an area: at once for a mouse or a pen, after a hold for a finger. */
  armed: boolean
  dragged: boolean
  timers: ReadonlyArray<number>
}

let press: Press | null = null

// While annotating, every pointer shows the crosshair, a control's included, and no text is
// selected, so it is plain that the design is not being used.
const notingStyle = new CSSStyleSheet()
notingStyle.replaceSync(
  "* { cursor: crosshair !important; user-select: none !important; -webkit-touch-callout: none !important; }",
)
const styleNoting = (on: boolean) => {
  const others = document.adoptedStyleSheets.filter((sheet) => sheet !== notingStyle)
  document.adoptedStyleSheets = on ? [...others, notingStyle] : others
}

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

const showTarget = (element: Element | null) => {
  const { box, kind } = describe(element)
  if (kind === "page" || element === null || box === null) showBox(pageBox(), "Whole page", true)
  else showBox(box, nameOf(element))
}

// The preview: while annotating, what is under a mouse or a pen is outlined and named before any
// press, so it is known what a note would be on. It is drawn once per frame, and again when the
// design scrolls or changes under a pointer that stays still.
let previewing = 0
const preview = () => {
  if (previewing !== 0) return
  previewing = window.requestAnimationFrame(() => {
    previewing = 0
    if (!noting || holding || press !== null) return
    if (pointer === undefined) hideBox()
    else showTarget(componentAtPoint(pointer.x, pointer.y))
  })
}

/** Keeps a press's events coming when the pointer leaves the design, so its release is never lost. */
const capture = (started: Press) => {
  try {
    document.documentElement.setPointerCapture(started.id)
  } catch {
    // The pointer may be gone already; the release then ends the press as it always does.
  }
}

const arm = (started: Press) => {
  started.armed = true
  if (ring !== null) ring.className = "ring armed"
  capture(started)
  showTarget(started.component)
}

const settle = () => {
  for (const timer of press?.timers ?? []) window.clearTimeout(timer)
  press = null
  hideRing()
}

/** Whether an event is on the overlay's own pins, which are the script's and not the design's. */
const onLayer = (event: Event): boolean => event.target === host

const pick = (value: Pick) => {
  holding = true
  if (value.region !== undefined) showBox(value.region, value.element)
  else showBox(pageBox(), value.element, true)
  send({ type: "pick", pick: value })
}

/** Keeps an event from the design, with what the browser would do for it. */
const keep = (event: Event) => {
  event.preventDefault()
  event.stopPropagation()
}

window.addEventListener(
  "pointerdown",
  (event) => {
    if ((event.button !== 0 && event.button !== SECONDARY) || !noting || onLayer(event)) return
    keep(event)
    if (press !== null) return
    if (holding) {
      holding = false
      hideBox()
    }
    const finger = event.pointerType === "touch"
    const started: Press = {
      id: event.pointerId,
      pointerType: event.pointerType,
      x: event.clientX,
      y: event.clientY,
      component: componentAtPoint(event.clientX, event.clientY),
      armed: !finger,
      dragged: false,
      timers: [],
    }
    press = started
    showTarget(started.component)
    if (!finger) return
    started.timers = [
      window.setTimeout(() => {
        if (press === started) showRing(started.x, started.y)
      }, RING_DELAY_MS),
      window.setTimeout(() => {
        if (press === started) arm(started)
      }, HOLD_MS),
    ]
  },
  { capture: true },
)

window.addEventListener(
  "pointermove",
  (event) => {
    if (press !== null && press.id === event.pointerId) {
      event.stopPropagation()
      const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y) > DRAG_PX
      if (!press.armed) {
        // A finger that moves before the hold completes is scrolling.
        if (!moved) return
        settle()
        hideBox()
        return
      }
      if (moved && !press.dragged) {
        press.dragged = true
        capture(press)
      }
      event.preventDefault()
      if (press.dragged) showBox(areaBetween(press, { x: event.clientX, y: event.clientY }), "Area")
      return
    }
    // A finger has no hover, a button held down is the design's own drag, and a pin is a note.
    const hovers = event.pointerType !== "touch" && event.buttons === 0 && !onLayer(event)
    pointer = hovers ? { x: event.clientX, y: event.clientY } : undefined
    preview()
  },
  { capture: true },
)

window.addEventListener(
  "pointerout",
  (event) => {
    if (event.relatedTarget !== null) return
    pointer = undefined
    preview()
  },
  { capture: true },
)
window.addEventListener("scroll", preview, { capture: true, passive: true })

// A held finger must not scroll the page while it draws an area.
window.addEventListener(
  "touchmove",
  (event) => {
    if (press?.armed === true) event.preventDefault()
  },
  { capture: true, passive: false },
)

// What a press starts in the browser or in the design (its focus, its native drag, a selection, the
// clicks that follow it) is kept from it while annotating. A click made from the keyboard has no
// count and still works the control in focus.
for (const name of [
  "mousedown",
  "mouseup",
  "dragstart",
  "selectstart",
  "click",
  "dblclick",
  "auxclick",
] as const)
  window.addEventListener(
    name,
    (event) => {
      if (!noting || onLayer(event)) return
      if (event.type === "click" && event instanceof MouseEvent && event.detail === 0) return
      keep(event)
      event.stopImmediatePropagation()
    },
    { capture: true },
  )

window.addEventListener(
  "pointerup",
  (event) => {
    const ended = press
    if (ended === null || ended.id !== event.pointerId) return
    settle()
    keep(event)
    pick(
      ended.dragged
        ? {
            kind: kindOf(true, null, viewport()),
            element: "Area",
            region: areaBetween(ended, { x: event.clientX, y: event.clientY }),
            anchor: { x: event.clientX, y: event.clientY },
          }
        : pickOf(ended.component, event.clientX, event.clientY),
    )
  },
  { capture: true },
)

window.addEventListener("pointercancel", () => {
  if (press === null) return
  settle()
  hideBox()
})

window.addEventListener(
  "click",
  (event) => {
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

// No menu opens on the design while annotating, the browser's or its own. A press picks or draws from
// its own release, so its menu request (sent on the press or on the release, by platform) is only
// kept from the design. A finger's long press, the menu key and Ctrl+click on macOS (a left press the
// browser reports as a menu request) pick what is under them here, at once.
window.addEventListener(
  "contextmenu",
  (event) => {
    if (!noting) return
    keep(event)
    if (onLayer(event) || !picksOnMenu(event.button)) return
    if (press?.pointerType === "touch" && press.armed) return
    settle()
    pick(pickOf(componentAtPoint(event.clientX, event.clientY), event.clientX, event.clientY))
  },
  { capture: true },
)

window.addEventListener("keydown", (event) => {
  if (!noting) return
  if (event.key === "Escape") {
    holding = false
    hideBox()
    send({ type: "escape" })
  }
  if (event.key === "Enter" && event.altKey) {
    const focused = document.activeElement
    event.preventDefault()
    if (focused === null || focused === document.body) {
      pick({ kind: "page", element: "Whole page", anchor: { x: window.innerWidth / 2, y: 80 } })
      return
    }
    const rect = focused.getBoundingClientRect()
    pick(pickOf(componentAt(focused), rect.left + rect.width / 2, rect.bottom))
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

/**
 * The pin of a note or of the notes on one thing: a button, so it opens from the keyboard too while
 * annotating is on.
 */
const pinOf = (mark: Mark): HTMLButtonElement => {
  const pin = document.createElement("button")
  pin.type = "button"
  pin.className = "pin"
  pin.dataset["id"] = mark.id
  const count = dotsOf(mark.count)
  if (count === 0) pin.textContent = mark.label
  else {
    const dots = document.createElement("span")
    dots.className = count > 4 ? "dots many" : "dots"
    dots.append(...Array.from({ length: count }, () => document.createElement("i")))
    pin.append(dots)
  }
  pin.setAttribute("aria-label", pinName(mark))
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
    noting = message.on && message.reading !== true
    marksLayer?.classList.toggle("on", annotating)
    styleNoting(noting)
    drawMarks()
    if (!noting) {
      // Hand the design back as it was: no pick waits and no press counts.
      holding = false
      settle()
      hideBox()
    }
  }
  if (message.type === "scale") host.style.setProperty("--k", String(1 / message.scale))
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
    preview()
  })
}).observe(document.documentElement, {
  subtree: true,
  childList: true,
  attributes: true,
  attributeFilter: ["class", "style", "hidden", "open", "data-state", "data-open", "data-closed"],
})
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount)
else mount()
