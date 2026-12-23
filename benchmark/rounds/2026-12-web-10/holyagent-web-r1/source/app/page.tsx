import Link from "next/link"

import styles from "./home.module.css"

const VISIONS = [
  { name: "Grid", about: "Three open columns, hairlines and one signal blue" },
  { name: "Tide Coming In", about: "The day as a river, with time flowing left to right" },
  { name: "Nocturne", about: "The waking hours as a ring around one large light clock" },
  { name: "Punch", about: "A punch card of quarter hours, run from a command line" },
  { name: "Pebbles and Jar", about: "A pile, a winding stream and a jar that fills with focus" },
] as const

/** The home page: a link to each of the five visions, each in the colours of its own. */
export default function Home() {
  return (
    <main className={styles.page}>
      <h1>Tide, five ways to plan a day</h1>
      <ul>
        {VISIONS.map(({ name, about }, index) => (
          <li key={name}>
            <Link href={`/vision/${index + 1}/`}>
              <span className={styles.name}>{name}</span>
              <span>
                Vision {index + 1}. {about}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
