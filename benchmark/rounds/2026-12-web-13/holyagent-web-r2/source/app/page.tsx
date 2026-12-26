import Link from "next/link"

import s from "./page.module.css"

const VISIONS = [
  { number: 1, name: "Grid", about: "Three columns and hairlines, set like a Swiss timetable." },
  { number: 2, name: "Tide coming in", about: "The day as a river that fills as you focus." },
  { number: 3, name: "Nocturne", about: "The whole day around one clock at night." },
  { number: 4, name: "Punch", about: "A punch card for the day, with a command line." },
  { number: 5, name: "Pebbles and jar", about: "Tasks as pebbles, set down in a stream." },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={s["home"]}>
      <h1>Tide</h1>
      <p>A personal day planner, designed five ways.</p>
      <ol>
        {VISIONS.map(({ number, name, about }) => (
          <li key={number}>
            <Link href={`/vision/${number}/`} prefetch={false}>
              <span className={s["name"]}>
                Vision {number}: {name}
              </span>
              <span className={s["about"]}>{about}</span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
