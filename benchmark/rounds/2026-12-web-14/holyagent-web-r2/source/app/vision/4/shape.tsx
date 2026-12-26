import type { CategoryId } from "../../tide/data"

const PATHS: Record<CategoryId, string> = {
  making: "M1 1H11V11H1Z",
  people: "M6 0.5A5.5 5.5 0 1 1 6 11.5A5.5 5.5 0 1 1 6 0.5Z",
  admin: "M6 0.5L11.8 11.5H0.2Z",
  body: "M6 0L12 6L6 12L0 6Z",
  home: "M4 0H8V4H12V8H8V12H4V8H0V4H4Z",
}

/** The small solid shape that tells a category apart. */
export const Shape = ({
  category,
  size = 12,
}: {
  readonly category: CategoryId
  readonly size?: number
}) => (
  <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true" focusable="false">
    <path d={PATHS[category]} fill="currentColor" />
  </svg>
)
