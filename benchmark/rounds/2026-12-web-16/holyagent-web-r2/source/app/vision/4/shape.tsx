import type { ReactNode } from "react"

import type { Category } from "../../../lib/example-data"

const FORMS: Readonly<Record<Category, ReactNode>> = {
  deep: <rect x="1.5" y="1.5" width="11" height="11" />,
  people: <circle cx="7" cy="7" r="6" />,
  admin: <path d="M7 .5 13.5 13H.5Z" />,
  body: <path d="M7 0 14 7 7 14 0 7Z" />,
  home: <path d="M5 0h4v5h5v4H9v5H5V9H0V5h5Z" />,
}

/** The small shape of a category: square, circle, triangle, diamond or cross. */
export function Shape({ category }: { readonly category: Category }) {
  return (
    <svg
      viewBox="0 0 14 14"
      width="14"
      height="14"
      fill="currentColor"
      aria-hidden="true"
      style={{ flex: "none" }}
    >
      {FORMS[category]}
    </svg>
  )
}
