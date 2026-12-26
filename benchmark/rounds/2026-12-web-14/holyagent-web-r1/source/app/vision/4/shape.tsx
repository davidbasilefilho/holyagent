import type { CategoryId } from "../../tide/model"

const SHAPES: Readonly<Record<CategoryId, string>> = {
  work: "M1 1h12v12H1Z",
  meetings: "M7 .5a6.5 6.5 0 1 1 0 13a6.5 6.5 0 0 1 0-13Z",
  learning: "M7 .8 13.6 13H.4Z",
  health: "M4.8.8h4.4v4h4v4.4h-4v4H4.8v-4h-4V4.8h4Z",
  home: "M7 0l7 7-7 7-7-7Z",
}

/** A category's shape: square, circle, triangle, cross or diamond. */
export function Shape({
  category,
  size = 14,
}: {
  readonly category: CategoryId
  readonly size?: number
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 14 14"
      fill="currentColor"
      aria-hidden="true"
      style={{ flex: "none" }}
    >
      <path d={SHAPES[category]} />
    </svg>
  )
}
