import Link from "next/link"

const VISIONS = ["Grid", "Tide Coming In", "Nocturne", "Punch", "Pebbles and Jar"] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main>
      <h1>Tide</h1>
      <ul>
        {VISIONS.map((name, index) => (
          <li key={name}>
            <Link href={`/vision/${index + 1}/`}>
              Vision {index + 1}: {name}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
