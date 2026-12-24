import Link from "next/link"
import type { ReactNode } from "react"

import { cx } from "./tide/cx"

import styles from "./home.module.css"

const VISIONS: ReadonlyArray<{
  readonly name: string
  readonly about: string
  readonly look: string | undefined
  readonly picture: ReactNode
}> = [
  {
    name: "Grid",
    about: "Three exact columns, black on white, with one blue line for now.",
    look: styles.grid,
    picture: (
      <>
        <path
          d="M20 20.5H180M20 60.5H180M20 100.5H180M20 140.5H180M20 180.5H180"
          stroke="#8b939d"
        />
        <path
          d="M60 24H180V56H60ZM60 104H180V176H60Z"
          fill="#fff"
          stroke="#0b0d10"
          strokeWidth="2"
        />
        <path d="M20 84H180" stroke="#0b3bff" strokeWidth="5" />
      </>
    ),
  },
  {
    name: "Tide coming in",
    about: "The day is a river, and focused time is water that rises.",
    look: styles.shore,
    picture: (
      <>
        <path d="M0 96q25-22 50 0t50 0 50 0 50 0V164q-25 22-50 0t-50 0-50 0-50 0Z" fill="#86ccb8" />
        <rect
          x="34"
          y="88"
          width="74"
          height="62"
          rx="22"
          fill="#fff"
          stroke="#0d4744"
          strokeWidth="3"
        />
        <path d="M144 60V178" stroke="#0e6b62" strokeWidth="4" />
        <circle cx="144" cy="56" r="13" fill="#0e6b62" />
      </>
    ),
  },
  {
    name: "Nocturne",
    about: "A glowing dial for the night, with the hours as arcs of light.",
    look: styles.nocturne,
    picture: (
      <g fill="none" strokeWidth="18" strokeLinecap="round">
        <circle cx="100" cy="100" r="72" stroke="#30357a" />
        <path d="M100 28A72 72 0 0 1 168 76" stroke="#8fb4ff" />
        <path d="M168 124A72 72 0 0 1 112 171" stroke="#c9a7ff" />
        <path d="M64 162A72 72 0 0 1 29 112" stroke="#7fe0cf" />
        <path d="M54 54 42 42" stroke="#fff" strokeWidth="5" />
      </g>
    ),
  },
  {
    name: "Punch",
    about: "A punch card for the day, worked from a command line.",
    look: styles.punch,
    picture: (
      <>
        <path
          d="M52 12H188V188H12V52Z"
          fill="#fff"
          stroke="#000"
          strokeWidth="6"
          strokeLinejoin="miter"
        />
        <path
          fill="#000"
          d="M36 80h26v12H36zM74 80h26v12H74zM112 80h26v12h-26zM36 112h26v12H36zM112 112h26v12h-26zM74 144h26v12H74zM112 144h26v12h-26zM150 144h16v12h-16z"
        />
      </>
    ),
  },
  {
    name: "Pebbles and Jar",
    about: "Tasks are pebbles in a stream, and the timer is a jar of water.",
    look: styles.pebbles,
    picture: (
      <g stroke="#3a1448" strokeWidth="5">
        <path
          d="M66 40C66 56 40 58 40 86V162Q40 186 66 186H134Q160 186 160 162V86C160 58 134 56 134 40Z"
          fill="#fff"
        />
        <path
          d="M43 124q29-12 57 0t57 0V162Q157 183 134 183H66Q43 183 43 162Z"
          fill="#8cc4f4"
          stroke="none"
        />
        <ellipse cx="72" cy="162" rx="21" ry="17" fill="#92d2ff" />
        <ellipse cx="118" cy="162" rx="22" ry="18" fill="#ffa6c5" />
        <ellipse cx="94" cy="130" rx="19" ry="15" fill="#fff0b3" />
        <rect x="56" y="20" width="88" height="21" rx="10" fill="#ffa6c5" />
      </g>
    ),
  },
]

/** The home page: a link to each of the five visions, in that vision's colours. */
export default function Home() {
  return (
    <main className={styles.root}>
      <header className={styles.head}>
        <h1>Tide</h1>
        <p>One day planner, designed five ways.</p>
      </header>
      <ul className={styles.strips}>
        {VISIONS.map(({ name, about, look, picture }, index) => (
          <li key={name}>
            <Link
              href={`/vision/${index + 1}/`}
              prefetch={false}
              className={cx(styles.strip, look)}
            >
              <span className={styles.number}>{index + 1}</span>{" "}
              <svg viewBox="0 0 200 200" fill="none" aria-hidden="true">
                {picture}
              </svg>
              <strong>{name}</strong> <span className={styles.about}>{about}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
