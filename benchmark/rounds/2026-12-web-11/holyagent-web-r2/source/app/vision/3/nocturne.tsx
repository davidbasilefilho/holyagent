"use client"

import { Tabs } from "@base-ui/react/tabs"
import {
  IconCheck,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
} from "@tabler/icons-react"
import { useRef, useState } from "react"

import { type CategoryId, categoryName, type Opening, STEP, type Task } from "../../tide/data"
import { type Point, type Spot, useDrag } from "../../tide/drag"
import {
  CategoryIcon,
  Messages,
  NudgeHint,
  nudgeKeys,
  PlacingBar,
  TaskDialog,
} from "../../tide/parts"
import { type Planner, useOpening, usePlanner } from "../../tide/planner"
import { blockedText, blockerOf, clampStart } from "../../tide/store"
import { clock, countdown, dateParts, lastWeek, length, span } from "../../tide/time"
import { angleOf, minuteOf, Ring } from "./ring"
import { Week } from "./week"

import css from "./nocturne.module.css"

const mark = (category: CategoryId) => (
  <span className={css["dot"]} data-category={category}>
    <CategoryIcon category={category} />
  </span>
)

/** The same angle, reached from `from` by the shorter way round. */
const nearestTurn = (from: number, to: number) => {
  const gap = (((to - from) % 360) + 540) % 360
  return from + gap - 180
}

interface Said {
  readonly label: string
  readonly big: string
  readonly small: string
  readonly alert?: boolean
}

/** What the middle of the ring says: a landing time, the time left or the time of day. */
const readout = (
  planner: Planner,
  landing: {
    readonly task: Task
    readonly start: number
    readonly blocker: Task | undefined
  } | null,
): Said => {
  if (landing !== null)
    return landing.blocker === undefined
      ? {
          label: "Lands at",
          big: clock(landing.start),
          small: `${landing.task.title}, until ${clock(landing.start + landing.task.minutes)}`,
        }
      : {
          label: "Taken",
          big: clock(landing.start),
          small: blockedText(landing.blocker),
          alert: true,
        }
  const { timerTask, status } = planner
  const now = planner.now / 60
  if (timerTask !== undefined) {
    const left = timerTask.minutes * 60 - timerTask.focused
    return {
      label: status === "paused" ? "Paused" : left < 0 ? "Past the plan" : "Time left",
      big: countdown(left),
      small: timerTask.title,
    }
  }
  const current = planner.scheduled.find(
    (task) => task.start <= now && now < task.start + task.minutes,
  )
  const next = planner.scheduled.find((task) => task.start > now)
  return {
    label: "Now",
    big: clock(now),
    small:
      current !== undefined
        ? `${current.title}, until ${clock(current.start + current.minutes)}`
        : next === undefined
          ? "Nothing more is planned today"
          : `Free until ${clock(next.start)}`,
  }
}

function Details({ planner, task }: { readonly planner: Planner; readonly task: Task }) {
  return (
    <section className={css["details"]} aria-labelledby="noct-details">
      <h2 id="noct-details">{task.title}</h2>
      <p>
        {categoryName(task.category)},{" "}
        {task.start === null ? "not on the ring yet" : span(task.start, task.minutes)}
      </p>
      <p>
        {length(Math.floor(task.focused / 60))} focused of {length(task.minutes)}
      </p>
      <div className={css["detailActions"]}>
        <button type="button" onClick={() => planner.toggle(task.id)}>
          {task.done ? "Reopen" : "Mark done"}
        </button>
        <button type="button" onClick={() => planner.beginPlacing(task)}>
          {task.start === null ? "Place on the ring" : "Move"}
        </button>
        {task.start === null ? null : (
          <button type="button" onClick={() => planner.unplace(task.id)}>
            Take off the ring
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

function Controls({ planner }: { readonly planner: Planner }) {
  const { focusTask, status } = planner
  const target = planner.selected ?? focusTask
  const running = status === "running"
  if (focusTask === undefined) return <p className={css["hint"]}>Select a task to focus on it.</p>
  return (
    <div className={css["controls"]}>
      <button
        type="button"
        className={css["primary"]}
        data-focus-start=""
        onClick={() => (running ? planner.pause() : planner.start(focusTask.id))}
      >
        {running ? (
          <IconPlayerPauseFilled size={18} aria-hidden="true" />
        ) : (
          <IconPlayerPlayFilled size={18} aria-hidden="true" />
        )}
        {running ? "Pause" : status === "paused" ? "Resume" : "Start focus"}
      </button>
      {status === "idle" ? null : (
        <button type="button" className={css["ghostButton"]} onClick={planner.stop}>
          <IconPlayerStopFilled size={18} aria-hidden="true" />
          Stop
        </button>
      )}
      {status !== "idle" && target !== undefined && target.id !== focusTask.id ? (
        <button
          type="button"
          className={css["ghostButton"]}
          onClick={() => planner.start(target.id)}
        >
          Switch to {target.title}
        </button>
      ) : null}
    </div>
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
  const planner = usePlanner(opening, true)
  const face = useRef<HTMLDivElement>(null)
  const waitingList = useRef<HTMLElement>(null)
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const theme = `${css["theme"]} ${fonts}`
  const date = dateParts(opening.date)
  const { placing, placingTask, selected } = planner

  // The ring turns until the selected task, or the one being placed, is at the top.
  const top =
    placing !== null && placingTask !== undefined
      ? placing.start + placingTask.minutes / 2
      : selected !== undefined && selected.start !== null
        ? selected.start + selected.minutes / 2
        : null
  const [turn, setTurn] = useState(top === null ? 0 : -angleOf(top))
  const wanted = top === null ? turn : nearestTurn(turn, -angleOf(top))
  if (Math.abs(wanted - turn) > 0.01) setTurn(wanted)

  const timeAt = (point: Point) => {
    const box = face.current?.getBoundingClientRect()
    if (box === undefined) return null
    const x = point.x - box.left - box.width / 2
    const y = point.y - box.top - box.height / 2
    const reach = Math.hypot(x, y) / box.width
    if (reach < 0.16 || reach > 0.58) return null
    return minuteOf((Math.atan2(x, -y) * 180) / Math.PI - turn)
  }
  const locate = (point: Point, task: Task, _grab: Point, from: Point): Spot | null => {
    const list = waitingList.current?.getBoundingClientRect()
    if (
      list &&
      point.x > list.left &&
      point.x < list.right &&
      point.y > list.top &&
      point.y < list.bottom
    )
      return task.start === null ? null : { kind: "tray" }
    const time = timeAt(point)
    if (time === null) return null
    const began = task.start === null ? null : timeAt(from)
    const held = began === null || task.start === null ? task.minutes / 2 : began - task.start
    const start = clampStart(Math.round((time - held) / STEP) * STEP, task.minutes)
    return { kind: "slot", start, blocker: blockerOf(planner.tasks, task.id, start, task.minutes) }
  }
  const drag = useDrag({
    locate,
    onTap: (task) => planner.select(task.id),
    onDrop: (task, spot) => {
      if (spot.kind === "tray") planner.unplace(task.id)
      else if (spot.blocker === undefined) planner.place(task.id, spot.start)
      else planner.notify(`${blockedText(spot.blocker)}. “${task.title}” stays where it was.`)
    },
  })

  const slot = drag.dragging?.spot
  const landing =
    drag.dragging !== null && slot?.kind === "slot"
      ? { task: drag.dragging.task, start: slot.start, blocker: slot.blocker }
      : placing !== null && placingTask !== undefined
        ? { task: placingTask, start: placing.start, blocker: planner.placingBlocker }
        : null
  const said = readout(planner, landing)

  return (
    <Tabs.Root
      defaultValue="today"
      className={`${theme} ${css["root"]}`}
      data-live={live || undefined}
    >
      <header className={css["head"]}>
        <h1>
          {date.weekday} {date.day} {date.month}
        </h1>
        <Tabs.List className={css["views"]} aria-label="View">
          <Tabs.Tab value="today">Today</Tabs.Tab>
          <Tabs.Tab value="week">Last week</Tabs.Tab>
          <Tabs.Indicator className={css["viewMark"]} />
        </Tabs.List>
        <button type="button" className={css["ghostButton"]} onClick={() => planner.openNew()}>
          <IconPlus size={18} aria-hidden="true" />
          New task
        </button>
      </header>
      <main className={css["main"]}>
        <Tabs.Panel value="today" className={css["today"]}>
          <div className={css["center"]}>
            <div className={css["face"]} ref={face}>
              <Ring
                turn={turn}
                tasks={planner.scheduled}
                sessions={planner.sessions}
                now={planner.now / 60}
                selectedId={planner.selectedId}
                focusedId={focusedId}
                liftedId={drag.dragging?.task.id ?? placing?.id}
                timer={
                  planner.timerTask === undefined
                    ? undefined
                    : { task: planner.timerTask, running: planner.status === "running" }
                }
                preview={
                  landing === null
                    ? null
                    : {
                        start: landing.start,
                        minutes: landing.task.minutes,
                        blocked: landing.blocker !== undefined,
                      }
                }
                grip={drag.grip}
              />
              <div className={css["readout"]} data-alert={said.alert || undefined}>
                <p>{said.label}</p>
                <p
                  className={css["big"]}
                  role={planner.timerTask === undefined ? undefined : "timer"}
                >
                  {said.big}
                </p>
                <p>{said.small}</p>
              </div>
            </div>
            <div className={css["below"]}>
              {placing === null ? <Controls planner={planner} /> : <PlacingBar planner={planner} />}
            </div>
          </div>

          <section
            className={css["waiting"]}
            ref={waitingList}
            aria-labelledby="noct-waiting"
            data-target={slot?.kind === "tray" || undefined}
          >
            <h2 id="noct-waiting" tabIndex={-1} data-focus-home="">
              Unscheduled
            </h2>
            {planner.waiting.length === 0 ? (
              <p className={css["hint"]}>
                Every task has its hour. Drag one here to take it off the ring.
              </p>
            ) : (
              <ul>
                {planner.waiting.map((task) => (
                  <li
                    key={task.id}
                    className={css["item"]}
                    data-category={task.category}
                    data-selected={planner.selectedId === task.id || undefined}
                    data-done={task.done || undefined}
                    data-lifted={drag.dragging?.task.id === task.id || undefined}
                    {...drag.grip(task)}
                  >
                    <button
                      type="button"
                      className={css["itemMain"]}
                      data-task={task.id}
                      aria-pressed={planner.selectedId === task.id}
                      onClick={() => planner.select(task.id)}
                    >
                      <span className={css["dot"]}>
                        {task.done ? (
                          <IconCheck size={18} aria-hidden="true" />
                        ) : (
                          <CategoryIcon category={task.category} />
                        )}
                      </span>
                      <span>
                        {task.title}
                        <small>
                          {categoryName(task.category)}, {length(task.minutes)}
                          {task.done ? ", done" : ""}
                        </small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className={css["placeButton"]}
                      data-no-drag=""
                      aria-label={`Place ${task.title}`}
                      onClick={() => planner.beginPlacing(task)}
                    >
                      Place
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className={css["side"]}>
            <section className={css["agenda"]} aria-labelledby="noct-agenda">
              <h2 id="noct-agenda">Agenda</h2>
              {planner.scheduled.length === 0 ? (
                <p className={css["hint"]}>
                  The ring is empty. Place a task on it to plan the day.
                </p>
              ) : (
                <ol>
                  {planner.scheduled.map((task) => (
                    <li
                      key={task.id}
                      className={css["item"]}
                      data-category={task.category}
                      data-selected={planner.selectedId === task.id || undefined}
                      data-done={task.done || undefined}
                      data-timer={planner.timerId === task.id || undefined}
                    >
                      <button
                        type="button"
                        className={css["itemMain"]}
                        data-task={task.id}
                        aria-pressed={planner.selectedId === task.id}
                        aria-describedby="nudge-hint"
                        onClick={() => planner.select(task.id)}
                        onKeyDown={nudgeKeys(planner, task)}
                        onFocus={() => setFocusedId(task.id)}
                        onBlur={() => setFocusedId(null)}
                      >
                        <span className={css["time"]}>{clock(task.start)}</span>
                        <span className={css["dot"]}>
                          {task.done ? (
                            <IconCheck size={18} aria-hidden="true" />
                          ) : (
                            <CategoryIcon category={task.category} />
                          )}
                        </span>
                        <span>
                          {task.title}
                          <span className="sr-only">
                            , {categoryName(task.category)}, {length(task.minutes)}
                            {task.done ? ", done" : ""}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            {selected === undefined ? null : <Details planner={planner} task={selected} />}
          </div>
        </Tabs.Panel>
        <Tabs.Panel value="week" className={css["weekPanel"]}>
          <Week days={lastWeek(opening.date)} />
        </Tabs.Panel>
      </main>

      {drag.dragging === null ? null : (
        <div
          className={css["dragged"]}
          data-category={drag.dragging.task.category}
          ref={drag.ghostRef}
          aria-hidden="true"
        >
          <span className={css["dot"]}>
            <CategoryIcon category={drag.dragging.task.category} />
          </span>
          {drag.dragging.task.title}
        </div>
      )}
      <NudgeHint />
      <Messages planner={planner} />
      <TaskDialog planner={planner} theme={theme} mark={mark} />
    </Tabs.Root>
  )
}

export function Nocturne({ fonts }: { readonly fonts: string }) {
  const { opening, live } = useOpening()
  return <App key={String(live)} opening={opening} live={live} fonts={fonts} />
}
