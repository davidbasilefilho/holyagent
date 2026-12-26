import type { CategoryId } from "../../tide/model"

const PATHS: Readonly<Record<CategoryId, string>> = {
  deep: "M8 1 15 8 8 15 1 8Z",
  admin: "M2 2H14V14H2Z",
  health: "M6 1H10V6H15V10H10V15H6V10H1V6H6Z",
  home: "M8 1.5 15 14.5H1Z",
  learning: "M8 1A7 7 0 1 1 8 15 7 7 0 0 1 8 1Z",
}

/** The small shape a category is told apart by. */
export const Shape = ({
  category,
  size = 12,
}: {
  readonly category: CategoryId
  readonly size?: number
}) => (
  <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" style={{ flex: "none" }}>
    <path d={PATHS[category]} fill="currentColor" />
  </svg>
)
