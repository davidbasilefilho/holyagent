import Link from "next/link"
import type { CSSProperties } from "react"

import styles from "./home.module.css"

const VISIONS = [
  { number: 1, name: "Grid", ground: "#eceff6", ink: "#1238ff" },
  { number: 2, name: "The tide coming in", ground: "#b6e5d5", ink: "#0d4843" },
  { number: 3, name: "Nocturne", ground: "#171b45", ink: "#eaeeff" },
  { number: 4, name: "Punch", ground: "#ffd21f", ink: "#16150f" },
  { number: 5, name: "Pebbles and jar", ground: "#e6cff5", ink: "#3b1145" },
] as const

/** The home page: a link to each of the five visions, each on a colour of its own. */
export default function Home() {
  return (
    <main className={styles.home}>
      <h1>Tide</h1>
      <ul className={styles.list}>
        {VISIONS.map(({ number, name, ground, ink }) => (
          <li key={number} style={{ "--ground": ground, "--ink": ink } as CSSProperties}>
            <Link className={styles.vision} href={`/vision/${number}/`}>
              <span>Vision {number}</span> {name}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
