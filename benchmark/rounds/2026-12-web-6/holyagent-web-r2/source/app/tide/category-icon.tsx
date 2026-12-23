import {
  IconHome,
  IconMail,
  IconMessageCircle,
  IconPencil,
  IconRun,
  type TablerIcon,
} from "@tabler/icons-react"

import type { CategoryId } from "./data"

const ICONS: Readonly<Record<CategoryId, TablerIcon>> = {
  deep: IconPencil,
  people: IconMessageCircle,
  admin: IconMail,
  body: IconRun,
  home: IconHome,
}

interface CategoryIconProps {
  readonly category: CategoryId
  readonly size?: number
  readonly stroke?: number
}

/** The icon of a category. It is decoration: its name is always near it, or in the control's name. */
export function CategoryIcon({ category, size = 18, stroke = 1.75 }: CategoryIconProps) {
  const Icon = ICONS[category]
  return <Icon aria-hidden="true" size={size} stroke={stroke} />
}
