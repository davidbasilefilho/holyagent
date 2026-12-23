import Link from "next/link"

import styles from "./page.module.css"

const VISIONS = [
  { name: "Grid", idea: "The day as a page set in the Swiss manner" },
  { name: "Tide Coming In", idea: "The day as a river that fills with focus" },
  { name: "Nocturne", idea: "The day as a clock face at night" },
  { name: "Punch", idea: "The day as a punch card with a command line" },
  { name: "Pebbles and Jar", idea: "The day as a stream, its tasks as pebbles" },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles.home}>
      <h1>Tide</h1>
      <p>A personal day planner, designed five ways.</p>
      <ol>
        {VISIONS.map(({ name, idea }, index) => (
          <li key={name}>
            <Link href={`/vision/${index + 1}/`}>
              <span>Vision {index + 1}</span> <strong>{name}</strong> <small>{idea}</small>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
