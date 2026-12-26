import Link from "next/link"

import s from "./page.module.css"

const VISIONS = [
  ["Grid", "The day as a page set in columns, with one signal blue."],
  ["Tide coming in", "The day as a river, with tasks afloat along the hours."],
  ["Nocturne", "The day as a clock face at night, with a task for each arc."],
  ["Punch", "The day as a punch card, driven by pointer or by phrase."],
  ["Pebbles and jar", "The day as a stream of pebbles, with a jar that fills."],
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={s.home}>
      <h1>Tide</h1>
      <p>Five designs of one day planner: a timeline, a focus timer and a weekly review.</p>
      <ul>
        {VISIONS.map(([name, idea], index) => (
          <li key={name}>
            <Link href={`/vision/${index + 1}/`}>
              <span>Vision {index + 1}</span>
              <strong>{name}</strong>
              <span>{idea}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
