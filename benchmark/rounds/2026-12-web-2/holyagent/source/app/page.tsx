import Link from "next/link"

import styles from "./page.module.css"

const VISIONS = [
  {
    number: 1,
    name: "Broadsheet",
    summary: "The day as a newspaper: a ruled ledger, notes in the margin, the week as an editorial.",
  },
  {
    number: 2,
    name: "Moonpool",
    summary: "The day as a tide clock at night: tasks are arcs on a luminous dial.",
  },
  {
    number: 3,
    name: "Ticker",
    summary: "A brutalist, keyboard-first board: time runs left to right in monospace.",
  },
  {
    number: 4,
    name: "Pebble",
    summary: "A soft, tactile app of pebbles and stickers, with a full-screen focus mode.",
  },
  {
    number: 5,
    name: "Console",
    summary: "A dense three-pane pro tool: inbox, day calendar, inspector and analytics.",
  },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Tide</h1>
        <p className={styles.lede}>
          A personal day planner in five design visions. Each one has the same timeline, focus
          timer and weekly review, designed from scratch.
        </p>
      </header>
      <ol className={styles.list}>
        {VISIONS.map((vision) => (
          <li key={vision.number}>
            <Link className={styles.card} href={`/vision/${vision.number}/`}>
              <span className={styles.number} aria-hidden="true">
                {vision.number}
              </span>
              <span className={styles.body}>
                <span className={styles.name}>
                  Vision {vision.number}: {vision.name}
                </span>
                <span className={styles.summary}>{vision.summary}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
