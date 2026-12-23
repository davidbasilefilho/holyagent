import Link from "next/link"

import styles from "./home.module.css"

const VISIONS = [
  { name: "Grid", about: "The day, the inbox and the timer as three ruled columns." },
  { name: "Tide coming in", about: "The day as a river that drifts sideways, with tasks afloat." },
  { name: "Nocturne", about: "The day as a ring around a clock, at night." },
  { name: "Punch", about: "The day as a punch card that takes typed commands." },
  { name: "Pebbles and jar", about: "Tasks as pebbles in a stream, and focus as a jar of water." },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles.home}>
      <h1>Tide</h1>
      <p>One day planner, designed five ways. Every one of them opens the same Thursday.</p>
      <ol>
        {VISIONS.map(({ name, about }, index) => (
          <li key={name}>
            <Link href={`/vision/${index + 1}/`}>
              <strong>{name}</strong>
              <span>{about}</span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
