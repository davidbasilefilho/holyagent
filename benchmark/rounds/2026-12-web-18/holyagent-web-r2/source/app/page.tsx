import Link from "next/link"
import type { ReactNode } from "react"

import styles from "./page.module.css"

/** The five visions, each with a small drawing of how it shows a day. */
const VISIONS: ReadonlyArray<{
  readonly name: string
  readonly about: string
  readonly drawing: ReactNode
}> = [
  {
    name: "Grid",
    about: "Three open columns, thin lines and one blue",
    drawing: (
      <>
        <path className={styles.thin} d="M0 8H160M0 28H160M0 48H160M0 68H160M0 88H160" />
        <path className={styles.solid} d="M56 28H112V68H56Z" />
        <path className={styles.line} d="M56 8V88M112 8V88" />
      </>
    ),
  },
  {
    name: "Tide coming in",
    about: "The day as a river that fills as you focus",
    drawing: (
      <>
        <path className={styles.solid} d="M0 52Q20 36 40 52T80 52T120 52T160 52V88H0Z" />
        <path className={styles.line} d="M0 34Q20 18 40 34T80 34T120 34T160 34" />
      </>
    ),
  },
  {
    name: "Nocturne",
    about: "The day as a glowing ring, the timer at its heart",
    drawing: (
      <>
        <circle className={styles.thin} cx="112" cy="48" r="38" />
        <path className={styles.arc} d="M112 10A38 38 0 0 1 148 60" />
        <path className={styles.line} d="M112 48L137 30" />
      </>
    ),
  },
  {
    name: "Punch",
    about: "The day as a punch card, worked by a command line",
    drawing: (
      <>
        <path className={styles.line} d="M16 10H138L152 24V86H16Z" />
        <path
          className={styles.solid}
          d="M30 28H42V34H30ZM54 28H66V34H54ZM78 44H90V50H78ZM102 44H114V50H102ZM126 44H138V50H126ZM30 64H42V70H30ZM54 64H66V70H54ZM102 64H114V70H102Z"
        />
      </>
    ),
  },
  {
    name: "Pebbles and jar",
    about: "Tasks as pebbles in a stream, focus as water in a jar",
    drawing: (
      <>
        <ellipse className={styles.solid} cx="42" cy="64" rx="32" ry="23" />
        <ellipse className={styles.line} cx="42" cy="64" rx="32" ry="23" />
        <ellipse className={styles.line} cx="96" cy="72" rx="19" ry="14" />
        <ellipse className={styles.line} cx="134" cy="77" rx="13" ry="9" />
      </>
    ),
  },
]

/** The home page: a band for each of the five visions, in its own colours. */
export default function Home() {
  return (
    <main className={styles.home}>
      <h1>Tide</h1>
      <p>A planner for one day at a time, designed five ways.</p>
      <ol>
        {VISIONS.map(({ name, about, drawing }, index) => (
          <li key={name}>
            <Link href={`/vision/${index + 1}/`}>
              <strong>{name}</strong>
              <span>{about}</span>
              <svg viewBox="0 0 160 96" aria-hidden="true">
                {drawing}
              </svg>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
