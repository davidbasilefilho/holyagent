import { GeistSans } from "geist/font/sans"
import Link from "next/link"
import type { ReactNode } from "react"

import styles from "./home.module.css"

interface Vision {
  readonly number: number
  readonly name: string
  readonly line: string
  /** The vision's timeline in miniature, in its own colours. */
  readonly sketch: ReactNode
}

const VISIONS: ReadonlyArray<Vision> = [
  {
    number: 1,
    name: "Grid",
    line: "The day as a ruled page: inbox, timeline and focus in three columns.",
    sketch: (
      <>
        <rect width="120" height="72" fill="#fff" />
        <path d="M20 12h80M20 28h80M20 44h80M20 60h80" stroke="#c9ced6" />
        <rect x="44" y="13" width="56" height="14" fill="#e6e9ee" />
        <rect x="44" y="29" width="56" height="22" fill="#1f4fe0" />
        <path d="M20 38h80" stroke="#0b0d10" strokeWidth="1.5" />
      </>
    ),
  },
  {
    number: 2,
    name: "Tide Coming In",
    line: "The day as a river from left to right that fills as time passes.",
    sketch: (
      <>
        <rect width="120" height="72" fill="#eef8f4" />
        <path d="M0 26q15-6 30 0t30 0 30 0 30 0v28H0z" fill="#cfece4" />
        <path d="M0 26q15-6 30 0t22 1v27H0z" fill="#7cc9bb" />
        <rect x="10" y="32" width="26" height="15" rx="5" fill="#fff" />
        <rect x="42" y="32" width="38" height="15" rx="5" fill="#fff" />
        <rect x="90" y="32" width="18" height="15" rx="5" fill="#fff" />
      </>
    ),
  },
  {
    number: 3,
    name: "Nocturne",
    line: "The day as a glowing ring at night, with a hand that sweeps it.",
    sketch: (
      <>
        <rect width="120" height="72" fill="#12143a" />
        <g fill="none" strokeWidth="7" strokeLinecap="round">
          <circle cx="60" cy="36" r="24" stroke="#262a5e" />
          <path d="M60 12a24 24 0 0 1 20 11" stroke="#8ff0c8" />
          <path d="M84 38a24 24 0 0 1-13 19" stroke="#ffb59a" />
          <path d="M44 54a24 24 0 0 1-8-18" stroke="#a9d8ff" />
        </g>
        <path d="M60 36V22" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      </>
    ),
  },
  {
    number: 4,
    name: "Punch",
    line: "The day as a punch card, driven by a command line.",
    sketch: (
      <>
        <rect width="120" height="72" fill="#fff" />
        <path d="M12 9h48v13H12zM60 29h48v13H60zM12 49h72v13H12z" fill="#ffe600" />
        <path
          d="M12 9h96v13H12zM12 29h96v13H12zM12 49h96v13H12zM36 9v53M60 9v53M84 9v53"
          fill="none"
          stroke="#000"
          strokeWidth="1.5"
        />
        <path d="M16 18h16M40 18h16" stroke="#000" strokeWidth="4" />
      </>
    ),
  },
  {
    number: 5,
    name: "Pebbles and Jar",
    line: "The day as a stream you set pebbles in, and a jar that fills with focus.",
    sketch: (
      <>
        <rect width="120" height="72" fill="#dcc6fa" />
        <path d="M50 0q-22 20 0 40t0 32" fill="none" stroke="#bfe3ff" strokeWidth="30" />
        <g stroke="#40164a" strokeWidth="2">
          <ellipse cx="42" cy="14" rx="11" ry="8" fill="#ffcb94" />
          <ellipse cx="52" cy="42" rx="14" ry="10" fill="#ffb0cd" />
          <path d="M86 22h18v5q5 3 5 9v18q0 6-6 6H87q-6 0-6-6V36q0-6 5-9z" fill="#fff" />
        </g>
        <path d="M82 46h26v8q0 5-5 5H87q-5 0-5-5z" fill="#7cc2ff" />
      </>
    ),
  },
]

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={`${GeistSans.variable} ${styles.page}`}>
      <h1>Tide</h1>
      <p>
        Five designs of one day planner. Every vision opens on the same example day at 10:24, and
        its clock runs from there.
      </p>
      <ol>
        {VISIONS.map(({ number, name, line, sketch }) => (
          <li key={number}>
            {/* No prefetch: it would load the typefaces of all five visions for one choice. */}
            <Link href={`/vision/${number}/`} prefetch={false}>
              <svg viewBox="0 0 120 72" aria-hidden="true">
                {sketch}
              </svg>
              <span>
                <strong>
                  Vision {number}: {name}
                </strong>{" "}
                {line}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
