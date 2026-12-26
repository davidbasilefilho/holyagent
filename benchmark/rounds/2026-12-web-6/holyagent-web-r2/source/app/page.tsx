import Link from "next/link"

import styles from "./page.module.css"

const VISIONS = [
  { number: 1, name: "Grid", about: "The day as a page in the Swiss manner", tone: "#0a3cff" },
  { number: 2, name: "Tide coming in", about: "The day as a river, tasks afloat", tone: "#82cfbc" },
  { number: 3, name: "Nocturne", about: "The day as a clock face at night", tone: "#20235c" },
  { number: 4, name: "Punch", about: "The day as a punch card", tone: "#ffe100" },
  { number: 5, name: "Pebbles and jar", about: "Tasks as pebbles in a stream", tone: "#e3cff8" },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles["home"]}>
      <h1>Tide</h1>
      <p>One day planner, designed five times.</p>
      <ul>
        {VISIONS.map(({ number, name, about, tone }) => (
          <li key={number}>
            <Link href={`/vision/${number}/`} prefetch={false}>
              <i style={{ background: tone }} aria-hidden="true" />
              <strong>{name}</strong>
              <span>{about}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
