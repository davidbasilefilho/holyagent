import {
  IconBrush,
  IconFileText,
  IconHome,
  IconRun,
  IconUsers,
  type TablerIcon,
} from "@tabler/icons-react"

import type { CategoryId } from "./data"

const ICONS: Record<CategoryId, TablerIcon> = {
  making: IconBrush,
  people: IconUsers,
  admin: IconFileText,
  body: IconRun,
  home: IconHome,
}

/** The icon of a category, one for each, beside its name or the task's. */
export function CategoryIcon({
  category,
  size = 18,
  stroke = 1.75,
}: {
  readonly category: CategoryId
  readonly size?: number | string
  readonly stroke?: number
}) {
  const Icon = ICONS[category]
  return <Icon size={size} stroke={stroke} aria-hidden="true" />
}
