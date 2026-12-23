import { IconBook2, IconBriefcase, IconHome, IconRun, IconUsers } from "@tabler/icons-react"

import type { Category } from "./data"

const ICON = {
  work: IconBriefcase,
  study: IconBook2,
  health: IconRun,
  home: IconHome,
  people: IconUsers,
} as const

/** The icon of a category, for a place where its name is written or read out beside it. */
export function CategoryIcon({
  category,
  size = 18,
  stroke = 1.75,
}: {
  readonly category: Category
  readonly size?: number
  readonly stroke?: number
}) {
  const Icon = ICON[category]
  return <Icon size={size} stroke={stroke} aria-hidden="true" />
}
