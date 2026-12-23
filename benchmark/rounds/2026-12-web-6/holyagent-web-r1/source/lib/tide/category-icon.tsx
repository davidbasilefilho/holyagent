import { IconBook, IconBrush, IconHeartbeat, IconMail, IconShoppingBag } from "@tabler/icons-react"

import type { CategoryId } from "./plan"

const ICONS = {
  studio: IconBrush,
  admin: IconMail,
  errands: IconShoppingBag,
  health: IconHeartbeat,
  learning: IconBook,
} as const satisfies Record<CategoryId, unknown>

interface CategoryIconProps {
  readonly category: CategoryId
  readonly size?: number
  readonly stroke?: number
}

/** The icon of a category, for the visions that pair a colour with one. */
export function CategoryIcon({ category, size = 18, stroke = 2 }: CategoryIconProps) {
  const Icon = ICONS[category]
  return <Icon aria-hidden="true" size={size} stroke={stroke} />
}
