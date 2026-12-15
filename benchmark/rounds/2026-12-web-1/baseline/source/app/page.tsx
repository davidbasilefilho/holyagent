import Link from "next/link"

import styles from "./home.module.css"

const VISIONS = [
  {
    number: 1,
    name: "Almanac",
    line: "Your day set like a broadsheet: a ledger timeline, margin notes and a typeset weekly report.",
  },
  {
    number: 2,
    name: "Console",
    line: "A dark track editor for time: clips on lanes, a playhead and a transport-bar timer.",
  },
  {
    number: 3,
    name: "Ebb",
    line: "The day as a tide dial: tasks as arcs on a 24-hour ring, focus rising like water.",
  },
  {
    number: 4,
    name: "Poster",
    line: "Swiss and loud: heavy numerals, hard rules and a full-bleed yellow focus takeover.",
  },
  {
    number: 5,
    name: "Pocket",
    line: "A dot-matrix handheld: pixel digits, segmented progress and three LCD screens.",
  },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Tide</h1>
        <p className={styles.lede}>
          A personal day planner — a timeline you drag tasks onto, a focus timer that runs against it, and a review
          of your week. Five separate designs of the same product.
        </p>
      </header>
      <ol className={styles.list}>
        {VISIONS.map((vision) => (
          <li key={vision.number}>
            <Link href={`/vision/${vision.number}/`} className={styles.card}>
              <span className={styles.number} aria-hidden="true">
                {String(vision.number).padStart(2, "0")}
              </span>
              <span className={styles.name}>
                <span className="sr-only">Vision {vision.number}: </span>
                {vision.name}
              </span>
              <span className={styles.line}>{vision.line}</span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
