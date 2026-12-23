import Link from "next/link"

const VISIONS = [
  { number: 1, name: "Grid", about: "The day as a page set in the Swiss manner." },
  { number: 2, name: "Tide Coming In", about: "Tasks afloat on a river of hours." },
  { number: 3, name: "Nocturne", about: "The day as a clock face at night." },
  { number: 4, name: "Punch", about: "A punch card, also driven from a command line." },
  { number: 5, name: "Pebbles and Jar", about: "Tasks as pebbles in a stream and a glass jar." },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className="home">
      <h1>Tide</h1>
      <p>A day planner with a timeline, a focus timer and a weekly review, designed five ways.</p>
      <ul>
        {VISIONS.map(({ number, name, about }) => (
          <li key={number}>
            <Link href={`/vision/${number}/`}>
              <span>Vision {number}</span>
              <span>
                <strong>{name}</strong>
                {about}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
