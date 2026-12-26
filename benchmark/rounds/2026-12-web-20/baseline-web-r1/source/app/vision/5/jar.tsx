import { IconCheck, IconPlayerPause, IconPlayerPlay, IconPlayerStop } from "@tabler/icons-react"
import type { CSSProperties } from "react"

import type { Task } from "../../tide/data"
import { extend, type Tide } from "../../tide/store"
import { clock, countdown, length, share, span } from "../../tide/time"
import { c } from "./look"

/** The inside of the glass, in the units of the drawing. */
const GLASS = { left: 24, right: 196, floor: 252, brim: 72 } as const
/** Minutes of focus to one small pebble. */
const GRAIN = 5

interface Grain {
  readonly x: number
  readonly y: number
  readonly rx: number
  readonly ry: number
  readonly tilt: number
}

/** Where each of the task's small pebbles comes to rest, in rows from the bottom up. */
const pack = (total: number): ReadonlyArray<Grain> => {
  const across = total <= 6 ? 3 : total <= 12 ? 4 : 5
  const cell = Math.min(48, (GLASS.right - GLASS.left - 6) / across)
  const rise = cell * 0.74
  return Array.from({ length: total }, (_, index) => {
    const row = Math.floor(index / across)
    const inRow = Math.min(across, total - row * across)
    // A short last row gathers in the middle of the one below it.
    const lead = (GLASS.right - GLASS.left - inRow * cell) / 2
    const lean = row % 2 === 0 ? -0.06 : 0.06
    return {
      x: GLASS.left + lead + cell * ((index % across) + 0.5 + lean),
      y: GLASS.floor - 3 - rise * (row + 0.5) + ((index * 7) % 5) - 2,
      rx: cell * 0.47,
      ry: rise * 0.5,
      tilt: ((index * 37) % 25) - 12,
    }
  })
}

const round = (value: number) => Math.round(value * 100) / 100

function Glass({
  tide,
  task,
  running,
}: {
  readonly tide: Tide
  readonly task: Task
  readonly running: boolean
}) {
  const minutes = tide.focusedOf(task) / 60
  const full = share(minutes, task.minutes)
  const grains = pack(Math.ceil(task.minutes / GRAIN))
  const settled = Math.min(
    grains.length,
    running ? Math.floor(minutes / GRAIN) + 1 : Math.ceil(minutes / GRAIN),
  )
  const depth = GLASS.floor - GLASS.brim
  return (
    <svg className={c["glass"]} viewBox="0 0 220 272" aria-hidden="true">
      <defs>
        <clipPath id="inside">
          <path d="M26 60C26 74 20 78 20 96V232Q20 254 42 254H178Q200 254 200 232V96C200 78 194 74 194 60Z" />
        </clipPath>
      </defs>
      <path
        className={c["glassBody"]}
        d="M40 34H180V46C180 60 202 70 202 94V232Q202 257 178 257H42Q18 257 18 232V94C18 70 40 60 40 46Z"
      />
      <g clipPath="url(#inside)">
        <g
          className={c["level"]}
          data-running={running ? "" : undefined}
          style={{ transform: `translateY(${round(-full * depth)}px)` }}
        >
          <path
            className={c["waveBehind"]}
            d={`M-80 ${GLASS.floor}q20 -7 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0V520H-80Z`}
          />
          <path
            className={c["wave"]}
            d={`M-80 ${GLASS.floor}q20 6 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0V520H-80Z`}
          />
          <rect className={c["flat"]} x="0" y={GLASS.floor} width="220" height="270" />
        </g>
        <g data-category={task.category}>
          {grains.slice(0, settled).map((grain, index) => (
            <g key={index} className={c["grain"]} style={{ "--order": index } as CSSProperties}>
              <ellipse
                cx={round(grain.x)}
                cy={round(grain.y)}
                rx={round(grain.rx)}
                ry={round(grain.ry)}
                transform={`rotate(${grain.tilt} ${round(grain.x)} ${round(grain.y)})`}
              />
            </g>
          ))}
        </g>
      </g>
      {[0.25, 0.5, 0.75, 1].map((part) => (
        <line
          key={part}
          className={c["measure"]}
          x1={part % 0.5 === 0 ? 178 : 186}
          x2={196}
          y1={GLASS.floor - depth * part}
          y2={GLASS.floor - depth * part}
        />
      ))}
      <path
        className={c["glassRim"]}
        d="M40 46C40 60 18 70 18 94V232Q18 257 42 257H178Q202 257 202 232V94C202 70 180 60 180 46"
      />
      <path className={c["shine"]} d="M34 104V200" />
      <rect className={c["lid"]} x="32" y="16" width="156" height="30" rx="13" />
    </svg>
  )
}

/** The focus timer: a jar whose water rises around the pebbles of the running task. */
export function Jar({ tide }: { readonly tide: Tide }) {
  const task = tide.focus
  if (task === undefined)
    return <p className={c["empty"]}>Every pebble is done. Add a new one to fill the jar again.</p>
  const timed = tide.timed?.id === task.id
  const running = timed && tide.running
  const left = tide.remainingOf(task)
  const digits = countdown(left)
  return (
    <div className={c["jar"]}>
      <Glass key={task.id} tide={tide} task={task} running={running} />
      <div className={c["jarText"]}>
        <h3 tabIndex={-1} data-focus={task.id}>
          {task.title}
        </h3>
        <p>{task.start === null ? "Still in the pile" : span(task.start, task.minutes)}</p>
        <div
          className={c["digits"]}
          role="timer"
          aria-label="Time left"
          style={{ "--digits": digits.length } as CSSProperties}
        >
          {digits}
        </div>
        <p>
          {length(Math.floor(tide.focusedOf(task) / 60))} of {length(task.minutes)} in the jar
          {running ? `, full at ${clock((tide.now + left) / 60)}` : ""}
        </p>
        <div className={c["jarButtons"]}>
          {task.done ? (
            <button type="button" className={c["quiet"]} onClick={() => tide.toggle(task.id)}>
              Reopen
            </button>
          ) : left <= 0 ? (
            <>
              <button type="button" className={c["primary"]} onClick={() => tide.toggle(task.id)}>
                <IconCheck aria-hidden="true" size={20} stroke={3} />
                Mark done
              </button>
              <button type="button" className={c["quiet"]} onClick={() => extend(tide, task)}>
                Add 15 min
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className={c["primary"]}
                onClick={() => (running ? tide.pause() : tide.start(task.id))}
              >
                {running ? (
                  <IconPlayerPause aria-hidden="true" size={20} />
                ) : (
                  <IconPlayerPlay aria-hidden="true" size={20} />
                )}
                {running ? "Pause" : timed ? "Resume" : "Start focus"}
              </button>
              {timed ? (
                <button type="button" className={c["quiet"]} onClick={tide.stop}>
                  <IconPlayerStop aria-hidden="true" size={20} />
                  Stop
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
