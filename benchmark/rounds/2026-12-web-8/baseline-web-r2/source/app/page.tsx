import Link from "next/link"

import styles from "./home.module.css"

const VISIONS = [
  { number: 1, name: "Grid", line: "A Swiss page of three open columns and one blue." },
  { number: 2, name: "Tide coming in", line: "The day is a river, and focus is the water rising." },
  { number: 3, name: "Nocturne", line: "A clock face at night, with every task an arc on it." },
  { number: 4, name: "Punch", line: "A punch card of quarter hours, with a command line." },
  { number: 5, name: "Pebbles and jar", line: "Tasks are pebbles, and the timer is a glass jar." },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles["home"]}>
      <h1>Tide</h1>
      <p>Five designs for one day planner. Each has the same day in it, to compare them by.</p>
      <ul>
        {VISIONS.map(({ number, name, line }) => (
          <li key={number}>
            <Link href={`/vision/${number}/`}>
              Vision {number}: {name}
            </Link>
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </main>
  )
}
