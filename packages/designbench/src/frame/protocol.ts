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
 * design as it is; a press held for {@link HOLD_MS} (or made with Alt, or a right click) annotates,
 * and what it picks follows from the gesture alone, so nobody chooses a mode.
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

/** A saved note drawn on the design: a numbered pin on its component or around its area. */
export interface Mark {
  readonly id: string
  readonly label: string
  readonly selector?: string
  readonly region?: Box
}

/**
 * What the page tells the design: the saved notes to draw, to drop the picked box once the note is
 * saved or dismissed, and to scroll one saved note into view.
 */
export type ToFrame =
  | {
      readonly channel: typeof CHANNEL
      readonly type: "marks"
      readonly marks: ReadonlyArray<Mark>
    }
  | { readonly channel: typeof CHANNEL; readonly type: "clear" }
  | { readonly channel: typeof CHANNEL; readonly type: "reveal"; readonly id: string }

/** What the design tells the page. */
export type FromFrame =
  | { readonly channel: typeof CHANNEL; readonly type: "ready" }
  | { readonly channel: typeof CHANNEL; readonly type: "pick"; readonly pick: Pick }
  | { readonly channel: typeof CHANNEL; readonly type: "escape" }

/** Whether a message is one of the design's, by its channel and type. */
export const isFromFrame = (data: unknown): data is FromFrame => {
  const message = data as Partial<FromFrame> | null
  return (
    typeof message === "object" &&
    message !== null &&
    message.channel === CHANNEL &&
    (message.type === "ready" || message.type === "pick" || message.type === "escape")
  )
}

/** Whether a message is one of the page's, by its channel and type. */
export const isToFrame = (data: unknown): data is ToFrame => {
  const message = data as Partial<ToFrame> | null
  return (
    typeof message === "object" &&
    message !== null &&
    message.channel === CHANNEL &&
    (message.type === "marks" || message.type === "clear" || message.type === "reveal")
  )
}

/** How long a press is held before it annotates instead of using the design. */
export const HOLD_MS = 420

/** How far a held press moves before it draws an area instead of picking a component. */
export const DRAG_PX = 6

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
