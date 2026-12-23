import { IconArrowRight } from "@tabler/icons-react"
import type { Metadata } from "next"
import Link from "next/link"

import styles from "./page.module.css"

export const metadata: Metadata = { title: "Tide, five visions of a day planner" }

const VISIONS = [
  {
    name: "Grid",
    about: "The day set on a Swiss grid: three open columns, hairlines and one signal blue.",
  },
  {
    name: "Tide coming in",
    about: "The day as a river. Tasks float along the hours and focus fills them with water.",
  },
  {
    name: "Nocturne",
    about: "The waking hours as a ring at night, with the focus timer as its sweeping hand.",
  },
  {
    name: "Punch",
    about: "The day as a punch card, driven by a command line, in black, white and hot yellow.",
  },
  {
    name: "Pebbles and jar",
    about: "Tasks as pebbles that rest in a stream and drop into a jar while you focus.",
  },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles.home}>
      <header>
        <h1>Tide</h1>
        <p>
          A personal day planner, seen five ways. Each vision opens on the same Tuesday, with the
          same tasks, and plans it in its own manner.
        </p>
      </header>
      <ol className={styles.visions}>
        {VISIONS.map(({ name, about }, index) => (
          <li key={name}>
            <Link href={`/vision/${index + 1}/`}>
              <span className={styles.number}>{index + 1}</span>
              <span className={styles.name}>{name}</span>
              <span className={styles.about}>{about}</span>
              <IconArrowRight aria-hidden="true" size={24} />
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
