import Link from "next/link"
import type { ReactNode } from "react"

import styles from "./home.module.css"

interface Entry {
  readonly name: string
  readonly line: string
  readonly ground: string
  readonly drawing: ReactNode
}

/** Each vision with its shape of the day, drawn in its own colours. */
const VISIONS: ReadonlyArray<Entry> = [
  {
    name: "Grid",
    line: "Three open columns: inbox, hours and focus",
    ground: "#ffffff",
    drawing: (
      <g fill="none" stroke="#c3c9d2" transform="translate(-8 0)">
        <path d="M34 8v48M78 8v48M34 20h44M34 32h44M34 44h44" />
        <path d="M40 20h32v12H40z" fill="#0b0c0e" stroke="none" />
        <path d="M34 37h44" stroke="#0a3dff" strokeWidth="2" />
      </g>
    ),
  },
  {
    name: "Tide coming in",
    line: "The day as a river that fills from left to right",
    ground: "#e8f5f0",
    drawing: (
      <>
        <path d="M0 24q8-6 16 0t16 0 16 0 16 0v24q-8 6-16 0t-16 0-16 0-16 0z" fill="#6cc3aa" />
        <path d="M64 24q8-6 16 0t16 0v24q-8 6-16 0t-16 0z" fill="#b4e4d4" />
        <rect x="40" y="29" width="32" height="14" rx="4" fill="#0f625b" />
      </>
    ),
  },
  {
    name: "Nocturne",
    line: "A clock face, with every task an arc",
    ground: "#0b0e2c",
    drawing: (
      <g fill="none" strokeWidth="6">
        <circle cx="48" cy="32" r="20" stroke="#20265c" />
        <path d="M48 12a20 20 0 0 1 17.3 10" stroke="#93efca" />
        <path d="M67.3 37.2A20 20 0 0 1 53.2 51.3" stroke="#ffc79f" />
        <path d="M30.7 42A20 20 0 0 1 28 32" stroke="#9bd2ff" />
        <path d="M34 18l-6-6" stroke="#ffffff" strokeWidth="2" />
      </g>
    ),
  },
  {
    name: "Punch",
    line: "A punch card, run from a command line",
    ground: "#ffffff",
    drawing: (
      <>
        <path d="M22 8h46l8 8v40H22z" fill="#ffffff" stroke="#000000" strokeWidth="3" />
        <path d="M30 22h8v6h-8zM42 22h8v6h-8zM54 22h8v6h-8z" fill="#ffe100" stroke="#000000" />
        <path d="M30 34h8v6h-8zM42 34h8v6h-8z" fill="#000000" />
        <path d="M54 34h8v6h-8zM30 46h8v4h-8zM42 46h8v4h-8zM54 46h8v4h-8z" fill="#d0d0d0" />
      </>
    ),
  },
  {
    name: "Pebbles and jar",
    line: "Tasks as pebbles in a stream, focus as rising water",
    ground: "#dfcdf6",
    drawing: (
      <>
        <path d="M58 18h22v32a6 6 0 0 1-6 6H64a6 6 0 0 1-6-6z" fill="#fffbff" />
        <path d="M58 36q5.5-4 11 0t11 0v14a6 6 0 0 1-6 6H64a6 6 0 0 1-6-6z" fill="#7cc7f2" />
        <path d="M56 14h26v5H56z" fill="#3b0f50" />
        <ellipse cx="22" cy="22" rx="11" ry="8" fill="#ff8fb0" />
        <ellipse cx="38" cy="38" rx="9" ry="7" fill="#ffc95c" />
        <ellipse cx="20" cy="48" rx="13" ry="8" fill="#8fdcb4" />
      </>
    ),
  },
]

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles.home}>
      <h1>Tide</h1>
      <p>One day planner, designed five ways.</p>
      <ol>
        {VISIONS.map(({ name, line, ground, drawing }, index) => (
          <li key={name}>
            <Link href={`/vision/${index + 1}/`} prefetch={false}>
              <svg viewBox="0 0 96 64" aria-hidden="true" style={{ background: ground }}>
                {drawing}
              </svg>
              <span className={styles.text}>
                <strong>
                  {index + 1}. {name}
                </strong>
                <span>{line}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
