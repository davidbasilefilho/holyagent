import { IconBulb, IconHeartbeat, IconHome, IconMail, IconUsers } from "@tabler/icons-react"

import type { CategoryId } from "./data"

const ICONS = {
  deep: IconBulb,
  meet: IconUsers,
  admin: IconMail,
  health: IconHeartbeat,
  home: IconHome,
} as const

/** The icon of a category, for the visions that pair each colour with one. */
export function CategoryIcon({
  category,
  size = 18,
  stroke = 2,
  ...place
}: {
  readonly category: CategoryId
  readonly size?: number
  readonly stroke?: number
  readonly x?: number
  readonly y?: number
}) {
  const Icon = ICONS[category]
  return <Icon size={size} stroke={stroke} aria-hidden="true" {...place} />
}
