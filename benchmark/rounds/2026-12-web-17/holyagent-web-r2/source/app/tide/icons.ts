import {
  IconBulb,
  IconFileText,
  IconHeartbeat,
  IconHome,
  IconUsers,
  type TablerIcon,
} from "@tabler/icons-react"

import type { CategoryId } from "./data"

/** The icon of each kind of task, so its colour is never the only thing that tells it apart. */
export const CATEGORY_ICONS: Readonly<Record<CategoryId, TablerIcon>> = {
  deep: IconBulb,
  admin: IconFileText,
  people: IconUsers,
  health: IconHeartbeat,
  home: IconHome,
}
