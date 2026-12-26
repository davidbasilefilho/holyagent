"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconArrowBarLeft,
  IconCalendarPlus,
  IconCheck,
  IconPencil,
  IconPlayerPlayFilled,
  IconPlus,
  IconRotateClockwise,
  IconTrash,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import { type RefObject, useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"

import {
  byStart,
  type Category,
  CATEGORY_NAMES,
  clock,
  duration,
  span,
  spokenSpan,
  type Task,
  totalsOf,
  waitingOf,
} from "../../tide/model"
import {
  dayNumber,
  isoDate,
  monthName,
  useNow,
  useReady,
  useToday,
  useView,
  weekday,
} from "../../tide/time"
import {
  CATEGORY_ICONS,
  cx,
  IconButton,
  Notice,
  type Tools,
  ToolsLayer,
  useTools,
} from "../../tide/ui"
import { type Dragging, prefersStill, useDrag } from "../../tide/use-drag"
import { type Planner, usePlanner } from "../../tide/use-planner"
import { minuteAt, RADIUS } from "./dial"
import { Ring } from "./ring"
import { Week } from "./week"

import styles from "./nocturne.module.css"

const outfit = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-round",
})

const theme = cx(styles.theme, outfit.variable)

const WORDS = { schedule: "Set on the ring", move: "Move", back: "Take off the ring" }
const VIEWS = ["day", "week"] as const
const SIDES = [
  { side: "agenda", name: "Agenda" },
  { side: "waiting", name: "Waiting" },
  { side: "selected", name: "Selected" },
] as const
type Side = (typeof SIDES)[number]["side"]

export function Sign({
  category,
  size = 18,
}: {
  readonly category: Category
  readonly size?: number
}) {
  const Icon = CATEGORY_ICONS[category]
  return (
    <Icon
      aria-hidden="true"
      size={size}
      stroke={1.75}
      className={styles.sign}
      data-category={category}
    />
  )
}

/** Changes what is on the page under a soft cross-fade, where the browser and the person allow it. */
const crossFade = (change: () => void) => {
  if (prefersStill() || !("startViewTransition" in document)) return change()
  const fade = document.startViewTransition(() => flushSync(change))
  // A fade that is cut short by the next one is no error.
  fade.ready.catch(() => undefined)
  fade.finished.catch(() => undefined)
}

/** The day as a clock face at night. */
export function Nocturne() {
  return useReady() ? <Night /> : <main className={cx(theme, styles.page)} />
}

function Night() {
  const planner = usePlanner()
  const tools = useTools()
  const [view, setView] = useView(VIEWS)
  const [side, setSide] = useState<Side>("agenda")
  const face = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLElement>(null)
  const turn = useRef(0)
  const today = useToday()

  const dragging = useDrag({
    planner,
    settling: { duration: 420, easing: "cubic-bezier(0.65, 0, 0.35, 1)" },
    travels: false,
    locate: ({ x, y }, task) => {
      const box = face.current?.getBoundingClientRect()
      const shelf = list.current?.getBoundingClientRect()
      if (box !== undefined) {
        const across = x - box.left - box.width / 2
        const down = y - box.top - box.height / 2
        const away = Math.hypot(across, down) / ((box.width * RADIUS) / 1000)
        if (away > 0.6 && away < 1.28) {
          const angle = (Math.atan2(down, across) * 180) / Math.PI + 90
          // The pointer holds the middle of the arc.
          return minuteAt(angle - turn.current) - task.minutes / 2
        }
      }
      return shelf !== undefined &&
        x > shelf.left &&
        x < shelf.right &&
        y > shelf.top &&
        y < shelf.bottom
        ? "shelf"
        : null
    },
  })
  const { drag } = dragging
  const week = view === "week"
  const show = (next: (typeof VIEWS)[number]) => crossFade(() => setView(next))

  return (
    <Tooltip.Provider>
      <main className={cx(theme, styles.page)}>
        <header className={styles.top}>
          <h1>
            <time dateTime={isoDate(today)}>
              {weekday(today)}{" "}
              <span>
                {dayNumber(today)} {monthName(today)}
              </span>
            </time>
          </h1>
          <nav aria-label="Today or last week">
            <button
              type="button"
              aria-current={week ? undefined : "page"}
              onClick={() => show("day")}
            >
              Today
            </button>
            <button
              type="button"
              aria-current={week ? "page" : undefined}
              onClick={() => show("week")}
            >
              Last week
            </button>
          </nav>
          <button
            type="button"
            data-add=""
            className={styles.plain}
            onClick={() => tools.openForm(null)}
          >
            <IconPlus aria-hidden="true" size={18} />
            Add task
          </button>
        </header>
        {week ? (
          <Week />
        ) : (
          <div className={styles.night} data-side={side}>
            <Ring
              planner={planner}
              tools={tools}
              dragging={dragging}
              face={face}
              onTurn={(next) => {
                turn.current = next
              }}
            />
            <div className={styles.sides} role="toolbar" aria-label="Lists">
              {SIDES.map(({ side: name, name: label }) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={side === name}
                  onClick={() => setSide(name)}
                >
                  {label}
                </button>
              ))}
            </div>
            <Waiting planner={planner} tools={tools} dragging={dragging} area={list} />
            <Agenda planner={planner} tools={tools} />
            <Details planner={planner} tools={tools} />
          </div>
        )}
        <Notice planner={planner} className={styles.notice} />
        <ToolsLayer
          planner={planner}
          tools={tools}
          theme={theme}
          words={WORDS}
          mark={(category) => <Sign category={category} />}
        />
        {drag !== null && (
          <div ref={dragging.ghost} className={styles.ghost} data-category={drag.task.category}>
            <Sign category={drag.task.category} />
            {drag.task.title}
          </div>
        )}
      </main>
    </Tooltip.Provider>
  )
}

function Waiting({
  planner,
  tools,
  dragging,
  area,
}: {
  readonly planner: Planner
  readonly tools: Tools
  readonly dragging: Dragging
  readonly area: RefObject<HTMLElement | null>
}) {
  const waiting = waitingOf(planner.tasks)
  const { drag } = dragging
  return (
    <section
      ref={area}
      className={styles.waiting}
      aria-labelledby="waiting-title"
      data-over={(drag?.overShelf === true && drag.task.start !== null) || undefined}
    >
      <header>
        <h2 id="waiting-title">Waiting</h2>
        <p>{duration(waiting.reduce((total, task) => total + task.minutes, 0))}</p>
      </header>
      {waiting.length === 0 ? (
        <p className={styles.empty}>
          Nothing is waiting. Drag an arc here from the ring to plan it later.
        </p>
      ) : (
        <ul>
          {waiting.map((task) => (
            <li
              key={task.id}
              {...dragging.bind(task, { x: 24, y: 22 })}
              className={styles.row}
              data-selected={planner.selectedId === task.id || undefined}
              data-done={task.done || undefined}
              data-lifted={drag?.task.id === task.id || undefined}
            >
              <button
                type="button"
                data-waiting={task.id}
                aria-pressed={planner.selectedId === task.id}
                onClick={() => planner.select(task.id)}
                onContextMenu={tools.menuAt(task.id)}
              >
                <Sign category={task.category} size={20} />
                <span>{task.title}</span>
                <small>
                  {duration(task.minutes)}
                  <span className={styles.hidden}>
                    , {CATEGORY_NAMES[task.category]}
                    {task.done && ", done"}
                  </span>
                </small>
              </button>
              <IconButton
                label={`Set ${task.title} on the ring`}
                theme={theme}
                data-no-drag=""
                className={styles.icon}
                onClick={() => planner.beginPlacing(task.id)}
              >
                <IconCalendarPlus aria-hidden="true" size={20} stroke={1.75} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Agenda({ planner, tools }: { readonly planner: Planner; readonly tools: Tools }) {
  const now = useNow()
  const tasks = byStart(planner.tasks)
  const list = useRef<HTMLOListElement>(null)
  const { selectedId } = planner
  useEffect(() => {
    const row = list.current?.querySelector(`[data-task="${selectedId}"]`)?.parentElement
    if (list.current === null || row === null || row === undefined) return
    const above = row.offsetTop - list.current.offsetTop
    const room = list.current.clientHeight - row.clientHeight
    if (above < list.current.scrollTop || above > list.current.scrollTop + room)
      list.current.scrollTo({ top: above - room / 2, behavior: "smooth" })
  }, [selectedId])
  const totals = totalsOf(planner.tasks, (task) => planner.focusedAt(task, now))
  return (
    <section className={styles.agenda} aria-labelledby="agenda-title">
      <header>
        <h2 id="agenda-title">Agenda</h2>
        <p>
          {duration(totals.focused)} of {duration(totals.planned)}
        </p>
      </header>
      {tasks.length === 0 ? (
        <p className={styles.empty}>The ring is empty. Drag a waiting task onto it.</p>
      ) : (
        <ol ref={list}>
          {tasks.map((task) => (
            <li
              key={task.id}
              className={styles.row}
              data-selected={planner.selectedId === task.id || undefined}
              data-done={task.done || undefined}
            >
              <button
                type="button"
                data-task={task.id}
                aria-pressed={planner.selectedId === task.id}
                onClick={() => planner.select(task.id)}
                onContextMenu={tools.menuAt(task.id)}
              >
                <time>{clock(task.start)}</time>
                <Sign category={task.category} />
                <span>{task.title}</span>
              </button>
              <Checkbox.Root
                className={styles.check}
                checked={task.done}
                onCheckedChange={() => planner.toggleDone(task.id)}
                aria-label={`${task.title} is done`}
              >
                <span>
                  <Checkbox.Indicator>
                    <IconCheck aria-hidden="true" size={14} stroke={3} />
                  </Checkbox.Indicator>
                </span>
              </Checkbox.Root>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function Details({ planner, tools }: { readonly planner: Planner; readonly tools: Tools }) {
  const task = planner.selected
  return (
    <section className={styles.details} aria-label="Selected task">
      {task === undefined ? (
        <p className={styles.empty}>Choose a task to turn the ring to it.</p>
      ) : (
        <TaskDetails key={task.id} planner={planner} tools={tools} task={task} />
      )}
    </section>
  )
}

function TaskDetails({
  planner,
  tools,
  task,
}: {
  readonly planner: Planner
  readonly tools: Tools
  readonly task: Task
}) {
  const now = useNow()
  const elsewhere = planner.session !== null && planner.session.taskId !== task.id
  return (
    <div className={styles.task}>
      <h2>{task.title}</h2>
      <p>
        {task.start === null ? (
          `Waiting, ${duration(task.minutes)}`
        ) : (
          <time aria-label={spokenSpan(task.start, task.minutes)}>
            {span(task.start, task.minutes)}
          </time>
        )}
        <span>
          <Sign category={task.category} />
          {CATEGORY_NAMES[task.category]}
        </span>
      </p>
      <p>
        {Math.floor(planner.focusedAt(task, now) / 60)} of {task.minutes} min focused
      </p>
      <div>
        {elsewhere && (
          <button type="button" className={styles.plain} onClick={() => planner.start(task.id)}>
            <IconPlayerPlayFilled aria-hidden="true" size={16} />
            Focus on this
          </button>
        )}
        <button type="button" className={styles.plain} onClick={() => planner.toggleDone(task.id)}>
          <IconCheck aria-hidden="true" size={18} stroke={1.75} />
          {task.done ? "Not done" : "Done"}
        </button>
        <button
          type="button"
          className={styles.plain}
          onClick={() => planner.beginPlacing(task.id)}
        >
          {task.start === null ? (
            <IconCalendarPlus aria-hidden="true" size={18} stroke={1.75} />
          ) : (
            <IconRotateClockwise aria-hidden="true" size={18} stroke={1.75} />
          )}
          {task.start === null ? "Set on the ring" : "Move"}
        </button>
        {task.start !== null && (
          <button
            type="button"
            className={styles.plain}
            onClick={() => {
              planner.unschedule(task.id)
              planner.focusOn(task.id)
            }}
          >
            <IconArrowBarLeft aria-hidden="true" size={18} stroke={1.75} />
            Take off
          </button>
        )}
        <button type="button" className={styles.plain} onClick={() => tools.openForm(task.id)}>
          <IconPencil aria-hidden="true" size={18} stroke={1.75} />
          Edit
        </button>
        <button type="button" className={styles.plain} onClick={() => planner.remove(task.id)}>
          <IconTrash aria-hidden="true" size={18} stroke={1.75} />
          Remove
        </button>
      </div>
    </div>
  )
}
