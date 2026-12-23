import { IconBook2, IconBulb, IconFileText, IconHeartbeat, IconHome2 } from "@tabler/icons-react"

import type { CategoryId } from "../../tide/model"

const ICONS = {
  deep: IconBulb,
  admin: IconFileText,
  health: IconHeartbeat,
  home: IconHome2,
  learning: IconBook2,
} as const

/** The sign a category is told apart by, beside its tone. */
export const CategoryIcon = ({
  category,
  size = 16,
}: {
  readonly category: CategoryId
  readonly size?: number
}) => {
  const Icon = ICONS[category]
  return <Icon size={size} stroke={2} aria-hidden="true" />
}
