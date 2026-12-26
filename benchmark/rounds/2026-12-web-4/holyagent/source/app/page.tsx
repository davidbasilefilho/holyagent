import Link from "next/link"

import styles from "./home.module.css"

const VISIONS = [
  {
    number: 1,
    name: "Shoreline",
    line: "The day as a coast; focus is the tide rising over a stone.",
  },
  {
    number: 2,
    name: "Departures",
    line: "The day as a station board; focus calls a task to board.",
  },
  { number: 3, name: "Dial", line: "The day as one 24-hour face; focus is the sweeping hand." },
  {
    number: 4,
    name: "Mosaic",
    line: "The day as quarter-hour tiles; focus fills them one by one.",
  },
  { number: 5, name: "Daybook", line: "The day as a written page; focus draws an ink underline." },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles.home}>
      <h1 className={styles.title}>Tide</h1>
      <p className={styles.lede}>
        A personal day planner: a timeline, a focus timer and a weekly review, in five designs.
      </p>
      <ol className={styles.list}>
        {VISIONS.map((vision) => (
          <li key={vision.number}>
            <Link className={styles.link} href={`/vision/${vision.number}/`}>
              <span className={styles.number}>Vision {vision.number}</span>
              <span className={styles.name}>{vision.name}</span>
              <span className={styles.line}>{vision.line}</span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
