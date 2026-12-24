import Link from "next/link"

import styles from "./home.module.css"

const VISIONS = [
  { name: "Grid", about: "The day as a ruled page in three columns" },
  { name: "Tide Coming In", about: "The day as a river, with tasks afloat on it" },
  { name: "Nocturne", about: "The day as a ring around the time" },
  { name: "Punch", about: "The day as a punch card with a command line" },
  { name: "Pebbles and Jar", about: "Tasks as pebbles, and a jar that fills as you focus" },
] as const

/** The home page: a band for each of the five visions, in its own colours, that opens it. */
export default function Home() {
  return (
    <main className={styles["home"]}>
      <h1>
        Tide <span>Five visions of a day planner</span>
      </h1>
      <ol>
        {VISIONS.map(({ name, about }, index) => (
          <li key={name}>
            <Link href={`/vision/${index + 1}/`} prefetch={false}>
              <strong>{name}</strong>
              <span>{about}</span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
