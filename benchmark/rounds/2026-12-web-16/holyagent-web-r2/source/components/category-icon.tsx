import {
  type Icon,
  IconFeather,
  IconHome,
  IconReceipt,
  IconSwimming,
  IconUsers,
} from "@tabler/icons-react"

import type { Category } from "../lib/example-data"

const ICONS: Readonly<Record<Category, Icon>> = {
  deep: IconFeather,
  people: IconUsers,
  admin: IconReceipt,
  body: IconSwimming,
  home: IconHome,
}

/** The picture of a category, for the visions that mark kinds with an icon. */
export function CategoryIcon({
  category,
  size = 18,
}: {
  readonly category: Category
  readonly size?: number
}) {
  const Mark = ICONS[category]
  return <Mark aria-hidden="true" size={size} stroke={1.75} />
}
