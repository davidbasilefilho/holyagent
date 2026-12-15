import { IconArrowUpRight } from "@tabler/icons-react"
import Link from "next/link"

import styles from "./home.module.css"

const VISIONS = [
  {
    number: 1,
    name: "Broadsheet",
    line: "Your day as a morning newspaper: serif headlines, a ledger timeline, the week in review as an editorial spread.",
  },
  {
    number: 2,
    name: "Signal",
    line: "A dark instrument console: a horizontal tape of the day, a pixel readout for focus, telemetry for the week.",
  },
  {
    number: 3,
    name: "Orbit",
    line: "The day as one revolution: tasks are arcs on a 24-hour dial, and the week becomes seven concentric rings.",
  },
  {
    number: 4,
    name: "Poster",
    line: "Swiss and brutalist: every hour a full-width row, giant condensed numerals, a focus poster you can read across the room.",
  },
  {
    number: 5,
    name: "Shoreline",
    line: "Soft and tactile: free time as open water between tasks, a rising tide while you focus, a tide chart of the week.",
  },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles.main}>
      <header className={styles.header}>
        <h1 className={styles.title}>Tide</h1>
        <p className={styles.lede}>
          A personal day planner: a timeline you drag tasks onto, a focus timer that runs against it,
          and a weekly review. Five separate designs of the same product.
        </p>
      </header>
      <ol className={styles.list}>
        {VISIONS.map((vision) => (
          <li key={vision.number}>
            <Link className={styles.card} href={`/vision/${vision.number}/`}>
              <span className={styles.number} aria-hidden="true">
                {String(vision.number).padStart(2, "0")}
              </span>
              <span className={styles.body}>
                <span className={styles.name}>
                  Vision {vision.number}: {vision.name}
                </span>
                <span className={styles.line}>{vision.line}</span>
              </span>
              <IconArrowUpRight className={styles.arrow} aria-hidden="true" size={20} />
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
