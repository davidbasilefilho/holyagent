import type { Category } from "../../tide/data"

const PATHS: Readonly<Record<Category, string>> = {
  deep: "M1 1H13V13H1Z",
  admin: "M7 1L13.5 13H0.5Z",
  people: "M7 0.5A6.5 6.5 0 1 1 6.99 0.5Z",
  home: "M7 0L14 7L7 14L0 7Z",
  health: "M5 0.5H9V5H13.5V9H9V13.5H5V9H0.5V5H5Z",
}

/** The black shape that marks a kind of task: square, triangle, circle, diamond or cross. */
export const Shape = ({
  category,
  size = 14,
}: {
  readonly category: Category
  readonly size?: number
}) => (
  <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden="true">
    <path d={PATHS[category]} fill="currentColor" />
  </svg>
)
