import {
  type Icon,
  IconFeather,
  IconHeartbeat,
  IconHome,
  IconMail,
  IconMessageCircle,
} from "@tabler/icons-react"

import { type Category, CATEGORY_NAMES } from "../../tide/data"

import base from "../../tide/base.module.css"
import styles from "./river.module.css"

const ICONS: Readonly<Record<Category, Icon>> = {
  deep: IconFeather,
  admin: IconMail,
  people: IconMessageCircle,
  home: IconHome,
  health: IconHeartbeat,
}

/** The tinted round mark of a kind of task. With `named`, the kind is also read out. */
export const Kind = ({
  category,
  named = false,
}: {
  readonly category: Category
  readonly named?: boolean
}) => {
  const Mark = ICONS[category]
  return (
    <span className={styles.kind} data-kind={category}>
      <Mark size={18} stroke={1.75} aria-hidden="true" />
      {named && <span className={base.hidden}>{CATEGORY_NAMES[category]}</span>}
    </span>
  )
}
