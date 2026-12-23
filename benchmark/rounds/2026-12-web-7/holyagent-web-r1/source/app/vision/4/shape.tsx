import type { Category } from "../../tide/data"

const PATHS: Readonly<Record<Category, string>> = {
  deep: "M8 1L15 15H1Z",
  meetings: "M8 1A7 7 0 1 1 8 15A7 7 0 1 1 8 1Z",
  admin: "M2 2H14V14H2Z",
  health: "M5.5 1H10.5V5.5H15V10.5H10.5V15H5.5V10.5H1V5.5H5.5Z",
  home: "M8 0L16 8L8 16L0 8Z",
}

/** The small black shape that stands for a category. */
export const Shape = ({
  category,
  size = 13,
}: {
  readonly category: Category
  readonly size?: number
}) => (
  <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
    <path d={PATHS[category]} />
  </svg>
)
