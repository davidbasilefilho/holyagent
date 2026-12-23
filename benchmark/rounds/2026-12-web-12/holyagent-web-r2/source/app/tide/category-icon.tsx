import {
  IconBook2,
  IconBriefcase2,
  IconHeartbeat,
  IconHome2,
  IconUsers,
  type TablerIcon,
} from "@tabler/icons-react"

import type { CategoryId } from "./data"

const ICONS: Readonly<Record<CategoryId, TablerIcon>> = {
  work: IconBriefcase2,
  home: IconHome2,
  health: IconHeartbeat,
  people: IconUsers,
  learning: IconBook2,
}

/** The picture of a category, for the visions that pair their colours with one. */
export const CategoryIcon = ({
  category,
  size = 18,
}: {
  readonly category: CategoryId
  readonly size?: number
}) => {
  const Icon = ICONS[category]
  return <Icon aria-hidden="true" size={size} />
}
