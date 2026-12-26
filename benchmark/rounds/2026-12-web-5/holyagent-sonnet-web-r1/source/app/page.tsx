import Link from "next/link"
import type { ReactNode } from "react"

import styles from "./home.module.css"

interface Vision {
  readonly name: string
  readonly idea: string
  /** A small drawing of the idea, 200 by 72. */
  readonly drawing: ReactNode
}

const VISIONS: ReadonlyArray<Vision> = [
  {
    name: "Grid",
    idea: "The day on a strict Swiss grid, with one blue for what is running now.",
    drawing: (
      <>
        <path d="M0 8H200M0 36H200M0 64H200" stroke="#cfd5dc" strokeWidth="1.5" />
        <path d="M36 8H92V36H36Z" fill="#e3e7ec" />
        <path d="M92 36H164V64H92Z" fill="#0a3cff" />
      </>
    ),
  },
  {
    name: "Tide coming in",
    idea: "A calm stretch of sea where water fills each task as you work on it.",
    drawing: (
      <>
        <path
          d="M0 34C25 22 42 22 67 34S108 46 133 34 175 22 200 34V72H0Z"
          fill="#7fcab3"
          opacity="0.55"
        />
        <path d="M0 50C25 40 42 40 67 50S108 60 133 50 175 40 200 50V72H0Z" fill="#0c4a46" />
      </>
    ),
  },
  {
    name: "Nocturne",
    idea: "The day as a clock face at night, each task an arc around the hours.",
    drawing: (
      <g fill="none" strokeWidth="9" strokeLinecap="round">
        <circle cx="164" cy="36" r="29" stroke="#262964" />
        <path d="M164 7A29 29 0 0 1 191 25" stroke="#9fd4ff" />
        <path d="M192 44A29 29 0 0 1 164 65" stroke="#ffc59b" />
        <path d="M146 59A29 29 0 0 1 136 30" stroke="#8fe9c6" />
      </g>
    ),
  },
  {
    name: "Punch",
    idea: "A time card you stamp with typed commands, a hole for every quarter hour.",
    drawing: (
      <g stroke="#000" strokeWidth="3">
        <path d="M14 6H198V66H2V18Z" fill="#fff" />
        <path d="M18 28H42V44H18ZM52 28H76V44H52ZM86 28H110V44H86Z" fill="#000" />
        <path d="M120 28H144V44H120ZM154 28H178V44H154Z" fill="none" />
      </g>
    ),
  },
  {
    name: "Pebbles and jar",
    idea: "Tasks are pebbles in a stream, and a glass jar fills while you focus.",
    drawing: (
      <g strokeWidth="2.5">
        <ellipse cx="38" cy="46" rx="21" ry="19" fill="#ffc48a" stroke="#97500f" />
        <ellipse cx="92" cy="38" rx="29" ry="27" fill="#8fd2ff" stroke="#1c669f" />
        <ellipse cx="141" cy="49" rx="17" ry="16" fill="#ffa9c6" stroke="#a12b5d" />
        <ellipse cx="179" cy="45" rx="19" ry="20" fill="#a2ebc8" stroke="#1c7053" />
      </g>
    ),
  },
]

/** The home page: a band for each of the five visions, in its own colours, that opens it. */
export default function Home() {
  return (
    <main className={styles.home}>
      <header className={styles.intro}>
        <h1>Tide</h1>
        <p>One day planner, designed five ways.</p>
      </header>
      <ul className={styles.visions}>
        {VISIONS.map(({ name, idea, drawing }, index) => (
          <li key={name}>
            <Link
              href={`/vision/${index + 1}/`}
              prefetch={false}
              className={styles.vision}
              data-vision={index + 1}
            >
              <span className={styles.text}>
                <strong>{name}</strong>
                <span>{idea}</span>
              </span>
              <svg viewBox="0 0 200 72" className={styles.drawing} aria-hidden="true">
                {drawing}
              </svg>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
