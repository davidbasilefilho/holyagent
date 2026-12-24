"use client"

import "../../tide/tide.css"
import { Button } from "@base-ui/react/button"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import {
  IconCheck,
  IconCirclePlus,
  IconMoon,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
} from "@tabler/icons-react"
import { useRef, useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { type CategoryId, categoryName, DAY_END, DAY_START, type Task } from "../../tide/data"
import { useTaskDrag } from "../../tide/drag"
import { TaskEditor } from "../../tide/editor"
import { actionsFor, Messages, Placer, TaskMenu, TimeLapse, useTaskMenu } from "../../tide/parts"
import { TideProvider, useTide } from "../../tide/store"
import { clock, clockNow, digits, HOURS, length, pastWeek, span, withinDay } from "../../tide/time"
import { angleOf, arc, minuteOf, pointAt, shortest } from "./dial"
import { outfit } from "./fonts"

import styles from "./nocturne.module.css"

const WORDS = { back: "Unschedule", place: "Set on the ring" }
/** The ring's middle line, the width of its band and the thin line that shows focus. */
const RING = 246
const BAND = 48
const TRACE = 211
const VIEW = 310

const mark = (category: CategoryId) => <CategoryIcon category={category} />

type Grab = ReturnType<typeof useTaskDrag>["grab"]
type MenuControl = ReturnType<typeof useTaskMenu>

/** Something that stands upright on the turning ring. */
function Upright({
  angle,
  radius,
  turn,
  children,
}: {
  readonly angle: number
  readonly radius: number
  readonly turn: number
  readonly children: React.ReactNode
}) {
  const { x, y } = pointAt(angle, radius)
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className={styles.turning} style={{ transform: `rotate(${-turn}deg)` }}>
        {children}
      </g>
    </g>
  )
}

function Ring({
  turn,
  grab,
  menu,
  lifted,
}: {
  readonly turn: number
  readonly grab: Grab
  readonly menu: MenuControl
  readonly lifted: string | undefined
}) {
  const tide = useTide()
  const { preview } = tide
  const ghost = tide.taskOf(preview?.id)
  const now = angleOf(withinDay(tide.minute))
  const session = tide.running ? tide.sessions.at(-1) : undefined
  // The ring repeats the agenda beside it, which is where a keyboard and a screen reader go.
  return (
    <svg viewBox={`${-VIEW} ${-VIEW} ${VIEW * 2} ${VIEW * 2}`} aria-hidden="true">
      <g className={styles.turning} style={{ transform: `rotate(${turn}deg)` }}>
        <path className={styles.track} d={arc(angleOf(DAY_START), angleOf(DAY_END), RING)} />
        {HOURS.map((hour) => {
          const angle = angleOf(hour * 60)
          const from = pointAt(angle, RING - BAND / 2)
          const to = pointAt(angle, RING - BAND / 2 + (hour % 3 === 0 ? BAND : 8))
          return (
            <line key={hour} className={styles.notch} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
          )
        })}
        {[...HOURS, 24]
          .filter((hour) => hour % 3 === 0)
          .map((hour) => (
            <Upright key={hour} angle={angleOf(hour * 60)} radius={RING + 42} turn={turn}>
              <text className={styles.hour} dy="0.35em">
                {hour}
              </text>
            </Upright>
          ))}
        <Upright angle={180} radius={RING} turn={turn}>
          <g className={styles.moon} transform="translate(-11 -11)">
            <IconMoon size={22} stroke={1.5} />
          </g>
        </Upright>
        {session !== undefined && (
          <path
            className={styles.wake}
            d={arc(angleOf(session.start), Math.max(now, angleOf(session.start) + 0.01), 189)}
          />
        )}
        {tide.scheduled.map((task) => {
          const from = angleOf(task.start) + 0.5
          const to = angleOf(task.start + task.minutes) - 0.5
          const share = Math.min(1, task.focused / 60 / task.minutes)
          const reachOut = Math.max(0, (7 - (to - from)) / 2)
          return (
            <g
              key={task.id}
              className={styles.arc}
              data-category={task.category}
              data-done={task.done || undefined}
              data-selected={tide.focus?.id === task.id || undefined}
              data-lifted={lifted === task.id || undefined}
              onClick={() => tide.select(task.id)}
              onContextMenu={menu.onContextMenu(task.id)}
              {...grab(task)}
            >
              <path className={styles.hit} d={arc(from - reachOut, to + reachOut, RING)} />
              <path className={styles.body} pathLength={1} d={arc(from, to, RING)} />
              {share > 0 && (
                <path className={styles.trace} d={arc(from, from + (to - from) * share, TRACE)} />
              )}
              <Upright angle={(from + to) / 2} radius={RING} turn={turn}>
                <g className={styles.glyph} transform="translate(-9 -9)">
                  {task.done ? <IconCheck size={18} stroke={2.25} /> : mark(task.category)}
                </g>
              </Upright>
            </g>
          )
        })}
        {preview !== null && ghost !== undefined && (
          <path
            className={styles.ghost}
            data-clash={preview.clash === null ? undefined : ""}
            d={arc(angleOf(preview.start), angleOf(preview.start + ghost.minutes), RING)}
          />
        )}
        <g className={styles.gliding} style={{ transform: `rotate(${now}deg)` }}>
          {tide.running && <line className={styles.hand} y1={-172} y2={-(RING + BAND / 2)} />}
          <line className={styles.now} y1={-(RING - BAND / 2 - 3)} y2={-(RING + BAND / 2 + 5)} />
        </g>
      </g>
    </svg>
  )
}

/** The middle of the ring: one large number and what it means. */
function Readout() {
  const tide = useTide()
  const { focus: task, timer, preview } = tide
  const placed = tide.taskOf(preview?.id)
  if (preview !== null && placed !== undefined)
    return (
      <div className={styles.readout}>
        <p className={styles.label}>{preview.clash === null ? "Lands at" : "Already taken"}</p>
        <p className={styles.number} data-clash={preview.clash === null ? undefined : ""}>
          {clock(preview.start)}
        </p>
        <p className={styles.subject}>
          {preview.clash === null
            ? `${placed.title}, until ${clock(preview.start + placed.minutes)}`
            : `“${preview.clash}” is there`}
        </p>
      </div>
    )
  if (task === undefined)
    return (
      <div className={styles.readout}>
        <p className={styles.label}>Now</p>
        <p className={styles.number}>{clockNow(tide.minute)}</p>
        <p className={styles.subject}>Choose a task to focus on</p>
      </div>
    )
  const mine = timer?.taskId === task.id
  const live = mine && tide.running
  const left = task.minutes * 60 - task.focused
  return (
    <div className={styles.readout}>
      <p className={styles.label}>
        {live
          ? "Time left"
          : mine
            ? timer.status === "up"
              ? "Time is up"
              : "Paused"
            : "Ready to focus"}
      </p>
      <p className={styles.number} data-long={left >= 3600 || undefined}>
        {digits(left)}
      </p>
      <p className={styles.subject}>{task.title}</p>
      <div className={styles.controls}>
        <button
          type="button"
          className="te-button te-primary"
          data-refuge=""
          onClick={() => (live ? tide.pause() : tide.start(task.id))}
        >
          {live ? (
            <IconPlayerPause aria-hidden="true" size={18} />
          ) : (
            <IconPlayerPlay aria-hidden="true" size={18} />
          )}
          {live ? "Pause" : left <= 0 ? "Add 15 min" : mine ? "Resume" : "Start"}
        </button>
        <Button className="te-button" disabled={!mine} focusableWhenDisabled onClick={tide.stop}>
          <IconPlayerStop aria-hidden="true" size={18} />
          Stop
        </Button>
      </div>
    </div>
  )
}

function Badge({ task }: { readonly task: Pick<Task, "category" | "done"> }) {
  return (
    <span className={styles.badge} data-category={task.category} data-done={task.done || undefined}>
      {task.done ? <IconCheck aria-hidden="true" size={18} stroke={2.25} /> : mark(task.category)}
    </span>
  )
}

function Waiting({
  grab,
  menu,
  lifted,
}: {
  readonly grab: Grab
  readonly menu: MenuControl
  readonly lifted: string | undefined
}) {
  const tide = useTide()
  return (
    <section className={styles.waiting} aria-labelledby="n-waiting" data-tray="">
      <h2 id="n-waiting">Unscheduled</h2>
      {tide.waiting.length === 0 && (
        <p className={styles.quiet}>Every task has its hour. Add one to plan more.</p>
      )}
      <ul>
        {tide.waiting.map((task) => (
          <li key={task.id}>
            <div
              className={styles.row}
              data-block={task.id}
              data-done={task.done || undefined}
              data-lifted={lifted === task.id || undefined}
              onContextMenu={menu.onContextMenu(task.id)}
              {...grab(task)}
            >
              <button
                type="button"
                className={styles.pick}
                aria-pressed={tide.focus?.id === task.id}
                onClick={() => tide.select(task.id)}
              >
                <Badge task={task} />
                <span className={styles.title}>{task.title}</span>
                <span className={styles.quiet}>
                  {length(task.minutes)}, {categoryName(task.category)}
                </span>
              </button>
              <button
                type="button"
                className={styles.set}
                aria-label={`Set on the ring: ${task.title}`}
                title="Set on the ring"
                onClick={() => {
                  tide.select(task.id)
                  tide.place(task.id)
                }}
              >
                <IconCirclePlus aria-hidden="true" size={22} stroke={1.5} />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The chosen task and what can be done with it. */
function Details() {
  const tide = useTide()
  const { focus: task } = tide
  if (task === undefined) return null
  return (
    <section className={styles.details} aria-labelledby="n-details">
      <h2 id="n-details">{task.title}</h2>
      <p className={styles.quiet}>
        {task.start === null ? "Unscheduled" : span(task.start, task.minutes)},{" "}
        {length(Math.floor(task.focused / 60))} of {length(task.minutes)} focused
      </p>
      <ul>
        {actionsFor(tide, task, WORDS)
          .filter(({ key }) => key !== "start" && key !== "pause")
          .map(({ key, label, icon: Icon, run }) => (
            <li key={key}>
              <button type="button" className={styles.action} data-action={key} onClick={run}>
                <Icon aria-hidden="true" size={18} stroke={1.75} />
                {label}
              </button>
            </li>
          ))}
      </ul>
    </section>
  )
}

function Agenda({ grab, menu }: { readonly grab: Grab; readonly menu: MenuControl }) {
  const tide = useTide()
  return (
    <section className={styles.agenda} aria-labelledby="n-agenda" data-still="">
      <h2 id="n-agenda">Agenda</h2>
      <ol>
        {tide.scheduled.map((task) => (
          <li key={task.id}>
            <button
              type="button"
              className={styles.entry}
              data-block={task.id}
              data-done={task.done || undefined}
              aria-pressed={tide.focus?.id === task.id}
              onClick={() => tide.select(task.id)}
              onContextMenu={menu.onContextMenu(task.id)}
              {...grab(task)}
            >
              <span className={styles.time}>{clock(task.start)}</span>
              <Badge task={task} />
              <span className={styles.title}>{task.title}</span>
              <span className="sr-only">
                {length(task.minutes)}, {categoryName(task.category)}
                {task.done && ", done"}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Week() {
  const tide = useTide()
  const [week] = useState(() => pastWeek(tide.now))
  const [chosen, setChosen] = useState(week.days.at(-1)?.key ?? "")
  const day = week.days.find(({ key }) => key === chosen)
  return (
    <div className={styles.week}>
      <header>
        <h2 id="n-week">The past seven days</h2>
        <p>
          {length(week.focused)} focused of {length(week.planned)} planned, {week.done} of{" "}
          {week.tasks} tasks done
        </p>
      </header>
      <RadioGroup
        className={styles.moons}
        aria-labelledby="n-week"
        value={chosen}
        onValueChange={setChosen}
      >
        {week.days.map((one, index) => {
          const share = one.focused / one.planned
          return (
            <Radio.Root key={one.key} value={one.key} className={styles.moonDay}>
              <span className={styles.moonFace}>
                <svg viewBox="-60 -60 120 120" aria-hidden="true">
                  <circle className={styles.moonTrack} r={50} />
                  <path
                    className={styles.moonFill}
                    pathLength={1}
                    style={{ animationDelay: `${index * 90}ms` }}
                    d={arc(0, Math.min(359.9, share * 360), 50)}
                  />
                </svg>
                <span>
                  {Math.round(share * 100)}
                  <small>%</small>
                </span>
              </span>
              <span className={styles.moonName}>
                {one.date.short} {one.date.day}
              </span>
              <span className="sr-only">of the plan focused</span>
            </Radio.Root>
          )
        })}
      </RadioGroup>
      {day !== undefined && (
        <section key={day.key} className={styles.dayDetail} aria-labelledby="n-day">
          <div>
            <h3 id="n-day">
              {day.date.weekday} {day.date.day} {day.date.month}
            </h3>
            <dl>
              <div>
                <dt>Focused</dt>
                <dd>{length(day.focused)}</dd>
              </div>
              <div>
                <dt>Planned</dt>
                <dd>{length(day.planned)}</dd>
              </div>
              <div>
                <dt>Done</dt>
                <dd>
                  {day.done} of {day.tasks.length}
                </dd>
              </div>
            </dl>
          </div>
          <ul>
            {day.tasks.map((task) => (
              <li key={task.title}>
                <Badge task={task} />
                <span className={styles.title}>{task.title}</span>
                <span className={styles.quiet}>
                  {length(task.focused)} of {length(task.minutes)}
                  {!task.done && ", not finished"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

const LISTS = [
  { id: "waiting", label: "Unscheduled" },
  { id: "agenda", label: "Agenda" },
] as const

function Day({
  grab,
  menu,
  lifted,
  ring,
  turn,
}: {
  readonly grab: Grab
  readonly menu: MenuControl
  readonly lifted: string | undefined
  readonly ring: React.RefObject<HTMLDivElement | null>
  readonly turn: number
}) {
  const [list, setList] = useState<(typeof LISTS)[number]["id"]>("waiting")
  return (
    <div className={styles.day} data-list={list}>
      <div ref={ring} className={styles.ring} data-ring="">
        <Ring turn={turn} grab={grab} menu={menu} lifted={lifted} />
        <Readout />
      </div>
      <div className={styles.lapse}>
        <TimeLapse />
      </div>
      <Details />
      <nav className={styles.lists} aria-label="Lists">
        {LISTS.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={list === id} onClick={() => setList(id)}>
            {label}
          </button>
        ))}
      </nav>
      <Waiting grab={grab} menu={menu} lifted={lifted} />
      <Agenda grab={grab} menu={menu} />
    </div>
  )
}

function Screen() {
  const tide = useTide()
  const { date, view, focus } = tide
  const menu = useTaskMenu()
  const ring = useRef<HTMLDivElement>(null)

  // The chosen task sits at the top; a waiting one leaves the ring as it is.
  const [turn, setTurn] = useState(() => ({
    target: 0,
    angle: -angleOf(withinDay(tide.minute)),
  }))
  const target =
    focus === undefined || focus.start === null
      ? turn.target
      : angleOf(focus.start + focus.minutes / 2)
  if (target !== turn.target) setTurn({ target, angle: shortest(turn.angle, -target) })

  const { drag, layer, grab } = useTaskDrag({
    minuteAt: ({ x, y }) => {
      const box = ring.current?.getBoundingClientRect()
      if (box === undefined) return null
      const scale = (VIEW * 2) / box.width
      const dx = (x - box.x - box.width / 2) * scale
      const dy = (y - box.y - box.height / 2) * scale
      const distance = Math.hypot(dx, dy)
      if (distance < 130 || distance > VIEW + 20) return null
      return minuteOf((Math.atan2(dx, -dy) * 180) / Math.PI - turn.angle)
    },
    overTray: ({ x, y }) => {
      const box = document.querySelector("[data-tray]")?.getBoundingClientRect()
      return (
        box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom + 40
      )
    },
  })

  return (
    <main className={styles.screen}>
      <header className={styles.top}>
        <h1>
          {date.weekday}
          <span>
            {date.day} {date.month}
          </span>
        </h1>
        <nav aria-label="Day or week">
          {(["day", "week"] as const).map((one) => (
            <button
              key={one}
              type="button"
              aria-current={view === one || undefined}
              onClick={() => tide.setView(one)}
            >
              {one === "day" ? "Day" : "Week"}
            </button>
          ))}
        </nav>
        <button type="button" className="te-button" onClick={() => tide.openEditor(null)}>
          <IconPlus aria-hidden="true" size={18} />
          Add task
        </button>
      </header>
      {view === "week" ? (
        <Week />
      ) : (
        <Day grab={grab} menu={menu} lifted={drag?.task.id} ring={ring} turn={turn.angle} />
      )}
      {drag !== null && (
        <div ref={layer} className={styles.layer} aria-hidden="true">
          <Badge task={drag.task} />
          {drag.task.title}
        </div>
      )}
      <Placer />
      <TaskMenu control={menu} words={WORDS} />
      <TaskEditor lengthControl="stepper" mark={mark} />
      <Messages />
    </main>
  )
}

export function Nocturne() {
  return (
    <TideProvider
      className={`${styles.root} ${outfit.variable}`}
      landing={{ duration: 420, easing: "cubic-bezier(0.45, 0, 0.25, 1)" }}
      strict
      views={["day", "week"]}
    >
      <Screen />
    </TideProvider>
  )
}
