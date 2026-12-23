/**
 * The messages the evaluate page and a served design exchange with `postMessage`. The design runs
 * in a sandboxed frame with an opaque origin, so the page cannot reach into it; the annotation
 * script the export adds to every served page answers these messages instead.
 */

/** What every message carries, so neither side acts on another script's messages. */
export const CHANNEL = "designbench-annotate"

/** A box in pixels of the page at the frame's width, from the top left of the whole document. */
export interface Box {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/**
 * What a gesture meant: one component, a drawn area, or the whole page. A quick press uses the
 * design as it is; a press held for {@link HOLD_MS} (or made with Alt) annotates, and so does the
 * right button, which picks on a click and draws an area on a drag. What it picks follows from the
 * gesture alone, so nobody chooses a mode.
 */
export type PickKind = "component" | "area" | "page"

/** What was picked on the design, filled in by the annotation script itself. */
export interface Pick {
  readonly kind: PickKind
  /** A human name: `Button "Start"`, `Navigation`, `Area`, `Whole page`. */
  readonly element: string
  /** A CSS selector that finds the component again; absent for an area and the page. */
  readonly selector?: string
  /** The design pattern the component is an instance of, such as `card` or `navigation`. */
  readonly pattern?: string
  /** The picked box in document pixels; absent for the page. */
  readonly region?: Box
  /** Where the gesture ended, in pixels of the frame's viewport, so the note opens there. */
  readonly anchor: { readonly x: number; readonly y: number }
}

/**
 * A saved note drawn on the design: a numbered pin on its component or around its area. A note with
 * neither, or whose component is not on screen, keeps its pin in the design's corner, so every note
 * can be opened from the design.
 */
export interface Mark {
  readonly id: string
  readonly label: string
  readonly selector?: string
  readonly region?: Box
}

/**
 * Where a saved note's outline goes, or nothing to draw. A note on a component follows that
 * component and is drawn only while it is on screen (`found` is its box, `undefined` when the
 * selector finds nothing or the element takes no room, as in a closed dialog); falling back to the
 * stored region would outline whatever now sits there. A note on an area keeps its stored region.
 */
export const markBox = (mark: Mark, found: Box | undefined): Box | undefined => {
  if (mark.selector === undefined) return mark.region
  if (found === undefined || found.width === 0 || found.height === 0) return undefined
  return found
}

/**
 * What the page tells the design: the saved notes to draw, to drop the picked box once the note is
 * saved or dismissed, to scroll to where the other design in a side-by-side comparison is, how much
 * the page scales it down (so pins and names are drawn at one size on the screen), and to switch
 * annotating on or off. A design starts with annotating off, so it is used as it is until the page
 * turns it on, and with `reading` its pins open but nothing is picked; the baseline beside the
 * design being evaluated is only looked at and is never turned on.
 */
export type ToFrame =
  | {
      readonly channel: typeof CHANNEL
      readonly type: "marks"
      readonly marks: ReadonlyArray<Mark>
    }
  | { readonly channel: typeof CHANNEL; readonly type: "clear" }
  | {
      readonly channel: typeof CHANNEL
      readonly type: "scroll"
      readonly x: number
      readonly y: number
    }
  | { readonly channel: typeof CHANNEL; readonly type: "scale"; readonly scale: number }
  | {
      readonly channel: typeof CHANNEL
      readonly type: "annotate"
      readonly on: boolean
      /** On for someone who reads the notes and writes none. */
      readonly reading?: boolean
    }

/** What the design tells the page. */
export type FromFrame =
  | { readonly channel: typeof CHANNEL; readonly type: "ready" }
  | { readonly channel: typeof CHANNEL; readonly type: "pick"; readonly pick: Pick }
  | { readonly channel: typeof CHANNEL; readonly type: "escape" }
  | {
      readonly channel: typeof CHANNEL
      readonly type: "pin"
      readonly id: string
      /** The pin's top left corner, in pixels of the frame's viewport, so the note opens beside it. */
      readonly anchor: { readonly x: number; readonly y: number }
    }
  | {
      readonly channel: typeof CHANNEL
      readonly type: "scroll"
      readonly x: number
      readonly y: number
    }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value)

/** The longest text a pick may carry in one field; a real element name or selector is far shorter. */
const MAX_TEXT = 2000

const isText = (value: unknown): value is string =>
  typeof value === "string" && value.length <= MAX_TEXT

const isOptionalText = (value: unknown): boolean => value === undefined || isText(value)

const isPoint = (value: unknown): boolean =>
  isRecord(value) && isNumber(value["x"]) && isNumber(value["y"])

/** Whether a value is a {@link Box}: four finite numbers, with no negative size. */
export const isBox = (value: unknown): value is Box =>
  isRecord(value) &&
  isNumber(value["x"]) &&
  isNumber(value["y"]) &&
  isNumber(value["width"]) &&
  isNumber(value["height"]) &&
  value["width"] >= 0 &&
  value["height"] >= 0

/**
 * Whether a value is a {@link Pick} in every field the page reads. The design is code the page did
 * not write, so a message that only looks like a pick is dropped instead of reaching the note
 * popover with a missing anchor or a string where a box belongs.
 */
export const isPick = (value: unknown): value is Pick =>
  isRecord(value) &&
  (value["kind"] === "component" || value["kind"] === "area" || value["kind"] === "page") &&
  isText(value["element"]) &&
  isOptionalText(value["selector"]) &&
  isOptionalText(value["pattern"]) &&
  (value["region"] === undefined || isBox(value["region"])) &&
  isPoint(value["anchor"])

/**
 * Whether a message is one of the design's: its channel, its type, and for a pick a {@link Pick} of
 * the right shape and for a pin click the id of a saved note and a point.
 */
export const isFromFrame = (data: unknown): data is FromFrame => {
  if (!isRecord(data) || data["channel"] !== CHANNEL) return false
  if (data["type"] === "ready" || data["type"] === "escape") return true
  if (data["type"] === "scroll") return isNumber(data["x"]) && isNumber(data["y"])
  if (data["type"] === "pin") return isText(data["id"]) && isPoint(data["anchor"])
  return data["type"] === "pick" && isPick(data["pick"])
}

/**
 * Whether a message is one of the page's, by its channel and type; `annotate` also needs its switch
 * and `scale` a positive number.
 */
export const isToFrame = (data: unknown): data is ToFrame => {
  if (!isRecord(data) || data["channel"] !== CHANNEL) return false
  if (data["type"] === "annotate") return typeof data["on"] === "boolean"
  if (data["type"] === "scale") return isNumber(data["scale"]) && data["scale"] > 0
  return data["type"] === "marks" || data["type"] === "clear" || data["type"] === "scroll"
}

/** The size of a saved note's pin, in pixels of the screen at any scale of the design. */
export const PIN_PX = 24

/** How long a press is held before it annotates instead of using the design. */
export const HOLD_MS = 420

/** How far a press moves before it draws an area instead of picking a component. */
export const DRAG_PX = 6

/**
 * How far outside a component its own hit area may reach, in pixels. A small control often takes
 * presses a little around what is drawn, and is still what the pointer means there; further away (a
 * link stretched over a card) the pointer means whatever is drawn under it.
 */
export const HIT_SLACK = 12

/** Whether a point is on a box or within `slack` pixels of it. */
export const near = (
  box: Box,
  point: { readonly x: number; readonly y: number },
  slack: number,
): boolean =>
  point.x >= box.x - slack &&
  point.x <= box.x + box.width + slack &&
  point.y >= box.y - slack &&
  point.y <= box.y + box.height + slack

/** The button of a right click, the one that also asks for the browser's menu. */
export const SECONDARY = 2

/**
 * Whether a press that moves before it has been held long enough draws an area at once. A mouse or
 * a pen drags to draw, unless the press began on a control or something draggable, whose own drag
 * it keeps; a finger that moves is scrolling, so it draws only after a hold. The right button has
 * no drag of the design's own, so it draws from anywhere.
 */
export const drawsAreaOnDrag = (
  pointerType: string,
  startedOnControl: boolean,
  button: number,
): boolean => button === SECONDARY || (pointerType !== "touch" && !startedOnControl)

/**
 * Whether releasing a press that never moved picks what is under it. The left button does after a
 * hold armed it; the right button does at once, as the click that picks without a hold.
 */
export const picksOnRelease = (button: number, armed: boolean): boolean =>
  armed || button === SECONDARY

/**
 * Whether the browser's menu request picks what is under it. A right button picks or draws from its
 * own press and release, so its menu request only has to be suppressed; one without it (a finger's
 * long press, the menu key, Ctrl+click on macOS) is the pick itself.
 */
export const picksOnMenu = (button: number): boolean => button !== SECONDARY

/** The share of the viewport a component must cover in both directions to mean the whole page. */
export const PAGE_SHARE = 0.9

/**
 * What a gesture meant, from the box it ended on: a drag of more than a few pixels drew an area; a
 * press on something that covers nearly the whole viewport, or on the document itself, means the
 * page; anything else is the component under the pointer.
 */
export const kindOf = (
  dragged: boolean,
  box: Box | null,
  viewport: { readonly width: number; readonly height: number },
): PickKind => {
  if (dragged) return "area"
  if (box === null) return "page"
  return box.width >= viewport.width * PAGE_SHARE && box.height >= viewport.height * PAGE_SHARE
    ? "page"
    : "component"
}

/** The pattern a tag or role names, for the elements whose habit is worth counting. */
const PATTERNS: Readonly<Record<string, string>> = {
  nav: "navigation",
  header: "header",
  footer: "footer",
  button: "button",
  a: "link",
  img: "image",
  picture: "image",
  svg: "icon",
  h1: "heading",
  h2: "heading",
  h3: "heading",
  h4: "heading",
  h5: "heading",
  h6: "heading",
  form: "form",
  input: "form-field",
  select: "form-field",
  textarea: "form-field",
  ul: "list",
  ol: "list",
  li: "list-item",
  table: "table",
  dialog: "dialog",
  article: "card",
  aside: "sidebar",
  main: "main",
  section: "section",
}

/** The pattern slug of a component from its tag and role; `component` when neither says more. */
export const patternOf = (tag: string, role: string | null, looksLikeCard: boolean): string => {
  if (role === "button") return "button"
  if (role === "navigation") return "navigation"
  if (role === "dialog") return "dialog"
  if (role === "tab" || role === "tablist") return "tabs"
  if (looksLikeCard) return "card"
  return PATTERNS[tag.toLowerCase()] ?? "component"
}

/** A component's kind as a person reads it: `Button`, `Navigation`, `Card`. */
export const kindLabel = (pattern: string): string =>
  pattern === "component"
    ? "Component"
    : `${pattern.charAt(0).toUpperCase()}${pattern.slice(1).replaceAll("-", " ")}`
