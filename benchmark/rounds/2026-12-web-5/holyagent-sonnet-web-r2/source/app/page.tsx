import Link from "next/link"

import styles from "./page.module.css"

const VISIONS = ["Grid", "Tide Coming In", "Nocturne", "Punch", "Pebbles and Jar"] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles.home}>
      <h1>Tide</h1>
      <ul>
        {VISIONS.map((name, index) => (
          <li key={name}>
            <Link href={`/vision/${index + 1}/`} prefetch={false}>
              Vision {index + 1} <span>{name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
