import Link from "next/link"
import type { ReactNode } from "react"

import styles from "./home.module.css"

interface Vision {
  readonly name: string
  readonly line: string
  /** A small drawing of how the vision shows a day. */
  readonly drawing: ReactNode
}

const VISIONS: ReadonlyArray<Vision> = [
  {
    name: "Grid",
    line: "Inbox, day and week in three open columns, set like a Swiss timetable.",
    drawing: (
      <>
        <path d="M0 12H120M0 31H120M0 50H120M0 69H120" className={styles.hair} />
        <path d="M30 13H74V49H30zM84 32H120V68H84z" className={styles.solid} />
        <path d="M30 51H74V68H30z" className={styles.mark} />
      </>
    ),
  },
  {
    name: "Tide coming in",
    line: "The day is a river. Tasks float on it and the water carries them to now.",
    drawing: (
      <>
        <path d="M0 40Q15 28 30 40T60 40T90 40T120 40V80H0z" className={styles.solid} />
        <path d="M14 24H52V38H14z" className={styles.mark} />
        <path d="M78 12V80" className={styles.line} />
      </>
    ),
  },
  {
    name: "Nocturne",
    line: "Twenty-four hours as one ring of light, with a hand that sweeps through it.",
    drawing: (
      <>
        <circle cx={60} cy={40} r={32} className={styles.hair} />
        <path d="M60 8A32 32 0 0 1 91 32" className={styles.arc} />
        <path d="M34 59A32 32 0 0 1 28.5 36" className={styles.arc} />
        <path d="M60 40L85 60" className={styles.line} />
      </>
    ),
  },
  {
    name: "Punch",
    line: "The day is a punched card. Type a command, or drop a card in a column.",
    drawing: (
      <>
        <path d="M12 6H108V74H0V18z" className={styles.solid} />
        <path
          d="M18 22H26V36H18zM42 22H50V36H42zM54 22H62V36H54zM30 46H38V60H30zM78 46H86V60H78z"
          className={styles.mark}
        />
      </>
    ),
  },
  {
    name: "Pebbles and jar",
    line: "Every task is a pebble in a stream, and the timer is a jar filling with water.",
    drawing: (
      <>
        <path d="M38 -20C90 20 14 54 68 100" className={styles.river} />
        <ellipse cx={59} cy={22} rx={17} ry={12} className={styles.mark} />
        <ellipse cx={47} cy={57} rx={12} ry={9} className={styles.mark} />
      </>
    ),
  },
]

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles.page}>
      <header>
        <h1>Tide</h1>
        <p>One day planner, designed five ways.</p>
      </header>
      <ol>
        {VISIONS.map(({ name, line, drawing }, index) => (
          <li key={name}>
            {/* Fetching all five ahead would load styles this page never uses. */}
            <Link
              href={`/vision/${index + 1}/`}
              prefetch={false}
              data-vision={index + 1}
              className={styles.band}
            >
              <span className={styles.number}>{index + 1}</span>
              <span className={styles.words}>
                <strong>{name}</strong>
                <span>{line}</span>
              </span>
              <svg viewBox="0 0 120 80" aria-hidden="true" focusable="false">
                {drawing}
              </svg>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
