import {
  IconBook,
  IconBriefcase,
  IconHome,
  type IconProps,
  IconMail,
  IconRun,
} from "@tabler/icons-react"
import type { ComponentType } from "react"

import type { Category } from "./data"

/** The icon that stands for each category where a vision pairs its colours with icons. */
export const CATEGORY_ICONS: Readonly<Record<Category, ComponentType<IconProps>>> = {
  deep: IconBriefcase,
  admin: IconMail,
  body: IconRun,
  home: IconHome,
  learn: IconBook,
}
