"use client"

import { formatTimer } from "../../../lib/tide"
import styles from "./signal.module.css"

/**
 * Characters on split-flap tiles. A tile whose character changes is remounted, which plays the
 * flip; pass `flip={false}` for characters that change too often to flip (seconds).
 */
export function FlapChars({ text, flip = true }: { readonly text: string; readonly flip?: boolean }) {
  return (
    <>
      {Array.from(text).map((char, index) =>
        char === ":" ? (
          <span key={`colon-${index}`} className={styles.flapColon}>
            :
          </span>
        ) : (
          <span
            key={flip ? `${index}-${char}` : `fixed-${index}`}
            className={styles.flapTile}
            data-flip={flip ? "" : undefined}
          >
            {char}
          </span>
        ),
      )}
    </>
  )
}

/**
 * A countdown on split-flap tiles: hours and minutes flip when they change, seconds just turn over.
 * Decorative: give the reading to assistive tech separately.
 */
export function FlapCountdown({ ms, size = "large" }: { readonly ms: number; readonly size?: "large" | "small" }) {
  const text = formatTimer(ms)
  const over = text.startsWith("+")
  const body = over ? text.slice(1) : text
  const cut = body.lastIndexOf(":")
  const head = body.slice(0, cut + 1)
  const seconds = body.slice(cut + 1)
  return (
    <span className={styles.flapCountdown} data-size={size} data-over={over ? "" : undefined} aria-hidden="true">
      {over ? <span className={styles.flapSign}>+</span> : null}
      <FlapChars text={head} />
      <FlapChars text={seconds} flip={false} />
    </span>
  )
}
