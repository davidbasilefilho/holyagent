import {
  IconBook,
  IconHeartbeat,
  IconHome,
  IconMessageCircle,
  IconPaperclip,
} from "@tabler/icons-react"

import type { Category } from "./data"

const ICONS = {
  writing: IconBook,
  meetings: IconMessageCircle,
  admin: IconPaperclip,
  health: IconHeartbeat,
  home: IconHome,
} as const satisfies Record<Category, unknown>

/** The icon that stands for a category beside its colour. */
export function CategoryIcon({
  category,
  size = 18,
  stroke = 1.75,
}: {
  readonly category: Category
  readonly size?: number
  readonly stroke?: number
}) {
  const Icon = ICONS[category]
  return <Icon size={size} stroke={stroke} aria-hidden="true" />
}
