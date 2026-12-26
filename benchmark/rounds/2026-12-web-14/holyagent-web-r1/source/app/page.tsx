import Link from "next/link"
import type { ReactNode } from "react"

import s from "./home.module.css"

const VISIONS: ReadonlyArray<{
  readonly name: string
  readonly about: string
  readonly sign: ReactNode
}> = [
  {
    name: "Grid",
    about: "The day as a Swiss page: one column of hours, ruled lines and a single blue.",
    sign: (
      <>
        <path d="M10 16H70M10 40H70M10 64H70" stroke="#c4c8ce" strokeWidth="1.5" />
        <path d="M24 22H70V34H24Z" fill="#eceef2" />
        <path d="M24 40H70V58H24Z" fill="#0a3cff" />
      </>
    ),
  },
  {
    name: "Tide coming in",
    about: "The day as a river from left to right, with the water rising as you focus.",
    sign: (
      <>
        <path d="M0 0H80V80H0Z" fill="#e4f3ec" />
        <path d="M14 24H42V50H14Z" fill="#d3e4f6" stroke="#0f5e5a" strokeWidth="1.5" />
        <path d="M0 48Q10 42 20 48T40 48T60 48T80 48V80H0Z" fill="#7cc7ad" />
      </>
    ),
  },
  {
    name: "Nocturne",
    about: "The day as a ring at night, turning slowly around the time that is left.",
    sign: (
      <>
        <path d="M0 0H80V80H0Z" fill="#12103a" />
        <circle cx="40" cy="40" r="25" fill="none" stroke="#2c2a6b" strokeWidth="9" />
        <path d="M40 15A25 25 0 0 1 62 28" fill="none" stroke="#a9d3ff" strokeWidth="9" />
        <path d="M64 47A25 25 0 0 1 54 61" fill="none" stroke="#ffcf9e" strokeWidth="9" />
      </>
    ),
  },
  {
    name: "Punch",
    about: "The day as a punch card in black and yellow, run from a command line.",
    sign: (
      <>
        <path d="M0 0H80V80H0Z" fill="#fff" />
        <path d="M10 26H70V42H10Z" fill="#ffe500" />
        <path
          d="M10 10H70V70H10ZM10 26H70M10 42H70M10 58H70M25 10V70M40 10V70M55 10V70"
          fill="none"
          stroke="#000"
          strokeWidth="2"
        />
        <path d="M14 34H21V38H14ZM29 34H36V38H29Z" />
      </>
    ),
  },
  {
    name: "Pebbles and jar",
    about: "The day as a stream with a pebble for each task, and a glass jar for the timer.",
    sign: (
      <>
        <path d="M0 0H80V80H0Z" fill="#dfcdfa" />
        <path d="M24 0C60 26 6 52 44 80" fill="none" stroke="#cbe7fd" strokeWidth="30" />
        <ellipse
          cx="36"
          cy="24"
          rx="12"
          ry="11"
          fill="#ffc793"
          stroke="#85410a"
          strokeWidth="2.5"
        />
        <ellipse cx="33" cy="56" rx="8" ry="7" fill="#a4ecca" stroke="#12573c" strokeWidth="2.5" />
      </>
    ),
  },
]

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={s.page}>
      <h1>Tide</h1>
      <p>One day planner, drawn five ways.</p>
      <ol className={s.visions}>
        {VISIONS.map(({ name, about, sign }, index) => (
          <li key={name}>
            <Link href={`/vision/${index + 1}/`} className={s.vision}>
              <svg viewBox="0 0 80 80" aria-hidden="true">
                {sign}
              </svg>
              <span className={s.name}>
                {index + 1}. {name}
              </span>
              <span className={s.about}>{about}</span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
