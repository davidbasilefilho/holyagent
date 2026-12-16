import type { CSSProperties } from "react"

import styles from "./tide-fill.module.css"

/**
 * Water that fills a block from the left up to `fraction`, with a wavy leading edge. The parent
 * must be positioned and clip its overflow. The fill slides with a transform, never a width.
 */
export function TideFill({
  fraction,
  tone = "kelp",
  lapping = false,
}: {
  /** From 0 to 1; nothing is drawn at 0. */
  readonly fraction: number
  readonly tone?: "kelp" | "coral"
  /** Lets the edge lap slowly, for the block the timer runs on. */
  readonly lapping?: boolean
}) {
  if (fraction <= 0) return null
  return (
    <span className={styles.fill} data-tone={tone} data-lapping={lapping || undefined}>
      <span className={styles.sheet} style={{ "--p": Math.min(1, fraction) } as CSSProperties}>
        <span className={styles.edge} />
      </span>
    </span>
  )
}
