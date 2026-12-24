import {
  IconBook,
  IconBulb,
  IconHeartbeat,
  IconHome,
  IconMail,
  type TablerIcon,
} from "@tabler/icons-react"

import type { Category } from "./data"

/** The icon of each kind of task, the same in every vision that marks kinds with icons. */
export const CATEGORY_ICONS: Readonly<Record<Category, TablerIcon>> = {
  deep: IconBulb,
  admin: IconMail,
  learning: IconBook,
  health: IconHeartbeat,
  home: IconHome,
}
