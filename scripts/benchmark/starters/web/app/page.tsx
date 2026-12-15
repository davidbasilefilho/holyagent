import Link from "next/link"

const VISIONS = [1, 2, 3, 4, 5] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main>
      <h1>Tide</h1>
      <ul>
        {VISIONS.map((number) => (
          <li key={number}>
            <Link href={`/vision/${number}/`}>Vision {number}</Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
