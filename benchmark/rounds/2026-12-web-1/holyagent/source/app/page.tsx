import Link from "next/link"

import styles from "./home.module.css"

const VISIONS = [
  { number: 1, name: "Broadsheet", summary: "Your day as a morning newspaper: columns, serif headlines, ink and one red accent." },
  { number: 2, name: "Console", summary: "A dark studio console: tasks as clips on lanes, a playhead and a transport bar." },
  { number: 3, name: "Sundial", summary: "The day as a 24-hour dial under a sky that follows the time of day." },
  { number: 4, name: "Corkboard", summary: "Chunky, tactile cards in bold color with a full-screen focus poster." },
  { number: 5, name: "Undertow", summary: "Calm deep water: the waterline rises with the day and focus drains like a tide." },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Tide</h1>
        <p className={styles.lede}>
          A personal day planner: a timeline, a focus timer and a weekly review. Five separate designs of the same
          product.
        </p>
      </header>
      <ul className={styles.list}>
        {VISIONS.map((vision) => (
          <li key={vision.number}>
            <Link className={styles.card} href={`/vision/${vision.number}/`}>
              <span className={styles.number}>Vision {vision.number}</span>
              <span className={styles.name}>{vision.name}</span>
              <span className={styles.summary}>{vision.summary}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
