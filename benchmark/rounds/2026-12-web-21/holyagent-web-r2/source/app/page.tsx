import Link from "next/link"

import styles from "./home.module.css"

const VISIONS = [
  { name: "Grid", about: "The day as a page set in strict columns, with one blue." },
  { name: "Tide Coming In", about: "The day as a river, and focus as water rising in a band." },
  { name: "Nocturne", about: "The day as a clock face at night, swept by a hand of focus." },
  { name: "Punch", about: "The day as a punch card, run from a command line." },
  { name: "Pebbles and Jar", about: "Tasks as pebbles in a stream, and focus as a filling jar." },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles["page"]}>
      <h1>Tide</h1>
      <p>One day planner, designed five ways.</p>
      <ol>
        {VISIONS.map(({ name, about }, index) => (
          <li key={name}>
            <Link href={`/vision/${index + 1}/`}>
              <span className={styles["swatch"]} data-vision={index + 1} aria-hidden="true" />
              <span className={styles["name"]}>{name}</span>
              <span className={styles["about"]}>{about}</span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
