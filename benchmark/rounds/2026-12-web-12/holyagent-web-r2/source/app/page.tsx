import Link from "next/link"

import s from "./home.module.css"

const VISIONS = [
  { number: 1, name: "Grid", says: "The day set like a Swiss timetable." },
  {
    number: 2,
    name: "Tide Coming In",
    says: "The day as a band of water that rises as you focus.",
  },
  { number: 3, name: "Nocturne", says: "The day as a glowing ring on a night sky." },
  { number: 4, name: "Punch", says: "The day as a punch card you type commands to." },
  {
    number: 5,
    name: "Pebbles and Jar",
    says: "The day as pebbles you carry from a pile to a stream.",
  },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={s.home}>
      <h1>Tide</h1>
      <p>One day planner, designed five times.</p>
      <ul>
        {VISIONS.map(({ number, name, says }) => (
          <li key={number}>
            {/* No prefetch: it would load the fonts of all five visions for a page that shows none. */}
            <Link
              href={`/vision/${number}/`}
              prefetch={false}
              data-vision={number}
              className={s.link}
            >
              <span>Vision {number}</span>
              <b>{name}</b>
              <span>{says}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
