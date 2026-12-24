import Link from "next/link"

import styles from "./page.module.css"

const VISIONS = [
  { number: 1, name: "Grid", idea: "The day set as a Swiss page, in columns" },
  { number: 2, name: "Tide coming in", idea: "The day as a river that fills as you focus" },
  { number: 3, name: "Nocturne", idea: "The day as a clock face seen at night" },
  { number: 4, name: "Punch", idea: "The day as a punch card with a command line" },
  { number: 5, name: "Pebbles and jar", idea: "Tasks as pebbles on a stream, focus as a jar" },
] as const

/** The home page: a link to each of the five visions, each in that vision's own colours. */
export default function Home() {
  return (
    <main className={styles.page}>
      <h1>Tide, a day planner in five designs</h1>
      <ul>
        {VISIONS.map(({ number, name, idea }) => (
          <li key={number}>
            <Link href={`/vision/${number}/`} prefetch={false} data-vision={number}>
              <span>Vision {number}</span>
              <strong>{name}</strong>
              <span>{idea}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
