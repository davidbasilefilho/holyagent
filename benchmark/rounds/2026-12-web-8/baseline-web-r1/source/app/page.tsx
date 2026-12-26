import Link from "next/link"

import s from "./page.module.css"

const VISIONS = [
  { name: "Grid", about: "The day as a page set in the Swiss manner." },
  { name: "Tide Coming In", about: "The day as a river, with tasks afloat along the hours." },
  { name: "Nocturne", about: "The day as a clock face at night, each task an arc on the ring." },
  { name: "Punch", about: "The day as a punch card, driven by hand or by command line." },
  { name: "Pebbles and Jar", about: "Tasks as pebbles in a stream, and a jar for the timer." },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={s.home}>
      <h1>Tide</h1>
      <p>One day planner, designed five ways.</p>
      <ol>
        {VISIONS.map(({ name, about }, index) => (
          <li key={name}>
            <Link href={`/vision/${index + 1}/`}>
              Vision {index + 1}: {name}
            </Link>
            <p>{about}</p>
          </li>
        ))}
      </ol>
    </main>
  )
}
