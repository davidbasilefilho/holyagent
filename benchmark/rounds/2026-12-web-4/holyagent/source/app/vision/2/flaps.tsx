"use client"

import { Fragment, useState, useSyncExternalStore, type CSSProperties } from "react"

import { cx } from "./format"

import styles from "./departures.module.css"

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" })

/** The visible characters of a word, keeping emoji and accented letters whole. */
const characters = (word: string) => Array.from(graphemes.segment(word), (part) => part.segment)

/** How long after the first client render the board is still "arriving" and its flaps stay still. */
const SETTLE_MS = 800

let settled = false
let settling = false
const settleListeners = new Set<() => void>()

function subscribeSettled(listener: () => void) {
  settleListeners.add(listener)
  if (!settling) {
    settling = true
    window.setTimeout(() => {
      settled = true
      for (const notify of settleListeners) notify()
    }, SETTLE_MS)
  }
  return () => {
    settleListeners.delete(listener)
  }
}

/**
 * False during the static render, hydration and the moment after, while clock-driven state (the
 * time, statuses, rows that have already left) arrives; true once the board has settled. A flap
 * that mounts before then is drawn in place, so there is no turnover burst on load.
 */
export function useSettled(): boolean {
  return useSyncExternalStore(
    subscribeSettled,
    () => settled,
    () => false,
  )
}

interface CellProps {
  readonly char: string
  readonly index: number
  readonly animate: boolean
  readonly tile: boolean
}

/**
 * One flap. Whether it turns over is fixed when it mounts: a cell that exists while the board is
 * still arriving never animates, and a cell that replaces another (its character changed) later
 * turns once.
 */
function Cell({ char, index, animate, tile }: CellProps) {
  const [turns] = useState(animate)
  return (
    <span
      className={cx(styles.cell, tile && styles.tile)}
      data-turn={turns ? "" : undefined}
      style={{ "--i": Math.min(index, 14) } as CSSProperties}
    >
      {char === " " ? "\u00a0" : char}
    </span>
  )
}

interface FlapsProps {
  /** The text the flaps show. */
  readonly text: string
  /** What a screen reader hears instead, when the shown text is terse. */
  readonly label?: string
  /** Draw each character on its own flap tile, as on a station board. */
  readonly tiles?: boolean
  readonly className?: string
}

/**
 * Text drawn as split-flap characters. When a character changes, only that flap turns over, so a
 * countdown or a new time arrives character by character. The flaps are hidden from assistive
 * technology, which reads the plain text beside them.
 */
export function Flaps({ text, label, tiles = false, className }: FlapsProps) {
  const settledNow = useSettled()
  const words = text.split(" ")
  const starts = words.map((_, w) => (w === 0 ? 0 : words.slice(0, w).join(" ").length + 1))
  return (
    <>
      <span className={cx(styles.flaps, className)} aria-hidden="true">
        {words.map((word, w) => {
          const start = starts[w] ?? 0
          return (
            <Fragment key={w}>
              {w > 0 &&
                (tiles ? (
                  <Cell
                    char=" "
                    index={start - 1}
                    animate={settledNow}
                    tile
                    key={`${start - 1}: `}
                  />
                ) : (
                  " "
                ))}
              <span className={word.length > 16 ? undefined : styles.word}>
                {characters(word).map((char, i) => (
                  <Cell
                    key={`${start + i}:${char}`}
                    char={char}
                    index={start + i}
                    animate={settledNow}
                    tile={tiles}
                  />
                ))}
              </span>
            </Fragment>
          )
        })}
      </span>
      <span className={styles.sr}>{label ?? text}</span>
    </>
  )
}
