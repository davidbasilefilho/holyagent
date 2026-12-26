import Link from "next/link"

import s from "./home.module.css"

const VISIONS = [
  { number: 1, name: "Grid", about: "Three open columns, hairlines and one signal blue." },
  { number: 2, name: "Tide coming in", about: "The day as a river, with tasks afloat on it." },
  { number: 3, name: "Nocturne", about: "The waking hours as a glowing ring at night." },
  { number: 4, name: "Punch", about: "A punch card of quarter hours, run from a command line." },
  {
    number: 5,
    name: "Pebbles and jar",
    about: "Pebbles for tasks, a stream and a jar that fills.",
  },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={s.home}>
      <h1>Tide</h1>
      <p>One day planner, five ways to see the day.</p>
      <ul>
        {VISIONS.map(({ number, name, about }) => (
          <li key={number}>
            <Link href={`/vision/${number}/`} className={s.vision}>
              <span className={s.number}>Vision {number}</span>
              <span className={s.name}>{name}</span>
              <span>{about}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
