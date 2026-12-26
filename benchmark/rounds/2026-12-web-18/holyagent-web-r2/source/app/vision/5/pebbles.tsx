"use client"

import "../../tide/tide.css"
import { Button } from "@base-ui/react/button"
import {
  IconArrowBackUp,
  IconBottle,
  IconCalendarWeek,
  IconCheck,
  IconCurrentLocation,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRipple,
  IconStack2,
} from "@tabler/icons-react"
import { type CSSProperties, useLayoutEffect, useRef, useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { type CategoryId, categoryName, DAY_END, DAY_START, type Task } from "../../tide/data"
import { useTaskDrag } from "../../tide/drag"
import { TaskEditor } from "../../tide/editor"
import { FocusMeter, Messages, Placer, TaskMenu, TimeLapse, useTaskMenu } from "../../tide/parts"
import { prefersStill, TideProvider, useTide } from "../../tide/store"
import { clock, clockNow, digits, HOURS, length, pastWeek, span, withinDay } from "../../tide/time"
import { fredoka } from "./fonts"
import { bankAt, pileOf, pileTop, roomAt, roundOf, streamAt, streamPath } from "./shapes"

import styles from "./pebbles.module.css"

const DAY = DAY_END - DAY_START
const WORDS = { back: "Back to the pile", place: "Set in the stream" }
/** A small overshoot, then still: how a pebble comes to rest. */
const SETTLE = { duration: 460, easing: "cubic-bezier(0.34, 1.45, 0.64, 1)" }

const mark = (category: CategoryId) => <CategoryIcon category={category} />

type Grab = ReturnType<typeof useTaskDrag>["grab"]
type MenuControl = ReturnType<typeof useTaskMenu>

/** A size and a shape as style variables; the stylesheet turns minutes into height. */
const stone = (task: Pick<Task, "id" | "minutes">): CSSProperties =>
  ({ "--minutes": task.minutes, "--shape": roundOf(task) }) as CSSProperties

function Stone({ task }: { readonly task: Task }) {
  return (
    <span className={styles.stone} aria-hidden="true">
      {task.done ? (
        <IconCheck size={20} stroke={2.5} />
      ) : (
        <CategoryIcon category={task.category} size={20} />
      )}
    </span>
  )
}

/** Lets the pebbles of a pile shift into the room another one leaves. */
const useShift = (list: React.RefObject<HTMLElement | null>, order: string) => {
  const places = useRef(new Map<string, DOMRect>())
  useLayoutEffect(() => {
    const next = new Map<string, DOMRect>()
    for (const element of list.current?.querySelectorAll<HTMLElement>("[data-block]") ?? []) {
      const id = element.dataset["block"] ?? ""
      const box = element.getBoundingClientRect()
      if (box.width === 0) continue
      next.set(id, box)
      const before = places.current.get(id)
      if (before === undefined || prefersStill()) continue
      const x = before.x - box.x
      const y = before.y - box.y
      if (Math.abs(x) + Math.abs(y) > 1)
        element.animate([{ translate: `${x}px ${y}px` }, { translate: "0px 0px" }], SETTLE)
    }
    places.current = next
  }, [list, order])
}

function Pile({
  grab,
  menu,
  lifted,
}: {
  readonly grab: Grab
  readonly menu: MenuControl
  readonly lifted: string | undefined
}) {
  const tide = useTide()
  const list = useRef<HTMLUListElement>(null)
  useShift(list, tide.waiting.map(({ id, minutes }) => `${id}:${minutes}`).join())
  return (
    <section className={styles.pile} aria-labelledby="s-pile" data-tray="">
      <h2 id="s-pile">Waiting pebbles</h2>
      {tide.waiting.length === 0 && <p>The pile is empty. Every pebble is in the stream.</p>}
      <ul ref={list}>
        {tide.waiting.map((task) => (
          <li key={task.id}>
            <button
              type="button"
              className={styles.pebble}
              style={stone(task)}
              data-block={task.id}
              data-category={task.category}
              data-short={task.minutes < 30 || undefined}
              data-done={task.done || undefined}
              data-lifted={lifted === task.id || undefined}
              aria-haspopup="menu"
              aria-expanded={menu.openId === task.id}
              onClick={(event) => {
                tide.select(task.id)
                menu.openAt(task.id, event.currentTarget)
              }}
              onContextMenu={menu.onContextMenu(task.id)}
              {...grab(task)}
            >
              <Stone task={task} />
              <span className={styles.label}>
                <strong>{task.title}</strong>
                <span>{length(task.minutes)}</span>
                <span className="sr-only">
                  {categoryName(task.category)}
                  {task.done && ", done"}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

const across = (minute: number): CSSProperties =>
  ({ "--at": streamAt(minute).toFixed(2) }) as CSSProperties
const down = (minute: number) => `${((minute - DAY_START) / DAY) * 100}%`

function Stream({
  grab,
  menu,
  lifted,
  scroller,
  bed,
  onNow,
}: {
  readonly grab: Grab
  readonly menu: MenuControl
  readonly lifted: string | undefined
  readonly scroller: React.RefObject<HTMLDivElement | null>
  readonly bed: React.RefObject<HTMLDivElement | null>
  readonly onNow: () => void
}) {
  const tide = useTide()
  const { preview } = tide
  const ghost = tide.taskOf(preview?.id)
  const now = withinDay(tide.minute)
  return (
    <section className={styles.stream} aria-labelledby="s-stream" data-stream="">
      <header>
        <h2 id="s-stream">Today’s stream</h2>
        <button type="button" className={styles.toNow} onClick={onNow}>
          <IconCurrentLocation aria-hidden="true" size={18} />
          Now
        </button>
      </header>
      <div ref={scroller} className={styles.scroller}>
        <div ref={bed} className={styles.bed}>
          <svg
            className={styles.water}
            viewBox={`0 0 100 ${DAY}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path d={streamPath} />
          </svg>
          {HOURS.slice(1).map((hour) => (
            <span
              key={hour}
              className={styles.hour}
              hidden={Math.abs(hour * 60 - now) < 16}
              data-bank={roomAt(hour * 60) === "left" ? "right" : "left"}
              style={{ top: down(hour * 60), left: `${bankAt(hour * 60)}%` }}
              aria-hidden="true"
            >
              {hour}
            </span>
          ))}
          {tide.elsewhere.map((session) => (
            <span
              key={`${session.taskId}-${session.start}`}
              className={styles.swirl}
              style={{
                top: down(session.start),
                left: `${streamAt((session.start + session.end) / 2)}%`,
                height: `${((session.end - session.start) / DAY) * 100}%`,
              }}
              aria-hidden="true"
            />
          ))}
          <ol>
            {tide.scheduled.map((task) => {
              const middle = task.start + task.minutes / 2
              return (
                <li
                  key={task.id}
                  style={{ top: down(task.start), ...across(middle), ...stone(task) }}
                >
                  <button
                    type="button"
                    className={styles.pebble}
                    data-block={task.id}
                    data-category={task.category}
                    data-side={roomAt(middle)}
                    data-short={task.minutes < 30 || undefined}
                    data-done={task.done || undefined}
                    data-live={(tide.running && tide.timed?.id === task.id) || undefined}
                    data-lifted={lifted === task.id || undefined}
                    data-chosen={tide.focus?.id === task.id || undefined}
                    aria-haspopup="menu"
                    aria-expanded={menu.openId === task.id}
                    onClick={(event) => {
                      tide.select(task.id)
                      menu.openAt(task.id, event.currentTarget)
                    }}
                    onContextMenu={menu.onContextMenu(task.id)}
                    {...grab(task)}
                  >
                    <Stone task={task} />
                    <span className={styles.label}>
                      <strong>{task.title}</strong>
                      <span>
                        {clock(task.start)}
                        <span className={styles.until}> to {clock(task.start + task.minutes)}</span>
                      </span>
                      <span className="sr-only">
                        {categoryName(task.category)}
                        {task.done && ", done"}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
          {preview !== null && ghost !== undefined && (
            <div
              className={styles.ghost}
              style={{
                top: down(preview.start),
                ...across(preview.start + ghost.minutes / 2),
                ...stone(ghost),
              }}
              data-ghost=""
              aria-hidden="true"
            >
              <span>{clock(preview.start)}</span>
            </div>
          )}
          <div
            className={styles.now}
            data-bank={roomAt(now) === "left" ? "right" : "left"}
            style={{ top: down(now), ...across(now) }}
          >
            <span>
              <span className="sr-only">Now, </span>
              {clockNow(tide.minute)}
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}

/** The jar: a pebble for every five minutes planned, until it is full, and water for the focus. */
function Glass({ task, live }: { readonly task: Task; readonly live: boolean }) {
  const count = Math.min(24, Math.round(task.minutes / 5))
  const share = Math.min(1, task.focused / 60 / task.minutes)
  const full = 276 - pileTop(count)
  return (
    <FocusMeter task={task} live={live} className={styles.glass}>
      <svg viewBox="0 0 220 292" data-category={task.category} aria-hidden="true">
        <clipPath id="jar-inside">
          <path d="M62 34C62 56 24 60 24 96V244Q24 276 56 276H164Q196 276 196 244V96C196 60 158 56 158 34Z" />
        </clipPath>
        <path
          className={styles.jar}
          d="M62 34C62 56 24 60 24 96V244Q24 276 56 276H164Q196 276 196 244V96C196 60 158 56 158 34Z"
        />
        <g clipPath="url(#jar-inside)">
          <g key={task.id}>
            {pileOf(count).map(({ x, y, tilt }, index) => (
              <g key={`${x}-${y}`} transform={`translate(${x} ${y}) rotate(${tilt})`}>
                <ellipse
                  className={styles.bead}
                  style={{ animationDelay: `${index * 45}ms` }}
                  rx={21}
                  ry={16.5}
                />
              </g>
            ))}
          </g>
          <g
            className={styles.level}
            style={{ transform: `translateY(${276 - share * full - (share > 0 ? 6 : 0)}px)` }}
          >
            <path
              className={styles.slosh}
              d="M-60 6Q-30 -4 0 6T60 6T120 6T180 6T240 6T300 6V300H-60Z"
            />
          </g>
        </g>
        <path className={styles.shine} d="M42 104V190" />
        <rect className={styles.lid} x={52} y={12} width={116} height={24} rx={10} />
      </svg>
    </FocusMeter>
  )
}

function Jar() {
  const tide = useTide()
  const { focus: task, timer } = tide
  if (task === undefined)
    return (
      <section className={styles.jarPanel} aria-labelledby="s-jar">
        <h2 id="s-jar">Focus jar</h2>
        <p>Choose a pebble to fill the jar with it.</p>
      </section>
    )
  const mine = timer?.taskId === task.id
  const live = mine && tide.running
  const left = task.minutes * 60 - task.focused
  return (
    <section className={styles.jarPanel} aria-labelledby="s-jar">
      <h2 id="s-jar">{task.title}</h2>
      <p>
        {task.start === null ? "On the pile" : span(task.start, task.minutes)}
        {mine && timer.status === "up" && ", time is up"}
        {mine && timer.status === "paused" && ", paused"}
      </p>
      <Glass task={task} live={live} />
      <p className={styles.numerals}>{digits(left)}</p>
      <p>
        {length(Math.floor(task.focused / 60))} of {length(task.minutes)} done
      </p>
      <div className={styles.controls}>
        <button
          type="button"
          className="te-button te-primary"
          data-refuge=""
          onClick={() => (live ? tide.pause() : tide.start(task.id))}
        >
          {live ? (
            <IconPlayerPause aria-hidden="true" size={20} />
          ) : (
            <IconPlayerPlay aria-hidden="true" size={20} />
          )}
          {live ? "Pause" : left <= 0 ? "Add 15 min" : mine ? "Resume" : "Start"}
        </button>
        <Button className="te-button" disabled={!mine} focusableWhenDisabled onClick={tide.stop}>
          <IconPlayerStop aria-hidden="true" size={20} />
          Stop
        </Button>
        <button type="button" className="te-button" onClick={() => tide.toggle(task.id)}>
          {task.done ? (
            <IconArrowBackUp aria-hidden="true" size={20} />
          ) : (
            <IconCheck aria-hidden="true" size={20} />
          )}
          {task.done ? "Reopen" : "Mark done"}
        </button>
      </div>
      <TimeLapse />
    </section>
  )
}

function LastWeek() {
  const tide = useTide()
  const [week] = useState(() => pastWeek(tide.now))
  return (
    <section className={styles.week} aria-labelledby="s-week">
      <h2 id="s-week">Last week</h2>
      <p>
        {week.done} of {week.tasks} pebbles finished, {length(week.focused)} focused of{" "}
        {length(week.planned)} planned.
      </p>
      <ol className={styles.stacks} aria-hidden="true">
        {week.days.map((day, column) => (
          <li key={day.key}>
            <b>{day.date.short}</b>
            {day.tasks
              .toSorted((a, b) => Number(b.done) - Number(a.done))
              .map((task, index) => (
                <span
                  key={task.title}
                  data-category={task.category}
                  data-left={!task.done || undefined}
                  style={
                    {
                      "--minutes": task.minutes,
                      "--shape": roundOf({ id: task.title }),
                      animationDelay: `${column * 50 + index * 40}ms`,
                    } as CSSProperties
                  }
                />
              ))}
          </li>
        ))}
      </ol>
      <table>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Focused</th>
            <th scope="col">Planned</th>
            <th scope="col">Done</th>
          </tr>
        </thead>
        <tbody>
          {week.days.map((day) => (
            <tr key={day.key}>
              <th scope="row">
                {day.date.short} {day.date.day}
              </th>
              <td>{length(day.focused)}</td>
              <td>{length(day.planned)}</td>
              <td>
                {day.done}/{day.tasks.length}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className={styles.kinds}>
        {week.categories.map((category) => (
          <li key={category.id} data-category={category.id}>
            {mark(category.id)}
            <span>
              {category.name} <strong>{length(category.focused)}</strong>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

const VIEWS = [
  { id: "pile", label: "Pile", icon: IconStack2 },
  { id: "stream", label: "Stream", icon: IconRipple },
  { id: "jar", label: "Jar", icon: IconBottle },
  { id: "week", label: "Week", icon: IconCalendarWeek },
] as const

function Screen() {
  const tide = useTide()
  const { date, view } = tide
  const menu = useTaskMenu()
  const scroller = useRef<HTMLDivElement>(null)
  const bed = useRef<HTMLDivElement>(null)
  // The way the next view slides in: from the side its button is on.
  const [seen, setSeen] = useState({ view, way: "" })
  if (seen.view !== view) {
    const at = (id: string) => VIEWS.findIndex((one) => one.id === id)
    setSeen({ view, way: at(view) > at(seen.view) ? "right" : "left" })
  }

  const toNow = (behavior: ScrollBehavior) => {
    const box = scroller.current
    if (box === null || bed.current === null) return
    const top = ((withinDay(tide.minute) - DAY_START) / DAY) * bed.current.offsetHeight
    box.scrollTo({ top: top - box.clientHeight / 3, behavior })
  }
  const streaming = view === "stream"
  useLayoutEffect(() => {
    toNow("instant")
    // The stream opens at the present moment whenever it comes into view, and then stays put.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [streaming])

  const { drag, layer, grab } = useTaskDrag({
    minuteAt: ({ x, y }) => {
      const box = scroller.current?.getBoundingClientRect()
      const line = bed.current?.getBoundingClientRect()
      if (!box || !line || x < box.left || x > box.right || y < box.top - 24 || y > box.bottom + 24)
        return null
      return DAY_START + ((y - line.top) / line.height) * DAY
    },
    overTray: ({ x, y }) => {
      const box = document.querySelector("[data-tray]")?.getBoundingClientRect()
      return box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom
    },
    scroller: () => scroller.current,
    onLift: () => {
      if (!streaming) tide.setView("stream")
    },
  })

  return (
    <main className={styles.screen} data-show={view} data-way={seen.way}>
      <header className={styles.top}>
        <h1>
          {date.weekday}
          <span>
            {date.day} {date.month}
          </span>
        </h1>
        <button
          type="button"
          className="te-button te-primary"
          onClick={() => tide.openEditor(null)}
        >
          <IconPlus aria-hidden="true" size={20} stroke={2.5} />
          Add a task
        </button>
      </header>
      <div className={styles.panels}>
        <Pile grab={grab} menu={menu} lifted={drag?.task.id} />
        <Stream
          grab={grab}
          menu={menu}
          lifted={drag?.task.id}
          scroller={scroller}
          bed={bed}
          onNow={() => toNow(prefersStill() ? "instant" : "smooth")}
        />
        <Jar />
        <LastWeek />
      </div>
      <nav className={styles.tabs} aria-label="Views">
        {VIEWS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id || undefined}
            onClick={() => tide.setView(id)}
          >
            <Icon aria-hidden="true" size={22} />
            {label}
            {id === "jar" && tide.timed !== undefined && (
              <span className={styles.tabTime}>
                {digits(tide.timed.minutes * 60 - tide.timed.focused)}
              </span>
            )}
          </button>
        ))}
      </nav>
      {drag !== null && (
        <div
          ref={layer}
          className={styles.layer}
          style={stone(drag.task)}
          data-category={drag.task.category}
          aria-hidden="true"
        >
          <Stone task={drag.task} />
        </div>
      )}
      <Placer />
      <TaskMenu control={menu} words={WORDS} />
      <TaskEditor lengthControl="choices" mark={mark} />
      <Messages />
    </main>
  )
}

export function Pebbles() {
  return (
    <TideProvider
      className={`${styles.root} ${fredoka.variable}`}
      landing={SETTLE}
      views={["stream", "pile", "jar", "week"]}
    >
      <Screen />
    </TideProvider>
  )
}
