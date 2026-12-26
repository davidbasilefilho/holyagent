import Link from "next/link"

import styles from "./page.module.css"

const VISIONS = [
  { number: 1, name: "The grid", about: "The day as a strict column of type, with one blue." },
  { number: 2, name: "The tide", about: "The day as a river that fills as you focus." },
  { number: 3, name: "Nocturne", about: "The day as a glowing ring around the time." },
  { number: 4, name: "Punch card", about: "The day as a card, steered by typed commands." },
  { number: 5, name: "Pebbles and jar", about: "The day as pebbles in a stream, focus as a jar." },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles.home}>
      <h1>Tide</h1>
      <ul>
        {VISIONS.map(({ number, name, about }) => (
          <li key={number}>
            <Link
              href={`/vision/${number}/`}
              prefetch={false}
              data-vision={number}
              className={styles.vision}
            >
              <span className={styles.name}>{name}</span> <span>{about}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
