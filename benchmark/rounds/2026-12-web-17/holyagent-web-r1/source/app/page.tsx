import Link from "next/link"

import css from "./home.module.css"

const VISIONS = [
  {
    name: "Grid",
    about: "Three open columns on hairlines, one signal blue",
    sign: (
      <>
        <path d="M0 24H120M0 60H120M0 96H120M30 0V120" className={css.thin} />
        <path d="M34 28H116V72H34Z" className={css.fill} />
        <path d="M34 100H116V116H34Z" className={css.pale} />
      </>
    ),
  },
  {
    name: "Tide coming in",
    about: "A band of water that fills as the day goes by",
    sign: (
      <>
        <path d="M0 58C15 50 25 50 40 58S65 66 80 58S105 50 120 58V120H0Z" className={css.pale} />
        <path d="M0 82C15 74 25 74 40 82S65 90 80 82S105 74 120 82V120H0Z" className={css.fill} />
        <rect x="42" y="34" width="46" height="24" rx="8" className={css.line} />
      </>
    ),
  },
  {
    name: "Nocturne",
    about: "The waking hours as a ring, with one sweeping hand",
    sign: (
      <>
        <circle cx="60" cy="60" r="46" className={css.ring} />
        <path d="M60 14A46 46 0 0 1 106 60" className={css.arc} />
        <path d="M60 60L92 27" className={css.hand} />
      </>
    ),
  },
  {
    name: "Punch",
    about: "A card of quarter hours, run from a command line",
    sign: (
      <>
        <path d="M24 4H116V116H4V24Z" className={css.line} />
        <path
          d="M18 38H38V48H18ZM44 38H64V48H44ZM70 38H90V48H70ZM18 60H38V70H18ZM44 60H64V70H44ZM44 82H64V92H44ZM70 82H90V92H70Z"
          className={css.fill}
        />
      </>
    ),
  },
  {
    name: "Pebbles and jar",
    about: "Candy pebbles, a stream and a jar that fills",
    sign: (
      <>
        <ellipse cx="36" cy="92" rx="30" ry="24" className={css.one} />
        <ellipse cx="88" cy="96" rx="25" ry="20" className={css.two} />
        <ellipse cx="66" cy="52" rx="24" ry="20" className={css.three} />
        <ellipse cx="60" cy="18" rx="15" ry="12" className={css.four} />
      </>
    ),
  },
] as const

/** The home page: a link to each of the five visions, in its own colors. */
export default function Home() {
  return (
    <main className={css.page}>
      <h1>Tide</h1>
      <ol>
        {VISIONS.map(({ name, about, sign }, index) => (
          <li key={name}>
            <Link href={`/vision/${index + 1}/`}>
              <svg aria-hidden viewBox="0 0 120 120">
                {sign}
              </svg>
              <strong>{name}</strong>
              <span>{about}</span>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  )
}
