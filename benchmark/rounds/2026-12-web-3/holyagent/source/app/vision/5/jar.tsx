import type { CSSProperties } from "react"

import type { Tone } from "./meta"

import styles from "./focus.module.css"
import tones from "./tones.module.css"

const JAR =
  "M70 36H170C170 54 192 62 200 86C208 112 208 140 208 170V238C208 272 190 290 152 290H88C50 290 32 272 32 238V170C32 140 32 112 40 86C48 62 70 54 70 36Z"

/** One period of the surface wave, repeated so it can drift sideways without a seam. */
const WAVE = "M-100 58q20-9 40 0t40 0t40 0t40 0t40 0t40 0t40 0t40 0t40 0t40 0t40 0t40 0V90H-100Z"

/** Water level at the bottom (y 290) and when full (y 62). */
const SPAN = 228

export interface JarProps {
  /** Share of the planned time focused, from 0 to 1. */
  readonly level: number
  readonly tone: Tone
  readonly running: boolean
  readonly label: string
}

/** The jar: glass, water that rises with focus time, and a few pebbles resting at the bottom. */
export function Jar({ level, tone, running, label }: JarProps) {
  return (
    <svg
      className={`${styles.jar} ${tones[tone]}`}
      data-running={running || undefined}
      data-empty={level === 0 || undefined}
      viewBox="0 0 240 300"
      role="img"
      aria-label={label}
      style={{ "--rise": `${(1 - level) * SPAN}px` } as CSSProperties}
    >
      <defs>
        <clipPath id="jar-inside">
          <path d={JAR} />
        </clipPath>
      </defs>
      <path d={JAR} className={styles.glass} />
      <g clipPath="url(#jar-inside)">
        <g className={styles.rise}>
          <g className={styles.slosh}>
            <path d={WAVE} className={styles.waveBack} />
            <path d={WAVE} className={styles.waveFront} />
            <rect x="-100" y="62" width="480" height="260" className={styles.waterBody} />
          </g>
        </g>
      </g>
      <g className={styles.stones}>
        <ellipse cx="120" cy="268" rx="36" ry="21" transform="rotate(-7 120 268)" />
        <ellipse cx="76" cy="276" rx="19" ry="12" transform="rotate(10 76 276)" />
        <ellipse cx="164" cy="274" rx="22" ry="13" transform="rotate(-12 164 274)" />
      </g>
      <g className={styles.ticks}>
        <path d="M194 233H208M194 176H208M194 119H208" />
      </g>
      <path d="M50 104C46 128 46 152 48 178" className={styles.shine} />
      <path d={JAR} className={styles.rim} />
      <rect x="60" y="8" width="120" height="32" rx="12" className={styles.lid} />
    </svg>
  )
}
