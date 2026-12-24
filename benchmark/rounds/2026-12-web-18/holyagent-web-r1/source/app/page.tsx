import Link from "next/link"

const VISIONS = [
  { number: 1, name: "Grid", about: "The day as a strict page of columns and rules" },
  { number: 2, name: "Tide coming in", about: "The day as a river that fills as you focus" },
  { number: 3, name: "Nocturne", about: "The day as a clock face at night" },
  { number: 4, name: "Punch", about: "The day as a punch card with a command line" },
  { number: 5, name: "Pebbles and jar", about: "The day as pebbles in a stream" },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className="home">
      <header>
        <h1>Tide</h1>
        <p>One day planner, designed five ways.</p>
      </header>
      <ol>
        {VISIONS.map(({ number, name, about }) => (
          <li key={number}>
            <Link href={`/vision/${number}/`}>
              <span>{number}</span>
              <span>{name}</span>
              <span>{about}</span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
