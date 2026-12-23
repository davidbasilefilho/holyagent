import {
  type Icon,
  IconHome,
  IconPencil,
  IconReceipt,
  IconRun,
  IconUsers,
} from "@tabler/icons-react"

import type { CategoryId } from "../lib/data"

/** The icon that stands for a category in every vision that pairs one with its colour. */
export const CATEGORY_ICONS: Readonly<Record<CategoryId, Icon>> = {
  writing: IconPencil,
  meetings: IconUsers,
  admin: IconReceipt,
  health: IconRun,
  home: IconHome,
}
