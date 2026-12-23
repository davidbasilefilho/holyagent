import Link from "next/link"

import styles from "./page.module.css"

const VISIONS = [
  { number: 1, name: "Grid", idea: "The day as a Swiss page: three columns and one blue." },
  { number: 2, name: "Tide coming in", idea: "The day as a river that fills with focus." },
  { number: 3, name: "Nocturne", idea: "The day as a clock face seen at night." },
  { number: 4, name: "Punch", idea: "The day as a punch card, driven by a command line." },
  { number: 5, name: "Pebbles and jar", idea: "Tasks as pebbles in a stream, focus as a jar." },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles.page}>
      <h1>Tide</h1>
      <p>A personal day planner, designed five ways.</p>
      <ul>
        {VISIONS.map(({ number, name, idea }) => (
          <li key={number}>
            <Link href={`/vision/${number}/`}>
              Vision {number}: {name}
            </Link>
            <p>{idea}</p>
          </li>
        ))}
      </ul>
    </main>
  )
}
