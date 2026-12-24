import Link from "next/link"

import styles from "./page.module.css"

const VISIONS = [
  { number: 1, name: "Grid", line: "The day as a strict Swiss page" },
  { number: 2, name: "Tide coming in", line: "The day as a river that fills from the left" },
  { number: 3, name: "Nocturne", line: "The day as a ring in the night sky" },
  { number: 4, name: "Punch", line: "The day as a punch card, run by typing" },
  { number: 5, name: "Pebbles and jar", line: "The day as a stream with a pebble for each task" },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles.page}>
      <h1>Tide</h1>
      <p>A day planner, drawn five ways.</p>
      <ol>
        {VISIONS.map(({ number, name, line }) => (
          <li key={number}>
            <Link href={`/vision/${number}/`}>
              <span>Vision {number}</span>
              <strong>{name}</strong>
              <span>{line}</span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
