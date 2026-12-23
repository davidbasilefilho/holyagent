import Link from "next/link"
import type { ReactNode } from "react"

import styles from "./home.module.css"

const VISIONS: ReadonlyArray<{
  readonly number: number
  readonly name: string
  readonly about: string
  readonly sign: ReactNode
}> = [
  {
    number: 1,
    name: "Grid",
    about: "Three open columns and a timeline ruled in hairlines.",
    sign: (
      <>
        <path d="M2 4H158M2 24H158M2 44H158M2 64H158" stroke="#c3c9d0" />
        <path d="M54 24H106V54H54Z" fill="#0a3cff" />
      </>
    ),
  },
  {
    number: 2,
    name: "Tide Coming In",
    about: "The day as a band of water that fills while you focus.",
    sign: (
      <>
        <path d="M0 30Q20 18 40 30T80 30T120 30T160 30V68H0Z" fill="#74c4b2" />
        <path d="M0 46Q20 36 40 46T80 46T120 46T160 46V68H0Z" fill="#0d5c58" />
      </>
    ),
  },
  {
    number: 3,
    name: "Nocturne",
    about: "A ring clock at night, with a hand that sweeps through the task.",
    sign: (
      <g fill="none" strokeLinecap="round" strokeWidth="7">
        <circle cx="126" cy="34" r="28" stroke="#2c336f" />
        <path d="M126 6A28 28 0 0 1 154 34" stroke="#a5f0d0" />
        <path d="M146 54A28 28 0 0 1 118 61" stroke="#ffb3c4" />
        <path d="M126 34V16" stroke="#fff" strokeWidth="3" />
      </g>
    ),
  },
  {
    number: 4,
    name: "Punch",
    about: "A punch card for the day, run by typed commands.",
    sign: (
      <path
        d="M4 8H36V24H4ZM44 8H76V24H44ZM84 8H116V24H84ZM124 8H156V24H124ZM4 40H36V56H4ZM84 40H116V56H84Z"
        fill="#000"
      />
    ),
  },
  {
    number: 5,
    name: "Pebbles and Jar",
    about: "Tasks are pebbles, set in a stream and dropped into a jar.",
    sign: (
      <g strokeWidth="3">
        <ellipse cx="54" cy="48" rx="24" ry="17" fill="#93d3f8" stroke="#22638c" />
        <ellipse cx="102" cy="50" rx="19" ry="14" fill="#ffc391" stroke="#96480c" />
        <ellipse cx="78" cy="20" rx="17" ry="12" fill="#ffadc7" stroke="#9a2f56" />
        <ellipse cx="138" cy="54" rx="13" ry="10" fill="#a6edc9" stroke="#1e6c47" />
      </g>
    ),
  },
]

/** The home page: the five visions of Tide, each a band in its own colours. */
export default function Home() {
  return (
    <main className={styles.home}>
      <header>
        <h1>Tide</h1>
        <p>One day planner, designed five ways.</p>
      </header>
      <ul>
        {VISIONS.map(({ number, name, about, sign }) => (
          <li key={number}>
            <Link href={`/vision/${number}/`} data-vision={number} className={styles.band}>
              <span>
                <strong>{name}</strong>
                <span>{about}</span>
              </span>
              <svg viewBox="0 0 160 68" aria-hidden="true">
                {sign}
              </svg>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
