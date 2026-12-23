import type { CSSProperties } from "react"

/** Custom properties for an element's `style`, which React's own type leaves out. */
export const vars = (values: Readonly<Record<`--${string}`, string | number>>) =>
  values as CSSProperties
