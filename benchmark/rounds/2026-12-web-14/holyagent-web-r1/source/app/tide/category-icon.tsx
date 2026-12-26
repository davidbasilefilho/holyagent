import { IconBook2, IconBriefcase2, IconHeartbeat, IconHome2, IconUsers } from "@tabler/icons-react"

import type { CategoryId } from "./model"

const ICONS = {
  work: IconBriefcase2,
  meetings: IconUsers,
  learning: IconBook2,
  health: IconHeartbeat,
  home: IconHome2,
}

/** The icon of a category, for the visions that pair their colours with one. */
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
  return <Icon size={size} stroke={stroke} aria-hidden="true" />
}
