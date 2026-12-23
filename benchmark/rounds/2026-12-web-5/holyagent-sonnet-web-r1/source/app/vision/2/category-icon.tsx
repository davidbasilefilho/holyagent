import { IconBook2, IconFeather, IconHome2, IconMail, IconRun } from "@tabler/icons-react"

import type { CategoryId } from "../../tide/model"

const ICONS = {
  deep: IconFeather,
  admin: IconMail,
  health: IconRun,
  home: IconHome2,
  learning: IconBook2,
} as const

/** The sign a category is told apart by, beside its tint. */
export const CategoryIcon = ({
  category,
  size = 18,
}: {
  readonly category: CategoryId
  readonly size?: number
}) => {
  const Icon = ICONS[category]
  return <Icon size={size} stroke={1.75} aria-hidden="true" />
}
