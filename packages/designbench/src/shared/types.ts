// The artifact types the site shows. A type's gates and capture sizes live with the benchmark, in
// its spec; the spec files hold data only and import nothing heavy, so the site reads the same
// lists the capture wrote its report from.
import { typeSpec, TYPES } from "../../../../scripts/benchmark/types/registry.ts"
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
  /** The size shown first: the widest web width, and the middle terminal. */
  readonly defaultWidth: number
}

/** The size each type is shown at first. */
const DEFAULT_WIDTH: Readonly<Record<TypeId, number>> = { web: 1280, tui: 120 }

/** How a capture size reads: `375 px` for a web width, `80x24` for a terminal. */
export const sizeLabel = (size: {
  readonly width: number
  readonly height?: number
  readonly unit: "px" | "cell"
}): string => (size.unit === "cell" ? `${size.width}x${size.height ?? 0}` : `${size.width} px`)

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

/** Whether a type's captures are terminal frames, replayed as text, rather than pictures. */
export const isTerminal = (type: TypeId): boolean => type === "tui"
