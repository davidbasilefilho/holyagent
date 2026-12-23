"use client"

import {
  IconBowl,
  IconCheck,
  IconFlask2,
  IconPlus,
  IconRipple,
  IconStack2,
  IconX,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import {
  type CategoryId,
  categoryName,
  DAY_END,
  DAY_START,
  type Opening,
  type Task,
} from "../../tide/data"
import { type Point, type Spot, useDrag, useSettle } from "../../tide/drag"
import {
  CategoryIcon,
  IconButton,
  Messages,
  NudgeHint,
  nudgeKeys,
  PlacingBar,
  smooth,
  TaskDialog,
} from "../../tide/parts"
import { focusSoon, type Planner, taskSelector, useOpening, usePlanner } from "../../tide/planner"
import { dayTotals, nearestFree, snap } from "../../tide/store"
import { clock, countdown, dateParts, lastWeek, length, span } from "../../tide/time"
import { Jar } from "./jar"
import {
  bendOf,
  course,
  HOUR_PX,
  pileSizeOf,
  shapeOf,
  sizeOf,
  STREAM_BOX,
  STREAM_HEIGHT,
  yOf,
} from "./stream"
import { Week } from "./week"

import css from "./pebbles.module.css"

const HOURS = Array.from(
  { length: (DAY_END - DAY_START) / 60 + 1 },
  (_, index) => DAY_START + index * 60,
)

/** A pebble drops, goes a little too far and settles. */
const SPRING =
  "linear(0, 0.035 2.5%, 0.281 7.5%, 0.723 14%, 0.938 18%, 1.077 22%, 1.12 27%, 1.09 33%, 1.02 42%, 0.982 50%, 0.985 60%, 1.004 75%, 1)"
const SETTLE: KeyframeAnimationOptions = { duration: 760, easing: SPRING }

type View = "pile" | "stream" | "jar" | "week"

const VIEWS = [
  { id: "pile", name: "Pile", Glyph: IconBowl },
  { id: "stream", name: "Stream", Glyph: IconRipple },
  { id: "jar", name: "Jar", Glyph: IconFlask2 },
  { id: "week", name: "Week", Glyph: IconStack2 },
] as const

const mark = (category: CategoryId) => (
  <span className={css["bead"]} data-category={category}>
    <CategoryIcon category={category} size={16} stroke={2} />
  </span>
)

function Pebble({
  task,
  size,
}: {
  readonly task: Task
  readonly size: { readonly width: number; readonly height: number }
}) {
  return (
    <span
      className={css["pebble"]}
      data-category={task.category}
      data-done={task.done || undefined}
      style={{ ...size, borderRadius: shapeOf(task.id) }}
      aria-hidden="true"
    >
      {task.done ? (
        <IconCheck size={20} stroke={2.75} />
      ) : (
        <CategoryIcon category={task.category} size={20} stroke={2} />
      )}
    </span>
  )
}

/** What can be done with the selected pebble. */
function Care({
  planner,
  task,
  onPlace,
  onUnplace,
  onStart,
}: {
  readonly planner: Planner
  readonly task: Task
  readonly onPlace: () => void
  readonly onUnplace: () => void
  readonly onStart: () => void
}) {
  const onTimer = planner.focusTask?.id === task.id
  return (
    <section className={css["care"]} aria-labelledby="peb-care">
      <div className={css["careHead"]}>
        <h2 id="peb-care">{task.title}</h2>
        <IconButton
          label="Let go of this pebble"
          theme={css["theme"] ?? ""}
          onClick={() => {
            planner.select(null)
            focusSoon(taskSelector(task.id))
          }}
        >
          <IconX size={18} aria-hidden="true" />
        </IconButton>
      </div>
      <p className={css["quiet"]}>
        {categoryName(task.category)},{" "}
        {task.start === null
          ? `${length(task.minutes)}, in the pile`
          : span(task.start, task.minutes)}
      </p>
      <div className={css["careButtons"]}>
        <button type="button" data-wide-hidden={onTimer || undefined} onClick={onStart}>
          Focus
        </button>
        <button type="button" onClick={() => planner.toggle(task.id)}>
          {task.done ? "Not done" : "Done"}
        </button>
        <button type="button" onClick={onPlace}>
          {task.start === null ? "Set in stream" : "Move"}
        </button>
        {task.start === null ? null : (
          <button type="button" onClick={onUnplace}>
            To the pile
          </button>
        )}
        <button type="button" onClick={() => planner.openEdit(task)}>
          Edit
        </button>
        <button type="button" onClick={() => planner.remove(task.id)}>
          Remove
        </button>
      </div>
    </section>
  )
}

function App({
  opening,
  live,
  fonts,
}: {
  readonly opening: Opening
  readonly live: boolean
  readonly fonts: string
}) {
  const planner = usePlanner(opening)
  const [view, setView] = useState<View>("stream")
  const root = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const stream = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLElement>(null)
  const theme = `${css["theme"]} ${fonts}`

  const date = dateParts(opening.date)
  const totals = dayTotals(planner.tasks)
  const now = planner.now / 60
  const current = VIEWS.findIndex((item) => item.id === view)

  const locate = (point: Point, task: Task, grab: Point): Spot | null => {
    const pile = tray.current
    const bowl = pile?.getBoundingClientRect()
    if (
      pile &&
      bowl &&
      getComputedStyle(pile).visibility === "visible" &&
      point.x > bowl.left &&
      point.x < bowl.right &&
      point.y > bowl.top
    )
      return task.start === null ? null : { kind: "tray" }
    const box = scroller.current?.getBoundingClientRect()
    if (
      !box ||
      point.x < box.left ||
      point.x > box.right ||
      point.y < box.top ||
      point.y > box.bottom
    )
      return null
    const water = stream.current?.getBoundingClientRect()
    if (water === undefined) return null
    const time = DAY_START + ((point.y - water.top) / HOUR_PX) * 60
    const held = task.start === null ? 0.5 : Math.min(1, Math.max(0, grab.y))
    const free = nearestFree(planner.tasks, task.id, snap(time - held * task.minutes), task.minutes)
    return free === null ? null : { kind: "slot", start: free }
  }
  const drag = useDrag({
    locate,
    scroller,
    onPick: () => setView("stream"),
    onDrop: (task, spot) =>
      spot.kind === "tray" ? planner.unplace(task.id) : planner.place(task.id, spot.start),
  })
  useSettle(
    root,
    planner.tasks.map((task) => `${task.id}:${task.start}:${task.minutes}`).join(),
    SETTLE,
    drag.origin,
  )

  const openedAt = opening.now / 60
  useEffect(() => {
    const box = scroller.current
    if (box) box.scrollTop = yOf(openedAt) - box.clientHeight * 0.36
  }, [openedAt])

  const placingStart = planner.placing?.start
  useEffect(() => {
    const box = scroller.current
    if (box && placingStart !== undefined)
      box.scrollTo({ top: yOf(placingStart) - box.clientHeight * 0.36, behavior: smooth() })
  }, [placingStart])

  const place = (task: Task) => {
    setView("stream")
    planner.beginPlacing(task)
  }

  const spot = drag.dragging?.spot
  const preview =
    drag.dragging !== null && spot?.kind === "slot"
      ? { start: spot.start, task: drag.dragging.task }
      : planner.placing !== null && planner.placingTask !== undefined
        ? { start: planner.placing.start, task: planner.placingTask }
        : null
  /** Where the stream is narrow, a time is written on the bank that has no card beside it. */
  const bankOf = (minute: number) => {
    const near = planner.scheduled
      .map((task, index) => ({ away: Math.abs(task.start + task.minutes / 2 - minute), index }))
      .toSorted((a, b) => a.away - b.away)[0]
    return near !== undefined && near.away < 45 && near.index % 2 === 1 ? "left" : "right"
  }
  const lifted = drag.dragging?.task.id ?? planner.placing?.id
  const panel = (id: View) => ({
    "data-current": view === id || undefined,
    style: { "--away": VIEWS.findIndex((item) => item.id === id) - current } as CSSProperties,
  })

  return (
    <div
      ref={root}
      className={`${theme} ${css["root"]}`}
      data-live={live || undefined}
      data-view={view}
    >
      <header className={css["head"]}>
        <h1 tabIndex={-1} data-focus-home="">
          {date.weekday} {date.day} {date.month}
        </h1>
        <p>
          {totals.done} of {totals.count} pebbles done, {length(Math.floor(totals.focused))} focused
          of {length(totals.planned)}
        </p>
        <button type="button" className={css["primary"]} onClick={() => planner.openNew()}>
          <IconPlus size={20} stroke={2.75} aria-hidden="true" />
          <span>
            New<span className={css["spare"]}> pebble</span>
          </span>
        </button>
      </header>

      <main className={css["main"]}>
        <section
          className={css["panel"]}
          ref={tray}
          data-area="pile"
          data-target={spot?.kind === "tray" || undefined}
          aria-labelledby="peb-pile"
          {...panel("pile")}
        >
          <h2 id="peb-pile">The pile</h2>
          {planner.waiting.length === 0 ? (
            <p className={css["empty"]}>
              Every pebble is in the stream. Make a new one, or drag one back.
            </p>
          ) : (
            <ul className={css["pile"]}>
              {planner.waiting.map((task) => (
                <li key={task.id} data-flip={task.id}>
                  <button
                    type="button"
                    data-task={task.id}
                    data-selected={planner.selectedId === task.id || undefined}
                    data-lifted={lifted === task.id || undefined}
                    aria-pressed={planner.selectedId === task.id}
                    onClick={() => planner.select(task.id)}
                    {...drag.grip(task)}
                  >
                    <span className={css["seat"]}>
                      <Pebble task={task} size={pileSizeOf(task.minutes)} />
                    </span>
                    <span className={css["card"]}>
                      <strong>{task.title}</strong>
                      <small>
                        {length(task.minutes)}
                        <span className="sr-only">
                          , {categoryName(task.category)}
                          {task.done ? ", done" : ""}
                        </span>
                      </small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          className={css["panel"]}
          data-area="stream"
          aria-labelledby="peb-stream"
          {...panel("stream")}
        >
          <div className={css["streamHead"]}>
            <h2 id="peb-stream">The stream</h2>
            <button
              type="button"
              className={css["plain"]}
              onClick={() =>
                scroller.current?.scrollTo({
                  top: yOf(now) - scroller.current.clientHeight * 0.36,
                  behavior: smooth(),
                })
              }
            >
              Now
            </button>
          </div>
          <div className={css["scroller"]} ref={scroller}>
            <div className={css["stream"]} ref={stream} style={{ height: STREAM_HEIGHT }}>
              {HOURS.map((hour) => (
                <span
                  key={hour}
                  className={css["hour"]}
                  data-bank={bankOf(hour)}
                  data-covered={Math.abs(hour - now) < 20 || undefined}
                  style={{ top: yOf(hour) }}
                  aria-hidden="true"
                >
                  <span>{hour / 60}</span>
                </span>
              ))}
              <svg
                className={css["bed"]}
                width={STREAM_BOX}
                height={STREAM_HEIGHT}
                viewBox={`0 0 ${STREAM_BOX} ${STREAM_HEIGHT}`}
                aria-hidden="true"
              >
                <path className={css["bank"]} d={course(DAY_START, DAY_END)} />
                <path className={css["flow"]} d={course(DAY_START, DAY_END)} />
                {planner.sessions.map((session) => (
                  <path
                    key={`${session.taskId}-${session.from}`}
                    className={css["focused"]}
                    d={course(session.from / 60, session.to / 60)}
                  />
                ))}
                {[-38, 0, 38].map((x) => (
                  <path
                    key={x}
                    className={css["current"]}
                    d={course(DAY_START, DAY_END)}
                    transform={`translate(${x} ${x})`}
                  />
                ))}
              </svg>
              <div
                className={css["now"]}
                data-bank={bankOf(now)}
                style={{ top: yOf(now) }}
                aria-hidden="true"
              >
                <span>{clock(now)}</span>
              </div>
              <ol aria-label="Pebbles in the stream">
                {planner.scheduled.map((task, index) => {
                  const size = sizeOf(task.minutes)
                  const middle = task.start + task.minutes / 2
                  const side = index % 2 === 0 ? -1 : 1
                  const lean = side * (task.minutes < 45 ? 20 : 6)
                  return (
                    <li
                      key={task.id}
                      className={css["set"]}
                      data-flip={task.id}
                      data-side={side < 0 ? "left" : "right"}
                      style={{
                        top: yOf(middle) - size.height / 2,
                        left: `calc(50% + ${Math.round(bendOf(middle) + lean)}px * var(--bend) - ${size.width / 2}px)`,
                      }}
                    >
                      <button
                        type="button"
                        data-task={task.id}
                        data-selected={planner.selectedId === task.id || undefined}
                        data-timer={planner.timerId === task.id || undefined}
                        data-lifted={lifted === task.id || undefined}
                        aria-pressed={planner.selectedId === task.id}
                        aria-describedby="nudge-hint"
                        onClick={() => planner.select(task.id)}
                        onKeyDown={nudgeKeys(planner, task)}
                        {...drag.grip(task)}
                      >
                        <Pebble task={task} size={size} />
                        <span className={css["card"]}>
                          <strong>{task.title}</strong>
                          <small>
                            {span(task.start, task.minutes)}
                            <span className="sr-only">
                              , {categoryName(task.category)}
                              {task.done ? ", done" : ""}
                            </span>
                          </small>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ol>
              {preview === null ? null : (
                <span
                  className={css["outline"]}
                  aria-hidden="true"
                  style={{
                    ...sizeOf(preview.task.minutes),
                    borderRadius: shapeOf(preview.task.id),
                    top:
                      yOf(preview.start + preview.task.minutes / 2) -
                      sizeOf(preview.task.minutes).height / 2,
                    left: `calc(50% + ${Math.round(bendOf(preview.start + preview.task.minutes / 2))}px * var(--bend) - ${sizeOf(preview.task.minutes).width / 2}px)`,
                  }}
                >
                  <span>{clock(preview.start)}</span>
                </span>
              )}
            </div>
          </div>
          <PlacingBar planner={planner} />
        </section>

        <section
          className={css["panel"]}
          data-area="jar"
          aria-labelledby="peb-jar"
          {...panel("jar")}
        >
          <h2 id="peb-jar">The jar</h2>
          <Jar planner={planner} />
        </section>

        {planner.selected === undefined || planner.placing !== null ? null : (
          <Care
            planner={planner}
            task={planner.selected}
            onPlace={() => {
              if (planner.selected !== undefined) place(planner.selected)
            }}
            onUnplace={() => {
              if (planner.selected === undefined) return
              setView("pile")
              planner.unplace(planner.selected.id)
            }}
            onStart={() => {
              if (planner.selected === undefined) return
              planner.start(planner.selected.id)
              setView("jar")
              focusSoon("[data-focus-start]")
            }}
          />
        )}

        <section
          className={css["panel"]}
          data-area="week"
          aria-labelledby="peb-week"
          {...panel("week")}
        >
          <h2 id="peb-week">Last week</h2>
          <Week days={lastWeek(opening.date)} />
        </section>
      </main>

      <nav className={css["bar"]} aria-label="Views">
        {VIEWS.map(({ id, name, Glyph }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "true" : undefined}
            onClick={() => setView(id)}
          >
            <Glyph size={22} aria-hidden="true" />
            {id === "jar" && planner.timerTask !== undefined ? (
              <>
                <span className="sr-only">Jar, </span>
                {countdown(planner.timerTask.minutes * 60 - planner.timerTask.focused)}
              </>
            ) : (
              name
            )}
          </button>
        ))}
      </nav>

      {drag.dragging === null ? null : (
        <div className={css["ghost"]} ref={drag.ghostRef} aria-hidden="true">
          <Pebble
            task={drag.dragging.task}
            size={
              drag.dragging.task.start === null
                ? pileSizeOf(drag.dragging.task.minutes)
                : sizeOf(Math.min(60, drag.dragging.task.minutes))
            }
          />
        </div>
      )}
      <NudgeHint />
      <Messages planner={planner} />
      <TaskDialog planner={planner} theme={theme} mark={mark} />
    </div>
  )
}

export function Pebbles({ fonts }: { readonly fonts: string }) {
  const { opening, live } = useOpening()
  return <App key={String(live)} opening={opening} live={live} fonts={fonts} />
}
