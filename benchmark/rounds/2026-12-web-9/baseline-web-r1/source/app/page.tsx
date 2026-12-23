import Link from "next/link"

import styles from "./home.module.css"

const VISIONS = [
  {
    number: 1,
    name: "Grid",
    idea: "The day as a page set in the Swiss manner: three columns, hairlines and one blue.",
    emblem: (
      <>
        <path d="M6 12H40M52 12H100M112 12H154" />
        <path d="M6 28H40M6 42H40M6 56H40M52 34H100V52H52" />
        <path d="M112 28H154V46H112Z" data-fill="" />
      </>
    ),
  },
  {
    number: 2,
    name: "Tide coming in",
    idea: "The day as a river, with tasks afloat along its hours and a timer that fills with water.",
    emblem: (
      <>
        <path d="M0 34Q20 22 40 34T80 34T120 34T160 34V72H0Z" data-fill="" />
        <rect x="24" y="40" width="46" height="20" rx="10" />
        <rect x="84" y="40" width="28" height="20" rx="10" />
      </>
    ),
  },
  {
    number: 3,
    name: "Nocturne",
    idea: "The waking day as a clock face at night, with each task an arc set at its hour.",
    emblem: (
      <>
        <circle cx="80" cy="36" r="26" />
        <path d="M62 17A26 26 0 0 1 90 12" data-thick="" />
        <path d="M104 26A26 26 0 0 1 105 44" data-thick="" />
        <path d="M80 36V4" />
      </>
    ),
  },
  {
    number: 4,
    name: "Punch",
    idea: "The day as a punch card of quarter hours that can also be driven by typed commands.",
    emblem: (
      <>
        <path d="M14 8H146V64H14Z" />
        <path d="M22 16H52V28H22ZM58 16H88V28H58ZM94 34H124V46H94Z" data-fill="" />
        <path d="M22 34H52V46H22ZM22 52H52V58H22Z" />
      </>
    ),
  },
  {
    number: 5,
    name: "Pebbles and jar",
    idea: "Tasks as pebbles resting in a stream, and a jar whose water rises as you focus.",
    emblem: (
      <>
        <ellipse cx="34" cy="50" rx="17" ry="12" data-fill="" />
        <ellipse cx="62" cy="54" rx="11" ry="8" />
        <path d="M100 14H140M104 14C104 24 94 24 94 34V56Q94 66 104 66H136Q146 66 146 56V34C146 24 136 24 136 14" />
        <path d="M94 44Q107 40 120 44T146 44V56Q146 66 136 66H104Q94 66 94 56Z" data-fill="" />
      </>
    ),
  },
] as const

/** The home page: a link to each of the five visions. */
export default function Home() {
  return (
    <main className={styles["home"]}>
      <header>
        <h1>Tide</h1>
        <p>
          A day planner in five designs. They share one example day, Wednesday 23 December, which
          opens at 10:42 and runs on from there.
        </p>
      </header>
      <ul>
        {VISIONS.map(({ number, name, idea, emblem }) => (
          <li key={number} data-vision={number}>
            <Link href={`/vision/${number}/`} className={styles["open"]}>
              <svg viewBox="0 0 160 72" aria-hidden="true">
                {emblem}
              </svg>
              <strong>
                {number}. {name}
              </strong>
              <span>{idea}</span>
            </Link>
            <a href={`/vision/${number}/?speed=60`} className={styles["fast"]}>
              Open {name} with a fast clock
            </a>
          </li>
        ))}
      </ul>
      <p className={styles["note"]}>
        With a fast clock a minute of the day passes every second, so a whole focus session can be
        watched in a short while.
      </p>
    </main>
  )
}
