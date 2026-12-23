import type { CSSProperties, RefObject } from "react"

import { categoryName, DAY_END, DAY_START, HOURS, type Task } from "../../tide/data"
import { type EditorState, LandingControls, LandingHandle, TaskMenu } from "../../tide/parts"
import type { Placement } from "../../tide/placement"
import type { Tide } from "../../tide/store"
import { clock, spokenSpan, span } from "../../tide/time"
import { c, HEIGHT_RATIO, Pebble, widthOf } from "./look"

/** Pixels to a minute along the stream. */
export const SCALE = 1.6
const TOP = 34
const LENGTH = (DAY_END - DAY_START) * SCALE
const SWAY = 40
const DRAWING = 400
const MIDDLE = DRAWING / 2

export const yOf = (minute: number) => TOP + (minute - DAY_START) * SCALE
export const minuteOf = (y: number) => (y - TOP) / SCALE + DAY_START

/** How far the middle of the stream has swung to the right at a minute of the day. */
const swayOf = (minute: number) =>
  Math.round(Math.sin(((minute - DAY_START) / 330) * Math.PI * 2 + 0.6) * SWAY * 10) / 10

const COURSE = Array.from({ length: (DAY_END - DAY_START) / 15 + 1 }, (_, index) => {
  const minute = DAY_START + index * 15
  return `${index === 0 ? "M" : "L"}${MIDDLE + swayOf(minute)},${yOf(minute)}`
}).join(" ")

type Side = "left" | "right"
const other = (side: Side): Side => (side === "left" ? "right" : "left")
/** The bank with more room beside the stream. */
const roomy = (minute: number): Side => (swayOf(minute) > 0 ? "left" : "right")

/** Sets each pebble in the water and its card on a bank, clear of the one before it. */
const settlePebbles = (tasks: ReadonlyArray<Task & { start: number }>) => {
  let before = { y: Number.NEGATIVE_INFINITY, height: 0, nudge: 0 }
  const cards: Record<Side, number> = {
    left: Number.NEGATIVE_INFINITY,
    right: Number.NEGATIVE_INFINITY,
  }
  return tasks.map((task) => {
    const middle = task.start + task.minutes / 2
    const y = yOf(middle)
    const height = widthOf(task.minutes) * HEIGHT_RATIO
    const crowded = y - before.y < (height + before.height) / 2
    const nudge = crowded ? (before.nudge > 0 ? -24 : 24) : 0
    before = { y, height, nudge }
    const wanted = roomy(middle)
    const side = y - cards[wanted] < 46 ? other(wanted) : wanted
    cards[side] = y
    return { task, y, x: swayOf(middle) + nudge, side }
  })
}

/** The day as a stream that winds down the page, with each pebble resting at its hour. */
export function Stream({
  tide,
  placement,
  editor,
  scrollRef,
  dayRef,
  shelf,
  onStart,
}: {
  readonly tide: Tide
  readonly placement: Placement
  readonly editor: EditorState
  readonly scrollRef: RefObject<HTMLDivElement | null>
  readonly dayRef: RefObject<HTMLDivElement | null>
  readonly shelf: string
  readonly onStart: (id: string) => void
}) {
  const { placing, task: held } = placement
  const resting = settlePebbles(tide.scheduled)
  const nowY = yOf(tide.minute)
  const chosen = tide.selected ?? tide.focus

  const preview = () => {
    if (held === undefined || placing === null || placing.start === null) return null
    const middle = placing.start + held.minutes / 2
    const width = widthOf(held.minutes)
    const style: CSSProperties = {
      top: yOf(middle),
      left: `calc(50% + ${swayOf(middle)}px)`,
      width,
      height: width * HEIGHT_RATIO,
    }
    const label = <span>{placement.label}</span>
    return placing.via === "keys" ? (
      <LandingHandle placement={placement} className={c["preview"]} style={style}>
        {label}
      </LandingHandle>
    ) : (
      <div className={c["preview"]} style={style}>
        {label}
      </div>
    )
  }

  return (
    <>
      <div className={c["streamScroll"]} ref={scrollRef} data-timeline="">
        <div className={c["stream"]} ref={dayRef} style={{ height: LENGTH + TOP * 2 }}>
          <span className={c["anchor"]} style={{ top: Math.max(0, nowY - 200) }} />
          <svg
            className={c["water"]}
            viewBox={`0 0 ${DRAWING} ${LENGTH + TOP * 2}`}
            width={DRAWING}
            height={LENGTH + TOP * 2}
            aria-hidden="true"
          >
            <defs>
              <clipPath id="past">
                <rect x="0" y="0" width={DRAWING} height={nowY} />
              </clipPath>
            </defs>
            <path className={c["bank"]} d={COURSE} />
            <path className={c["flow"]} d={COURSE} />
            <g clipPath="url(#past)">
              <path className={c["gone"]} d={COURSE} />
            </g>
            <path
              className={c["ripples"]}
              d={COURSE}
              data-running={tide.running ? "" : undefined}
            />
          </svg>
          <div aria-hidden="true">
            {HOURS.map((hour) => {
              const minute = hour * 60
              const tight = other(roomy(minute))
              const taken = resting.some(
                (pebble) => pebble.side === tight && Math.abs(pebble.y - yOf(minute)) < 38,
              )
              return (
                <span
                  key={hour}
                  className={c["hour"]}
                  data-side={taken ? other(tight) : tight}
                  data-hidden={Math.abs(yOf(minute) - nowY) < 27 ? "" : undefined}
                  style={{ top: yOf(minute), "--sway": `${swayOf(minute)}px` } as CSSProperties}
                >
                  {hour}
                </span>
              )
            })}
            <span
              className={c["now"]}
              data-side={other(roomy(tide.minute))}
              style={{ top: nowY, "--sway": `${swayOf(tide.minute)}px` } as CSSProperties}
            >
              <b>{clock(tide.minute)}</b>
            </span>
          </div>
          <ol>
            {resting.map(({ task, x, y, side }) => {
              const live = tide.running && tide.timed?.id === task.id
              return (
                <li
                  key={task.id}
                  className={c["resting"]}
                  data-side={side}
                  data-selected={chosen?.id === task.id ? "" : undefined}
                  data-held={placing?.id === task.id ? "" : undefined}
                  data-done={task.done ? "" : undefined}
                  style={
                    {
                      top: y,
                      left: `calc(50% + ${x}px)`,
                      "--x": `${x}px`,
                      "--half": `${widthOf(task.minutes) / 2}px`,
                    } as CSSProperties
                  }
                  onPointerDown={placement.lift(task.id)}
                >
                  <span
                    className={c["stone"]}
                    data-drag=""
                    data-block={task.id}
                    data-live={live ? "" : undefined}
                    role="presentation"
                    onClick={() => tide.select(task.id)}
                  >
                    <Pebble
                      category={task.category}
                      minutes={task.minutes}
                      seed={task.id}
                      done={task.done}
                    />
                  </span>
                  <span className={c["tag"]}>
                    <button
                      type="button"
                      data-focus={task.id}
                      aria-pressed={chosen?.id === task.id}
                      onClick={() => tide.select(task.id)}
                    >
                      <span className={c["tagName"]}>{task.title}</span>
                      <span className={c["hidden"]}>
                        , {categoryName(task.category)}, {spokenSpan(task.start, task.minutes)}
                        {task.done ? ", done" : ""}
                      </span>
                      <span className={c["tagTime"]} aria-hidden="true">
                        {span(task.start, task.minutes)}
                      </span>
                    </button>
                    <TaskMenu
                      tide={tide}
                      task={task}
                      placement={placement}
                      editor={editor}
                      c={c}
                      shelf={shelf}
                      onStart={onStart}
                    />
                  </span>
                </li>
              )
            })}
          </ol>
          {preview()}
        </div>
      </div>
      <LandingControls placement={placement} c={c} />
    </>
  )
}
