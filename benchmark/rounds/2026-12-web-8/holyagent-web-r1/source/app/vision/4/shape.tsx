import type { CategoryId } from "../../../tide/data"

const PATHS: Readonly<Record<CategoryId, string>> = {
  deep: "M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Z",
  people: "M1 1h6v14H1ZM9 1h6v14H9Z",
  admin: "M1.5 1.5h13v13h-13Z",
  body: "M8 1l7.5 14H.5Z",
  home: "M5.5 1h5v4.5H15v5h-4.5V15h-5v-4.5H1v-5h4.5Z",
}

/** The small shape that tells a category apart, always beside a name. */
export const Shape = ({
  category,
  size = 14,
}: {
  readonly category: CategoryId
  readonly size?: number
}) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    <path d={PATHS[category]} />
  </svg>
)
