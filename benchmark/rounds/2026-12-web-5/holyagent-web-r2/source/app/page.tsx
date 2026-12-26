import Link from "next/link"

import styles from "./home.module.css"

const VISIONS = [
  { number: 1, name: "Grid", line: "Three open columns under a large date" },
  { number: 2, name: "Tide coming in", line: "The day as a river that drifts past now" },
  { number: 3, name: "Nocturne", line: "A clock of the waking hours, lit at midnight" },
  { number: 4, name: "Punch", line: "A punch card, run from a command line" },
  { number: 5, name: "Pebbles and jar", line: "A stream of pebbles and a jar of focus" },
] as const

/** The home page: a link to each of the five visions, in that vision's colours. */
export default function Home() {
  return (
    <main className={styles["home"]}>
      <header>
        <h1>Tide</h1>
        <p>One day planner, drawn five ways.</p>
      </header>
      <ul>
        {VISIONS.map(({ number, name, line }) => (
          <li key={number} data-vision={number}>
            <Link href={`/vision/${number}/`} prefetch={false}>
              <span>Vision {number}</span>
              <strong>{name}</strong>
              <span>{line}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
