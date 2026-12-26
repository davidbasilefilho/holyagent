import { IconBrain, IconHeart, IconHome, IconMailOpened, IconUsers } from "@tabler/icons-react"

import type { Category } from "../../tide/data"

const ICONS = {
  deep: IconBrain,
  admin: IconMailOpened,
  meeting: IconUsers,
  personal: IconHome,
  health: IconHeart,
} satisfies Record<Category, typeof IconBrain>

/** The small icon that goes with a task category; always next to its label or hidden from readers. */
export function CategoryIcon({
  category,
  size = 16,
}: {
  readonly category: Category
  readonly size?: number
}) {
  const Icon = ICONS[category]
  return <Icon size={size} stroke={1.75} aria-hidden="true" />
}
