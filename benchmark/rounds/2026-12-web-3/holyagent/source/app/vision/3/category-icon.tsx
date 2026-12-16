import {
  IconBrain,
  IconChecklist,
  IconHeartbeat,
  IconUser,
  IconUsers,
  type Icon,
} from "@tabler/icons-react"

import type { Category } from "../../tide/data"

const ICONS: Record<Category, Icon> = {
  deep: IconBrain,
  admin: IconChecklist,
  meeting: IconUsers,
  personal: IconUser,
  health: IconHeartbeat,
}

/** The icon for a task category; the label always sits beside it. */
export function CategoryIcon({
  category,
  size = 18,
}: {
  readonly category: Category
  readonly size?: number
}) {
  const Glyph = ICONS[category]
  return <Glyph size={size} aria-hidden="true" />
}
