import {
  type Icon,
  IconHeartbeat,
  IconHome,
  IconMail,
  IconMessageCircle,
  IconWriting,
} from "@tabler/icons-react"

import type { CategoryId } from "./data"

const ICONS: Readonly<Record<CategoryId, Icon>> = {
  work: IconWriting,
  admin: IconMail,
  people: IconMessageCircle,
  health: IconHeartbeat,
  home: IconHome,
}

/** The icon of a category, for the visions that pair their tints with one. */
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
