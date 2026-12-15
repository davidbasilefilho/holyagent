"use client"

/** Small pieces the Moonpool vision shares: tag glyphs, tooltips and the screen-reader-only text. */

import { Tooltip } from "@base-ui/react/tooltip"
import { IconBolt, IconBook2, IconInbox, IconLeaf, IconUsers } from "@tabler/icons-react"
import type { CSSProperties, ReactElement } from "react"

import type { TaskTag } from "../../_tide/data"
import { TAG_COLOR } from "./geometry"
import styles from "./moonpool.module.css"

/** Sets `--tag` so a chip, a dot or an icon can take the color of a tag. */
export function tagStyle(tag: TaskTag): CSSProperties {
  return { "--tag": TAG_COLOR[tag] } as CSSProperties
}

const TAG_ICONS = {
  deep: IconBolt,
  meeting: IconUsers,
  admin: IconInbox,
  personal: IconLeaf,
  learning: IconBook2,
} as const

/** A tag's icon in its color; the shape tells the tags apart when color does not. */
export function TagGlyph({ tag, size = 15 }: { readonly tag: TaskTag; readonly size?: number }) {
  const Icon = TAG_ICONS[tag]
  return (
    <Icon
      className={styles.tagGlyph}
      style={tagStyle(tag)}
      size={size}
      stroke={1.7}
      aria-hidden="true"
    />
  )
}

/** A tooltip around one icon button. The button carries its own accessible name. */
export function Hint({
  label,
  children,
}: {
  readonly label: string
  readonly children: ReactElement<Record<string, unknown>>
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={8}>
          <Tooltip.Popup className={`${styles.theme} ${styles.tip}`}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
