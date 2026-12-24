import { IconBook, IconHeartbeat, IconHome, IconReceipt, IconUsers } from "@tabler/icons-react"

import type { CategoryId } from "./data"

const ICONS = {
  deep: IconBook,
  admin: IconReceipt,
  people: IconUsers,
  health: IconHeartbeat,
  home: IconHome,
} satisfies Record<CategoryId, typeof IconBook>

/** The icon that stands for a category beside its colour. */
export function CategoryIcon({
  category,
  size = 18,
  stroke = 1.75,
}: {
  readonly category: CategoryId
  readonly size?: number
  readonly stroke?: number
}) {
  const Icon = ICONS[category]
  return <Icon aria-hidden="true" size={size} stroke={stroke} />
}
