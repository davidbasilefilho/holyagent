import { IconBulb, IconHeartbeat, IconHome, IconMail, IconUsers } from "@tabler/icons-react"

import type { Category } from "./data"

const ICONS = {
  deep: IconBulb,
  meetings: IconUsers,
  admin: IconMail,
  health: IconHeartbeat,
  home: IconHome,
} as const

/** The drawing that stands for a category, always beside its colour. */
export function CategoryIcon({
  category,
  size = 18,
  stroke = 1.75,
}: {
  readonly category: Category
  readonly size?: number
  readonly stroke?: number
}) {
  const Icon = ICONS[category]
  return <Icon aria-hidden="true" size={size} stroke={stroke} />
}
