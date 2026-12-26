import Link from "next/link"

import styles from "./home.module.css"

const VISIONS = [
  { name: "Grid", about: "Three ruled columns, one typeface and one blue." },
  { name: "Tide Coming In", about: "The day as a river that moves sideways." },
  { name: "Nocturne", about: "The day as a glowing ring at night." },
  { name: "Punch", about: "A punch card, a command line and yellow slots." },
  { name: "Pebbles and Jar", about: "Tasks as pebbles, focus as water in a jar." },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles.home}>
      <header>
        <h1>Tide</h1>
        <p>
          A personal day planner with a timeline, a focus timer and a weekly review, drawn five
          ways.
        </p>
      </header>
      <ol>
        {VISIONS.map(({ name, about }, index) => (
          <li key={name}>
            <Link href={`/vision/${index + 1}/`} prefetch={false}>
              <span>Vision {index + 1}</span> <strong>{name}</strong> <span>{about}</span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
