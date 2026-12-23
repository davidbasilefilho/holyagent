import {
  IconBulb,
  IconHeartbeat,
  IconHome,
  IconMail,
  type IconProps,
  IconUsers,
} from "@tabler/icons-react"
import type { ComponentType } from "react"

import type { CategoryId } from "./data"

const ICONS: Readonly<Record<CategoryId, ComponentType<IconProps>>> = {
  deep: IconBulb,
  meet: IconUsers,
  admin: IconMail,
  health: IconHeartbeat,
  home: IconHome,
}

/** The icon of a category. It stands beside the category's name or a task's, never alone. */
export function CategoryIcon({
  category,
  ...props
}: { readonly category: CategoryId } & IconProps) {
  const Icon = ICONS[category]
  return <Icon size={18} stroke={1.75} aria-hidden="true" {...props} />
}
