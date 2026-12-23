import Link from "next/link"

import styles from "./page.module.css"

const VISIONS = [
  { number: 1, name: "Grid", about: "The day as a printed page: three columns and one blue." },
  {
    number: 2,
    name: "Tide Coming In",
    about: "The day as a river that carries your tasks past you.",
  },
  { number: 3, name: "Nocturne", about: "The day as a ring of light on a night sky." },
  { number: 4, name: "Punch", about: "The day as a punch card, run by a command line." },
  { number: 5, name: "Pebbles and Jar", about: "The day as a stream of pebbles that fill a jar." },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles["home"]}>
      <h1>Tide</h1>
      <p>
        One day planner, drawn five ways. Each has a timeline, a focus timer and a look back at the
        week.
      </p>
      <ul>
        {VISIONS.map(({ number, name, about }) => (
          <li key={number}>
            <Link href={`/vision/${number}/`}>
              <strong>{name}</strong>
              <span>{about}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
