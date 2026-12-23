import Link from "next/link"

import css from "./home.module.css"

const VISIONS = [
  { name: "Grid", line: "Three open columns, hairlines and one blue." },
  { name: "Tide coming in", line: "The day as a river that carries your tasks past now." },
  { name: "Nocturne", line: "Your waking hours on a glowing dial, for late at night." },
  { name: "Punch", line: "A punch card, a command line and hot yellow." },
  {
    name: "Pebbles and jar",
    line: "Candy pebbles in a stream, and a jar that fills as you focus.",
  },
]

export default function Home() {
  return (
    <main className={css["home"]}>
      <h1>Tide</h1>
      <p>A planner for one day, designed five ways.</p>
      <ol>
        {VISIONS.map(({ name, line }, index) => (
          <li key={name}>
            <Link href={`/vision/${index + 1}/`}>
              <span aria-hidden="true">{index + 1}</span>
              <strong>{name}</strong>
              <small>{line}</small>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
