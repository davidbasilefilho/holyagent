import { IconCheck, IconPlayerPause, IconPlayerPlay, IconPlayerStop } from "@tabler/icons-react"

import type { Task } from "../../tide/content"
import { focusLabel, useReading } from "../../tide/focus"
import { countdown, duration, span } from "../../tide/time"
import type { Tide } from "../../tide/use-tide"
import { CategoryIcon } from "./stone"

import styles from "./pebbles.module.css"

/** The inside of the glass, in the units of its drawing, and how high a pile of pebbles may get. */
const GLASS = { left: 30, right: 170, floor: 226, most: 168 }
const BODY =
  "M54 28 C54 44 26 46 26 76 V194 Q26 230 62 230 H138 Q174 230 174 194 V76 C174 46 146 44 146 28 Z"

/** Stacks a task's small pebbles, one for every five minutes, in rows that nest in each other. */
const pileOf = (minutes: number) => {
  const count = Math.max(1, Math.round(minutes / (minutes > 120 ? 10 : 5)))
  const inside = GLASS.right - GLASS.left
  for (let across = 3; ; across += 1) {
    const radius = inside / 2 / across
    const pebbles: Array<{ x: number; y: number; turn: number }> = []
    for (let row = 0; pebbles.length < count; row += 1) {
      const wide = row % 2 === 0
      for (let place = 0; place < (wide ? across : across - 1); place += 1)
        if (pebbles.length < count)
          pebbles.push({
            x: GLASS.left + radius * (wide ? 1 : 2) + place * radius * 2,
            y: GLASS.floor - radius * 0.9 - row * radius * 1.62,
            turn: ((pebbles.length * 47) % 40) - 20,
          })
    }
    const top = GLASS.floor - ((pebbles.at(-1)?.y ?? 0) - radius)
    if (top <= GLASS.most || across === 9) return { pebbles, radius, full: top + 8 }
  }
}

/** The glass jar: a pebble falls in for every five minutes, and the water rises around them. */
function Glass({ task, tide }: { readonly task: Task; readonly tide: Tide }) {
  const { share, elapsed } = useReading(task, tide.focus)
  const { pebbles, radius, full } = pileOf(task.minutes)
  const settled = elapsed === 0 ? 0 : Math.max(1, Math.ceil(share * pebbles.length))
  return (
    <svg
      viewBox="18 4 164 230"
      aria-hidden="true"
      className={styles.glass}
      data-category={task.category}
      data-running={tide.running || undefined}
    >
      <clipPath id="inside">
        <path d={BODY} />
      </clipPath>
      <path d={BODY} className={styles.air} />
      <g clipPath="url(#inside)">
        {pebbles.map(({ x, y, turn }, index) => {
          const down = index < settled
          return (
            <g key={`${task.id}-${index}-${down}`} className={down ? styles.settled : undefined}>
              <ellipse
                cx={x}
                cy={y}
                rx={radius * 0.95}
                ry={radius * 0.84}
                transform={`rotate(${turn} ${x} ${y})`}
                className={down ? styles.grain : styles.missing}
              />
            </g>
          )
        })}
        <g
          className={styles.rising}
          style={{ transform: `translateY(${(1 - share) * full}px)` }}
          data-empty={share === 0 || undefined}
        >
          <g className={styles.slosh}>
            <path
              className={styles.surface}
              d={`M-100 ${GLASS.floor - full} q25 -9 50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 V420 H-100 Z`}
            />
          </g>
        </g>
      </g>
      <path d={BODY} className={styles.wall} />
      <path d="M42 84 V150" className={styles.shine} />
      <rect x="44" y="8" width="112" height="22" rx="11" className={styles.rim} />
    </svg>
  )
}

function Clock({ task, tide }: { readonly task: Task; readonly tide: Tide }) {
  const { remaining, elapsed } = useReading(task, tide.focus)
  return (
    <>
      <p className={styles.numerals} role="timer" aria-label="Time left">
        {countdown(remaining)}
      </p>
      <p className={styles.measure}>
        {duration(Math.floor(elapsed / 60_000))} of {duration(task.minutes)} done
      </p>
    </>
  )
}

export function Jar({ tide }: { readonly tide: Tide }) {
  const { current: task, focus, running } = tide
  if (task === null)
    return (
      <section className={styles.jar} data-part="jar" aria-labelledby="jar">
        <h2 id="jar">The jar rests</h2>
        <p className={styles.quiet}>Every task is done. Add one to fill the jar again.</p>
      </section>
    )
  return (
    <section className={styles.jar} data-part="jar" aria-labelledby="jar">
      <h2 id="jar">{task.title}</h2>
      <p className={styles.when}>
        <CategoryIcon category={task.category} />
        {task.start === null ? "Waiting in the pile" : span(task.start, task.minutes)}
      </p>
      <Glass task={task} tide={tide} />
      <Clock task={task} tide={tide} />
      <div className={styles.controls}>
        <button
          type="button"
          className={styles.primary}
          data-start=""
          onClick={() => tide.toggleFocus(task.id)}
        >
          {running ? (
            <IconPlayerPause aria-hidden="true" size={20} />
          ) : (
            <IconPlayerPlay aria-hidden="true" size={20} />
          )}
          {focusLabel(tide, task)}
        </button>
        {focus === null ? null : (
          <button type="button" className={styles.secondary} onClick={tide.stopFocus}>
            <IconPlayerStop aria-hidden="true" size={20} />
            Stop
          </button>
        )}
        <button
          type="button"
          className={styles.secondary}
          onClick={() => tide.setDone(task.id, true)}
        >
          <IconCheck aria-hidden="true" size={20} />
          Done
        </button>
      </div>
    </section>
  )
}
