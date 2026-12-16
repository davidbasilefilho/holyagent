import Link from "next/link"

import styles from "./home.module.css"

const VISIONS = [
  {
    number: 1,
    name: "Grid",
    summary:
      "A Swiss-style planner: inbox, a tall vertical timeline and a focus panel on one strict grid.",
  },
  {
    number: 2,
    name: "Current",
    summary:
      "The day as a horizontal tide: tasks float on a band and a tide line sweeps the session.",
  },
  {
    number: 3,
    name: "Nocturne",
    summary:
      "The day as a clock face at night: tasks are arcs on a dial and focus is a sweeping hand.",
  },
  {
    number: 4,
    name: "Punch",
    summary:
      "A keyboard-first punch card: hours as rows of slots and a command bar for everything.",
  },
  {
    number: 5,
    name: "Pebble",
    summary:
      "A tactile, phone-first planner: pebbles in a stream and a jar that fills as you focus.",
  },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Tide</h1>
        <p className={styles.lede}>
          A personal day planner: a timeline you drag tasks onto, a focus timer that runs against it
          and a weekly review. Five separate designs of the same product.
        </p>
      </header>
      <ol className={styles.list}>
        {VISIONS.map((vision) => (
          <li key={vision.number}>
            <Link className={styles.link} href={`/vision/${vision.number}/`}>
              <span className={styles.number} aria-hidden="true">
                {vision.number}
              </span>
              <span className={styles.name}>
                Vision {vision.number}: {vision.name}
              </span>
              <span className={styles.summary}>{vision.summary}</span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
