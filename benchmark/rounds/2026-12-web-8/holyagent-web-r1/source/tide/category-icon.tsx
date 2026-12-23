import { type Icon, IconBulb, IconHome, IconMail, IconRun, IconUsers } from "@tabler/icons-react"

import type { CategoryId } from "./data"

const ICONS: Readonly<Record<CategoryId, Icon>> = {
  deep: IconBulb,
  people: IconUsers,
  admin: IconMail,
  body: IconRun,
  home: IconHome,
}

/** The icon of a category, for the visions that pair one with its colour. */
export function CategoryIcon({
  category,
  size = 18,
  stroke = 1.75,
}: {
  readonly category: CategoryId
  readonly size?: number
  readonly stroke?: number
}) {
  const Shape = ICONS[category]
  return <Shape size={size} stroke={stroke} aria-hidden="true" />
}
