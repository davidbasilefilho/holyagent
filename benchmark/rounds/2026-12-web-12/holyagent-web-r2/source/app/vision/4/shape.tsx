import type { CategoryId } from "../../tide/data"

const SHAPES: Readonly<Record<CategoryId, string>> = {
  work: "M1 1h12v12H1z",
  home: "M7 .5 13.8 13H.2z",
  health: "M4.8 0h4.4v4.8H14v4.4H9.2V14H4.8V9.2H0V4.8h4.8z",
  people: "M7 .2a6.8 6.8 0 1 1 0 13.6A6.8 6.8 0 0 1 7 .2z",
  learning: "M7 0l7 7-7 7-7-7z",
}

/** A category as a solid shape: square, triangle, cross, circle or diamond. */
export const Shape = ({ category }: { readonly category: CategoryId }) => (
  <svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" data-shape>
    <path d={SHAPES[category]} fill="currentColor" />
  </svg>
)
