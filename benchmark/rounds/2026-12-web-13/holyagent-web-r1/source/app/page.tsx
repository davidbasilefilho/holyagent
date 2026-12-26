import Link from "next/link"
import type { ReactNode } from "react"

import "./home.css"

interface Vision {
  readonly number: number
  readonly name: string
  readonly note: string
  /** A small drawing of what the day looks like there, on a 120 by 80 field. */
  readonly sketch: ReactNode
}

const VISIONS: ReadonlyArray<Vision> = [
  {
    number: 1,
    name: "Grid",
    note: "Three columns, hairlines and one blue.",
    sketch: (
      <>
        <path className="line" d="M14 16H36M44 16H82M90 16H106" />
        <path className="soft" d="M44 24H82V34H44ZM44 54H82V64H44Z" />
        <path className="key" d="M44 37H82V51H44ZM90 24H106V28H90Z" />
        <path className="soft" d="M14 24H36V27H14ZM14 32H36V35H14ZM14 40H36V43H14Z" />
      </>
    ),
  },
  {
    number: 2,
    name: "Tide coming in",
    note: "The day as a river that carries the tasks.",
    sketch: (
      <>
        <path className="soft" d="M0 44Q15 36 30 44T60 44T90 44T120 44V80H0Z" />
        <path className="key" d="M0 80V52Q8 48 16 52T32 52T46 52V80Z" />
        <rect className="card" x="24" y="30" width="42" height="24" rx="8" />
        <rect className="card" x="76" y="30" width="28" height="24" rx="8" />
      </>
    ),
  },
  {
    number: 3,
    name: "Nocturne",
    note: "A clock ring that turns to the chosen task.",
    sketch: (
      <>
        <circle className="soft" cx="60" cy="40" r="26" />
        <path className="key" d="M60 14A26 26 0 0 1 84.4 31" />
        <path className="rest" d="M80.5 56.7A26 26 0 0 1 60 66" />
        <path className="hand" d="M60 40L66 18" />
      </>
    ),
  },
  {
    number: 4,
    name: "Punch",
    note: "A punch card of quarter hours, run by commands.",
    sketch: (
      <>
        <path className="key" d="M36 14H108V26H36ZM60 40H108V52H60Z" />
        <path
          className="hole"
          d="M41 18H49V22H41ZM59 18H67V22H59ZM77 18H85V22H77ZM95 18H103V22H95ZM65 44H73V48H65Z"
        />
        <path className="line" d="M12 14H108V66H12ZM36 14V66M12 26H108M12 40H108M12 52H108" />
      </>
    ),
  },
  {
    number: 5,
    name: "Pebbles and jar",
    note: "Tasks as pebbles, in a stream or in a jar.",
    sketch: (
      <>
        <path className="soft" d="M22 0C52 22 4 52 34 80H58C28 52 76 22 46 0Z" />
        <circle className="one" cx="34" cy="28" r="9" />
        <circle className="two" cx="36" cy="58" r="11" />
        <path
          className="line"
          d="M80 22H102M83 22V28Q76 31 76 38V62Q76 68 82 68H100Q106 68 106 62V38Q106 31 99 28V22"
        />
        <circle className="three" cx="85" cy="60" r="7" />
        <circle className="one" cx="98" cy="61" r="6" />
      </>
    ),
  },
]

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className="home">
      <h1>Tide</h1>
      <p>A day planner with a timeline, a focus timer and a weekly review, designed five ways.</p>
      <ul>
        {VISIONS.map(({ number, name, note, sketch }) => (
          <li key={number}>
            <Link href={`/vision/${number}/`} data-vision={number}>
              <svg viewBox="0 0 120 80" aria-hidden="true">
                {sketch}
              </svg>
              <span className="home-text">
                <strong>
                  Vision {number}: {name}
                </strong>
                <span>{note}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
