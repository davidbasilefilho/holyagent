// The artifact types the site shows. A type's gates and capture sizes live with the benchmark, in
// its spec; the spec files hold data only and import nothing heavy, so the site reads the same
// lists the capture wrote its report from.
import { DESKTOP_SCALE_ANCHORS } from "../../../../scripts/benchmark/rubrics/desktop-v1.ts"
import { TUI_SCALE_ANCHORS } from "../../../../scripts/benchmark/rubrics/tui-v1.ts"
import { SCALE_ANCHORS } from "../../../../scripts/benchmark/rubrics/web-v1.ts"
import {
  isTypeId,
  rubricsOf,
  typeSpec,
  TYPES,
} from "../../../../scripts/benchmark/types/registry.ts"
import type { TypeId } from "../../../../scripts/benchmark/types/registry.ts"

export type { TypeId }

/** The registered types, in registry order. */
export { TYPES }

/** One gate of a type, in the order it is shown. */
export interface GateInfo {
  readonly id: string
  readonly label: string
}

/** A size a vision is captured at: a viewport in pixels, or a terminal in cells. */
export interface SizeInfo {
  readonly width: number
  /** Absent for a web width, whose page is captured at its full height. */
  readonly height?: number
  readonly unit: "px" | "cell"
  /** How the size reads: `375 px` or `80x24`. */
  readonly label: string
}

/** What the site needs to know about a type. */
export interface TypeInfo {
  readonly id: TypeId
  readonly label: string
  readonly gates: ReadonlyArray<GateInfo>
  readonly sizes: ReadonlyArray<SizeInfo>
  /** The size shown first: the widest web width, the middle terminal and the middle window. */
  readonly defaultWidth: number
}

/** The size each type is shown at first. */
const DEFAULT_WIDTH: Readonly<Record<TypeId, number>> = { web: 1280, tui: 120, desktop: 1280 }

/**
 * How a capture size reads: `375 px` for a web width, `1280x800 px` for a window, `80x24` for a
 * terminal.
 */
export const sizeLabel = (size: {
  readonly width: number
  readonly height?: number
  readonly unit: "px" | "cell"
}): string =>
  size.unit === "cell"
    ? `${size.width}x${size.height ?? 0}`
    : size.height === undefined
      ? `${size.width} px`
      : `${size.width}x${size.height} px`

/** A type's gates and sizes, as its spec lists them. */
export const typeInfo = (type: TypeId): TypeInfo => {
  const spec = typeSpec(type)
  return {
    id: type,
    label: spec.label,
    gates: spec.gates.map((gate) => ({ id: gate.id, label: gate.label })),
    sizes: spec.sizes.map((size) => ({
      width: size.width,
      ...(size.height === undefined ? {} : { height: size.height }),
      unit: size.unit,
      label: sizeLabel(size),
    })),
    defaultWidth: DEFAULT_WIDTH[type],
  }
}

/** Every width of every type, so a search parameter can name any of them. */
export const ALL_WIDTHS: ReadonlyArray<number> = [
  ...new Set(TYPES.flatMap((type) => typeInfo(type).sizes.map((size) => size.width))),
]

/**
 * The width offered for web designs that is closest to `width`, the wider of two at one distance.
 *
 * @example
 *   nearestWidth(1512) // 1280
 */
export const nearestWidth = (width: number): number =>
  typeInfo("web").sizes.reduce<number>(
    (best, size) => (Math.abs(size.width - width) <= Math.abs(best - width) ? size.width : best),
    DEFAULT_WIDTH.web,
  )

/**
 * The size of `type` that `width` names, or the type's default when the type has no such width (a
 * web width asked of a terminal round, say).
 */
export const sizeOf = (type: TypeId, width: number | undefined): SizeInfo => {
  const info = typeInfo(type)
  const found = info.sizes.find((size) => size.width === width)
  const fallback = info.sizes.find((size) => size.width === info.defaultWidth)
  const [first] = info.sizes
  return found ?? fallback ?? first ?? { width: info.defaultWidth, unit: "px", label: "" }
}

/** How tall a phone and a tablet are, in CSS pixels, at the widths a web design is captured at. */
const DEVICE_HEIGHTS: Readonly<Record<number, number>> = { 375: 812, 768: 1024 }

/**
 * What a design takes in full screen at the width being viewed: the whole window at the widest one
 * or when the window is a device of that width itself, and otherwise the device's own screen, whose
 * `height` is then given.
 *
 * @example
 *   fullscreenSize("web", 1280, 1512) // { width: 1512 }
 *   fullscreenSize("web", 375, 1512) // { width: 375, height: 812 }
 *   fullscreenSize("web", 375, 390) // { width: 390 }
 */
export const fullscreenSize = (
  type: TypeId,
  width: number,
  windowWidth: number,
): { readonly width: number; readonly height?: number } => {
  const size = sizeOf(type, width)
  const height = size.height ?? DEVICE_HEIGHTS[size.width]
  const widest = typeInfo(type).sizes.every((other) => other.width <= size.width)
  return widest || height === undefined || nearestWidth(windowWidth) === size.width
    ? { width: windowWidth }
    : { width: size.width, height }
}

/** Whether a type's captures are terminal frames, replayed as text, rather than pictures. */
export const isTerminal = (type: TypeId): boolean => type === "tui"

/** What 0, 500 and 1000 mean before a criterion's own anchors narrow them, per type's rubric. */
const SCALES: Readonly<Record<TypeId, Readonly<Record<0 | 500 | 1000, string>>>> = {
  web: SCALE_ANCHORS,
  tui: TUI_SCALE_ANCHORS,
  desktop: DESKTOP_SCALE_ANCHORS,
}

/** The scale anchors of a type's own rubric. */
export const scaleAnchorsOf = (type: TypeId): Readonly<Record<0 | 500 | 1000, string>> =>
  SCALES[type]

/**
 * The version of the rubric a person's file names, such as `tui-v1`: the type's rubric scored by
 * criterion, since a person's file lists all 15 criteria, each with the score of its group. The
 * type's current rubric is scored by group, for the judge.
 */
export const rubricVersion = (type: TypeId): string => {
  const spec = typeSpec(type)
  return (
    rubricsOf(spec).find((rubric) => rubric.scoredBy === "criterion")?.version ??
    spec.rubric.version
  )
}

/** The criteria of a type's own rubric, with its labels and anchors, in the shared order. */
export const rubricCriteria = (type: TypeId) => typeSpec(type).rubric.criteria

/**
 * The type a run is of, from its name (`<condition>-<type>-r<repeat>`, as the runner names it), or
 * `undefined` for a name that does not follow it.
 */
export const typeOfRun = (runId: string): TypeId | undefined => {
  const named = /^[a-z]+-([a-z]+)-r\d+$/.exec(runId)?.[1]
  return named !== undefined && isTypeId(named) ? named : undefined
}
