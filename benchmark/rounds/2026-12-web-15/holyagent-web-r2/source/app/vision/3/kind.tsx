import {
  type Icon,
  IconActivity,
  IconFileInvoice,
  IconHome2,
  IconTargetArrow,
  IconUsers,
} from "@tabler/icons-react"

import { type Category, CATEGORY_NAMES } from "../../tide/data"

import base from "../../tide/base.module.css"
import styles from "./nocturne.module.css"

const ICONS: Readonly<Record<Category, Icon>> = {
  deep: IconTargetArrow,
  admin: IconFileInvoice,
  people: IconUsers,
  home: IconHome2,
  health: IconActivity,
}

/** The glowing icon of a kind of task. With `named`, the kind is also read out. */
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
      <Mark size={20} stroke={1.6} aria-hidden="true" />
      {named && <span className={base.hidden}>{CATEGORY_NAMES[category]}</span>}
    </span>
  )
}
