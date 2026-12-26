import Link from "next/link"

import styles from "./home.module.css"

const VISIONS = [
  {
    number: 1,
    name: "Graph paper",
    summary: "The day as a page of an engineer's pad. Focus is a highlighter sweeping across the task.",
  },
  {
    number: 2,
    name: "Moon dial",
    summary: "A 24-hour tide clock. Tasks are arcs on the ring and the timer is a moon that fills as you focus.",
  },
  {
    number: 3,
    name: "Quest log",
    summary: "A side-scrolling pixel level. Tasks are quests worth XP and the timer is an energy bar.",
  },
  {
    number: 4,
    name: "Water column",
    summary: "A phone-first app where focus is a rising water level and Focus mode floods the screen.",
  },
  {
    number: 5,
    name: "Signal box",
    summary: "A track occupation diagram with a station clock and a split-flap departures board.",
  },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles.main}>
      <header className={styles.header}>
        <h1 className={styles.title}>Tide</h1>
        <p className={styles.lede}>
          A personal day planner: a timeline you drag tasks onto, a focus timer that runs against it, and a
          review of the week. Five separate designs of the same product.
        </p>
      </header>
      <ol className={styles.list}>
        {VISIONS.map((vision) => (
          <li key={vision.number}>
            <Link className={styles.link} href={`/vision/${vision.number}/`}>
              <span className={styles.number}>Vision {vision.number}</span>
              <span className={styles.name}>{vision.name}</span>
              <span className={styles.summary}>{vision.summary}</span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
