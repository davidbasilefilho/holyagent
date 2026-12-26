"use client"

/**
 * Split-flap type. Every character is its own flap: when it changes, the upper half of the old
 * character falls away and the lower half of the new one drops into place, one character after
 * another. Nothing fades or blinks. With reduced motion the characters simply swap.
 */

import { createContext, Fragment, use, useState, type CSSProperties, type ReactNode } from "react"

import styles from "./departures.module.css"

/** True when turnovers should be instant swaps (reduced motion). */
export const StillContext = createContext(false)

const BLANK = "\u00a0"

function face(ch: string): string {
  return ch === " " ? BLANK : ch
}

interface FlapState {
  readonly cur: string
  readonly prev: string
  readonly n: number
  readonly live: boolean
}

function FlapChar({
  ch,
  delay,
  enter,
  kind,
}: {
  readonly ch: string
  readonly delay: number
  readonly enter: boolean
  readonly kind: "cell" | "tile" | "narrow"
}) {
  const still = use(StillContext)
  const [flip, setFlip] = useState<FlapState>(() => ({
    cur: ch,
    prev: " ",
    n: 0,
    live: enter && ch !== " ",
  }))
  if (flip.cur !== ch) setFlip({ cur: ch, prev: flip.cur, n: flip.n + 1, live: true })
  const animate = flip.live && !still
  const className = kind === "tile" ? styles.tile : kind === "narrow" ? styles.tileNarrow : styles.cell
  return (
    <span className={className} style={{ "--d": `${delay}ms` } as CSSProperties}>
      <span className={styles.face}>{face(ch)}</span>
      {animate ? (
        <Fragment key={flip.n}>
          <span className={styles.oldLower}>{face(flip.prev)}</span>
          <span className={styles.upperFlap}>{face(flip.prev)}</span>
          <span
            className={styles.lowerFlap}
            onAnimationEnd={() => setFlip((state) => ({ ...state, live: false }))}
          >
            {face(ch)}
          </span>
        </Fragment>
      ) : null}
    </span>
  )
}

interface FlapTextProps {
  readonly text: string
  /** A fixed number of cells (numerals): the text is padded and every character is a tile. */
  readonly cells?: number
  /** Where padding goes for fixed cells. */
  readonly align?: "left" | "right"
  /** Milliseconds before the first character turns. */
  readonly delay?: number
  /** Milliseconds between one character and the next. */
  readonly step?: number
  /** Turn over from blank when first shown. */
  readonly enter?: boolean
  /** What a screen reader hears instead of the flaps; null to stay silent. */
  readonly label?: string | null
  readonly className?: string
}

const MAX_DELAY = 900

export function FlapText({
  text,
  cells,
  align = "left",
  delay = 0,
  step = 14,
  enter = true,
  label,
  className,
}: FlapTextProps) {
  const spoken = label === undefined ? text : label
  let visual: ReactNode
  if (cells !== undefined) {
    const padded = align === "right" ? text.padStart(cells, " ") : text.padEnd(cells, " ")
    visual = (
      <span className={styles.cells}>
        {padded.split("").map((ch, index) => (
          <FlapChar
            // Flaps are fixed positions on the board: the index is the identity.
            // oxlint-disable-next-line react/no-array-index-key
            key={index}
            ch={ch}
            kind={ch === ":" ? "narrow" : "tile"}
            enter={enter}
            delay={Math.min(MAX_DELAY, delay + index * step)}
          />
        ))}
      </span>
    )
  } else {
    const words = text.split(" ")
    const starts = words.map((_, w) => words.slice(0, w).reduce((sum, word) => sum + word.length + 1, 0))
    visual = words.map((word, w) => {
      const start = starts[w] ?? 0
      return (
        // oxlint-disable-next-line react/no-array-index-key
        <Fragment key={w}>
          {w > 0 ? " " : null}
          <span className={styles.word}>
            {word.split("").map((ch, c) => (
              <FlapChar
                // oxlint-disable-next-line react/no-array-index-key
                key={c}
                ch={ch}
                kind="cell"
                enter={enter}
                delay={Math.min(MAX_DELAY, delay + (start + c) * step)}
              />
            ))}
          </span>
        </Fragment>
      )
    })
  }
  return (
    <span className={className ? `${styles.flapText} ${className}` : styles.flapText}>
      <span aria-hidden="true" className={styles.flapVisual}>
        {visual}
      </span>
      {spoken ? <span className="sr-only">{spoken}</span> : null}
    </span>
  )
}
