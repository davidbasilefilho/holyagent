import Link from "next/link"

import styles from "./home.module.css"

const VISIONS = [
  { number: 1, name: "Grid", line: "A Swiss page of three open columns, with one blue." },
  { number: 2, name: "Tide Coming In", line: "The day as a river that fills as you focus." },
  { number: 3, name: "Nocturne", line: "The day as a clock face at night, in arcs of light." },
  { number: 4, name: "Punch", line: "A punch card of quarter hours and a line to type at." },
  { number: 5, name: "Pebbles and Jar", line: "Tasks as pebbles in a stream and a jar of focus." },
] as const

/** The home page: a link to each of the five visions, each in that vision's own colours. */
export default function Home() {
  return (
    <main className={styles.home}>
      <header className={styles.head}>
        <h1>Tide</h1>
        <p>One day planner, designed five ways.</p>
      </header>
      <ul className={styles.list}>
        {VISIONS.map(({ number, name, line }) => (
          <li key={number}>
            <Link className={styles.link} data-vision={number} href={`/vision/${number}/`}>
              <span className={styles.name}>{name}</span>
              <span className={styles.line}>{line}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
