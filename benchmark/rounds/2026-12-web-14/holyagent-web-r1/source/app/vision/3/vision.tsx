"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconArrowBackUp,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCircleDashed,
  IconClockPlus,
  IconMoon,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRestore,
  IconRotateClockwise2,
  IconTrash,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import Link from "next/link"
import { useLayoutEffect, useRef, useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { Countdown, FastClock, Hidden, PlacingBar } from "../../tide/controls"
import { TODAY } from "../../tide/data"
import { beginDrag, type DragSurface, type Hold, moveGhost } from "../../tide/drag"
import {
  type CategoryId,
  categoryName,
  clashWith,
  clock,
  DAY_END,
  duration,
  HOURS,
  type ScheduledTask,
  scheduled,
  span,
  type Task,
  waiting,
} from "../../tide/model"
import { type Feel, useArrival, useListFlip } from "../../tide/motion"
import {
  Tip,
  TideShell,
  useFocus,
  useLifted,
  useMinute,
  useSelected,
  useTaskActions,
  useTide,
  useTideStore,
} from "../../tide/tide"
import {
  angleOf,
  arc,
  CENTRE,
  dayArc,
  LABELS,
  NIGHT_DEGREES,
  RING,
  RING_WIDTH,
  shortestTurn,
  SIZE,
  timeAt,
  TRACK,
} from "./geometry"
import { Week } from "./week"

import s from "./vision.module.css"

const outfit = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-circle",
})

const FEEL: Feel = { duration: 480, easing: "cubic-bezier(0.45, 0, 0.2, 1)" }

type View = "day" | "week"
type List = "waiting" | "agenda" | "selected"

const mark = (category: CategoryId) => (
  <span className={s.badge} data-category={category} data-small="">
    <CategoryIcon category={category} size={15} />
  </span>
)

/** Turns the ring the short way round to the task that is selected, or being placed with keys. */
const useTurn = () => {
  const target = useTide((state) => {
    const { placing } = state
    const id = placing?.by === "keys" ? placing.id : state.selected
    const task = state.tasks.find((other) => other.id === id)
    const start = placing?.by === "keys" ? placing.start : (task?.start ?? null)
    return task === undefined || start === null ? null : -angleOf(start + task.minutes / 2)
  })
  const [turn, setTurn] = useState(target ?? 0)
  const step = target === null ? 0 : shortestTurn(turn, target)
  if (Math.abs(step) > 0.01) setTurn(turn + step)
  return turn
}

/** Something that rides on the ring at an angle and stays upright while the ring turns. */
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
  return (
    <g transform={`rotate(${angle.toFixed(3)}) translate(0 ${-radius})`}>
      <g className={s.upright} style={{ transform: `rotate(${-angle - turn}deg)` }}>
        {children}
      </g>
    </g>
  )
}

function TaskArc({
  task,
  turn,
  order,
  surface,
  onPeek,
}: {
  readonly task: ScheduledTask
  readonly turn: number
  readonly order: number
  readonly surface: DragSurface
  readonly onPeek: (id: string | null) => void
}) {
  const tide = useTideStore()
  const selected = useTide((state) => state.selected === task.id)
  const lifted = useLifted(task.id)
  const end = task.start + task.minutes
  return (
    // The agenda is the same list for keys and screen readers; the ring adds pointing at it.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <g
      className={s.arc}
      data-category={task.category}
      data-done={task.done ? "" : undefined}
      data-selected={selected ? "" : undefined}
      data-lifted={lifted ? "" : undefined}
      data-minutes={task.minutes}
      onPointerDown={(event) => beginDrag(event, task.id, tide, surface)}
      onPointerEnter={() => onPeek(task.id)}
      onPointerLeave={() => onPeek(null)}
      onClick={() => tide.select(task.id)}
    >
      <path
        key={`${task.start}-${task.minutes}`}
        className={s.arcBody}
        d={dayArc(RING, task.start, end)}
        pathLength="1"
        style={{ "--wait": `${order * 60}ms` }}
      />
      {selected ? (
        <path className={s.arcRim} d={dayArc(RING + RING_WIDTH / 2 + 8, task.start, end)} />
      ) : null}
      <Upright angle={angleOf((task.start + end) / 2)} radius={RING} turn={turn}>
        <g className={s.arcIcon}>
          <g transform="translate(-9 -9)">
            {task.done ? (
              <IconCheck size={18} stroke={2.25} />
            ) : (
              <CategoryIcon category={task.category} size={18} stroke={2} />
            )}
          </g>
        </g>
      </Upright>
    </g>
  )
}

/** Focused time on the thin track; the running stretch ends at the hand. */
function Sessions() {
  const sessions = useTide((state) => state.sessions)
  const tasks = useTide((state) => state.tasks)
  const now = useTide((state) => (state.timer?.running === true ? state.now : 0))
  return sessions.map((session) => (
    <path
      key={`${session.taskId}-${session.from}`}
      className={s.session}
      data-category={tasks.find((task) => task.id === session.taskId)?.category}
      d={dayArc(TRACK, session.from / 60, (session.to ?? now) / 60, 0)}
    />
  ))
}

/** The present moment: one white tick, which grows into the hand while the timer runs. */
function Hand() {
  const now = useTide((state) => state.now)
  const running = useTide((state) => state.timer?.running === true)
  return (
    <g
      className={s.hand}
      data-running={running ? "" : undefined}
      style={{ transform: `rotate(${angleOf(now / 60)}deg)` }}
    >
      <line className={s.sweep} y1={-192} y2={-(RING - RING_WIDTH / 2)} />
      <line className={s.tick} y1={-(TRACK - 6)} y2={-(RING + RING_WIDTH / 2 + 4)} />
    </g>
  )
}

function Preview() {
  const placing = useTide((state) => state.placing)
  const tasks = useTide((state) => state.tasks)
  const task = tasks.find((other) => other.id === placing?.id)
  if (task === undefined || placing === null || placing.start === null) return null
  const clash = clashWith(tasks, task.id, placing.start, task.minutes)
  return (
    <path
      className={s.preview}
      data-clash={clash === undefined ? undefined : ""}
      d={dayArc(RING, placing.start, placing.start + task.minutes)}
    />
  )
}

/** The middle of the ring: one large figure that says what is happening. */
function Readout({ peek }: { readonly peek: string | null }) {
  const actions = useTaskActions()
  const { task, status, left } = useFocus()
  const minute = useMinute()
  const placing = useTide((state) => state.placing)
  const tasks = useTide((state) => state.tasks)
  const carried = tasks.find((other) => other.id === placing?.id)
  const peeked = placing === null ? tasks.find((other) => other.id === peek) : undefined

  if (carried !== undefined && placing !== null) {
    const clash =
      placing.start === null
        ? undefined
        : clashWith(tasks, carried.id, placing.start, carried.minutes)
    return (
      <div className={s.readout}>
        <p className={s.above}>{clash === undefined ? "Would start at" : "No room at"}</p>
        <p className={s.figure} data-clash={clash === undefined ? undefined : ""}>
          {placing.start === null ? "--:--" : clock(placing.start)}
        </p>
        <p className={s.below}>
          {placing.start === null
            ? placing.shelf
              ? `Let go to unschedule ${carried.title}`
              : `Take ${carried.title} to the ring`
            : clash === undefined
              ? `${carried.title}, until ${clock(placing.start + carried.minutes)}`
              : `It overlaps ${clash.title}, ${span(clash.start, clash.minutes)}`}
        </p>
      </div>
    )
  }
  return (
    <div className={s.readout}>
      <p className={s.above}>
        {peeked === undefined
          ? `Now ${clock(minute)}`
          : peeked.start === null
            ? ""
            : span(peeked.start, peeked.minutes)}
      </p>
      {task === undefined ? (
        <p className={s.figure}>{clock(minute)}</p>
      ) : (
        <Countdown seconds={left} className={s.figure} />
      )}
      <p className={s.below}>
        {peeked !== undefined
          ? peeked.title
          : task === undefined
            ? "Choose a task to focus on"
            : `${left < 0 ? "over on" : "left on"} ${task.title}`}
      </p>
      {task === undefined ? null : (
        <div className={s.controls}>
          <button
            type="button"
            className={s.primary}
            data-start=""
            onClick={() => actions.toggleFocus(task.id)}
          >
            {status === "running" ? (
              <IconPlayerPause size={20} stroke={1.75} aria-hidden="true" />
            ) : (
              <IconPlayerPlay size={20} stroke={1.75} aria-hidden="true" />
            )}
            {status === "running" ? "Pause" : status === "paused" ? "Resume" : "Start focus"}
          </button>
          {status === "idle" ? null : (
            <button type="button" className={s.secondary} onClick={actions.stop}>
              <IconPlayerStop size={20} stroke={1.75} aria-hidden="true" />
              Stop
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function Dial({
  surface,
  dialRef,
  turn,
}: {
  readonly surface: DragSurface
  readonly dialRef: React.RefObject<SVGSVGElement | null>
  readonly turn: number
}) {
  const tasks = scheduled(useTide((state) => state.tasks))
  const placing = useTide((state) => state.placing)
  const [peek, setPeek] = useState<string | null>(null)
  return (
    <section
      className={s.dial}
      aria-labelledby="dial-title"
      data-placing={placing?.by}
      data-over={placing !== null && placing.start !== null ? "" : undefined}
    >
      <h2 id="dial-title">
        <Hidden>The day on the ring</Hidden>
      </h2>
      <svg ref={dialRef} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true" className={s.clock}>
        <g transform={`translate(${CENTRE} ${CENTRE})`}>
          <g className={s.turning} style={{ transform: `rotate(${turn}deg)` }}>
            <path
              className={s.ring}
              d={arc(RING, NIGHT_DEGREES / 2, 360 - NIGHT_DEGREES / 2)}
              strokeWidth={RING_WIDTH}
            />
            <path className={s.track} d={arc(TRACK, NIGHT_DEGREES / 2, 360 - NIGHT_DEGREES / 2)} />
            <Upright angle={0} radius={RING} turn={turn}>
              <g className={s.moon} transform="translate(-10 -10)">
                <IconMoon size={20} stroke={1.5} />
              </g>
            </Upright>
            {[...HOURS, DAY_END / 60].map((hour) => (
              <g key={hour} data-minor={hour % 3 === 0 ? undefined : ""} className={s.hour}>
                <line
                  y1={-(RING - RING_WIDTH / 2)}
                  y2={-(RING - RING_WIDTH / 2 + 8)}
                  transform={`rotate(${angleOf(hour * 60)})`}
                />
                <Upright angle={angleOf(hour * 60)} radius={LABELS} turn={turn}>
                  <text textAnchor="middle" dominantBaseline="central">
                    {String(hour).padStart(2, "0")}
                  </text>
                </Upright>
              </g>
            ))}
            {tasks.map((task, index) => (
              <TaskArc
                key={task.id}
                task={task}
                turn={turn}
                order={index}
                surface={surface}
                onPeek={setPeek}
              />
            ))}
            <Sessions />
            <Preview />
            <Hand />
          </g>
        </g>
      </svg>
      <Readout peek={peek} />
      <PlacingBar
        className={s.placing}
        earlier={<IconChevronLeft size={20} aria-hidden="true" />}
        later={<IconChevronRight size={20} aria-hidden="true" />}
      />
    </section>
  )
}

function WaitingRow({ task, surface }: { readonly task: Task; readonly surface: DragSurface }) {
  const tide = useTideStore()
  const actions = useTaskActions()
  const ref = useRef<HTMLLIElement>(null)
  const selected = useTide((state) => state.selected === task.id)
  const lifted = useLifted(task.id)
  useArrival(ref, task.id, null, FEEL)
  return (
    <li
      ref={ref}
      className={s.row}
      data-category={task.category}
      data-flip={task.id}
      data-task={task.id}
      data-lifted={lifted ? "" : undefined}
      data-selected={selected ? "" : undefined}
      onPointerDown={(event) => beginDrag(event, task.id, tide, surface)}
    >
      <button
        type="button"
        className={s.rowMain}
        data-task-button={task.id}
        aria-pressed={selected}
        onClick={() => tide.select(task.id)}
      >
        <span className={s.badge} data-done={task.done ? "" : undefined}>
          {task.done ? (
            <IconCheck size={18} stroke={2} aria-hidden="true" />
          ) : (
            <CategoryIcon category={task.category} />
          )}
        </span>
        <span className={s.taskName}>{task.title}</span>
        <span className={s.faint}>
          <Hidden>, {categoryName(task.category)}, </Hidden>
          {duration(task.minutes)}
          <Hidden>{task.done ? ", done" : ""}</Hidden>
        </span>
      </button>
      <Tip label="Set on the ring">
        <button
          type="button"
          className={s.iconButton}
          data-no-drag=""
          aria-label={`Set ${task.title} on the ring`}
          onClick={() => actions.beginPlacing(task.id)}
        >
          <IconClockPlus size={20} stroke={1.75} aria-hidden="true" />
        </button>
      </Tip>
    </li>
  )
}

function Waiting({ surface }: { readonly surface: DragSurface }) {
  const tide = useTideStore()
  const tasks = waiting(useTide((state) => state.tasks))
  const over = useTide((state) => state.placing?.shelf === true)
  const listRef = useRef<HTMLUListElement>(null)
  useListFlip(listRef, tasks.map((task) => task.id).join(), FEEL)
  return (
    <section
      className={s.panel}
      data-list="waiting"
      data-shelf=""
      data-over={over ? "" : undefined}
      aria-labelledby="waiting-title"
    >
      <div className={s.panelHead}>
        <h2 id="waiting-title">Unscheduled</h2>
        <button type="button" className={s.secondary} onClick={() => tide.openEditor(null)}>
          <IconPlus size={18} stroke={1.75} aria-hidden="true" />
          Add task
        </button>
      </div>
      {tasks.length === 0 ? (
        <p className={s.empty}>Every task has its hour. Drag one back here to free it.</p>
      ) : (
        <ul ref={listRef} className={s.rows}>
          {tasks.map((task) => (
            <WaitingRow key={task.id} task={task} surface={surface} />
          ))}
        </ul>
      )}
      <FastClock className={s.fast} />
    </section>
  )
}

function Agenda() {
  const tide = useTideStore()
  const tasks = scheduled(useTide((state) => state.tasks))
  const selected = useTide((state) => state.selected)
  const minute = useMinute()
  return (
    <section className={s.panel} data-list="agenda" aria-labelledby="agenda-title">
      <div className={s.panelHead}>
        <h2 id="agenda-title">Agenda</h2>
        <p className={s.faint}>
          {tasks.filter((task) => task.done).length} of {tasks.length} done
        </p>
      </div>
      <ol className={s.rows}>
        {tasks.map((task) => (
          <li
            key={task.id}
            className={s.row}
            data-category={task.category}
            data-task={task.id}
            data-selected={selected === task.id ? "" : undefined}
            data-past={task.start + task.minutes <= minute ? "" : undefined}
          >
            <button
              type="button"
              className={s.rowMain}
              data-task-button={task.id}
              aria-pressed={selected === task.id}
              onClick={() => tide.select(task.id)}
            >
              <span className={s.badge} data-done={task.done ? "" : undefined}>
                {task.done ? (
                  <IconCheck size={18} stroke={2} aria-hidden="true" />
                ) : (
                  <CategoryIcon category={task.category} />
                )}
              </span>
              <span className={s.taskName}>{task.title}</span>
              <span className={s.faint}>
                <Hidden>, {categoryName(task.category)}, </Hidden>
                {clock(task.start)}
                <Hidden>
                  {" "}
                  to {clock(task.start + task.minutes)}
                  {task.done ? ", done" : ""}
                </Hidden>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Details() {
  const actions = useTaskActions()
  const task = useSelected()
  const focused = useTide((state) => (task === undefined ? 0 : (state.focus[task.id] ?? 0)))
  const other = useTide(
    (state) =>
      state.timer !== null && state.selected !== null && state.timer.taskId !== state.selected,
  )
  if (task === undefined)
    return (
      <section className={s.panel} data-list="selected" aria-label="Selected task">
        <p className={s.empty}>Choose a task to see its details.</p>
      </section>
    )
  const planned = task.start !== null
  const list = [
    {
      label: task.done ? "Reopen" : "Done",
      icon: task.done ? IconRestore : IconCheck,
      run: () => actions.complete(task),
    },
    {
      label: planned ? "Move" : "Place",
      icon: planned ? IconRotateClockwise2 : IconClockPlus,
      run: () => actions.beginPlacing(task.id),
    },
    ...(planned
      ? [{ label: "Take off", icon: IconArrowBackUp, run: () => actions.shelve(task.id) }]
      : []),
    { label: "Edit", icon: IconPencil, run: () => actions.edit(task.id) },
    { label: "Remove", icon: IconTrash, run: () => actions.remove(task.id) },
  ]
  return (
    <section
      className={s.panel}
      data-list="selected"
      data-category={task.category}
      aria-labelledby="selected-title"
    >
      <h2 id="selected-title" className={s.selectedTitle}>
        {task.title}
      </h2>
      <p className={s.selectedMeta}>
        {task.start === null ? "Not on the ring yet" : span(task.start, task.minutes)},{" "}
        {categoryName(task.category).toLowerCase()}
        <br />
        {duration(focused / 60)} focused of {duration(task.minutes)}
      </p>
      {other ? (
        <button type="button" className={s.secondary} onClick={() => actions.toggleFocus(task.id)}>
          <IconPlayerPlay size={18} stroke={1.75} aria-hidden="true" />
          Focus on this instead
        </button>
      ) : null}
      <div className={s.actions}>
        {list.map(({ label, icon: Icon, run }) => (
          <button key={label} type="button" className={s.act} onClick={run}>
            <Icon size={20} stroke={1.75} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
    </section>
  )
}

function Ghost() {
  const placing = useTide((state) => state.placing)
  const task = useTide((state) => state.tasks.find((other) => other.id === state.placing?.id))
  useLayoutEffect(() => moveGhost())
  if (task === undefined || placing?.by !== "pointer") return null
  return (
    <div className={s.ghost} data-category={task.category} data-ghost="" aria-hidden="true">
      <span className={s.badge}>
        <CategoryIcon category={task.category} />
      </span>
      {task.title}
    </div>
  )
}

const isView = (value: string | undefined): value is View => value === "day" || value === "week"
const isList = (value: string | undefined): value is List =>
  value === "waiting" || value === "agenda" || value === "selected"

function Day() {
  const tide = useTideStore()
  const [list, setList] = useState<List>("waiting")
  const dialRef = useRef<SVGSVGElement>(null)
  const turn = useTurn()
  const surface: DragSurface = {
    // The copy trails the pointer, so it never covers the arc it is about to become.
    grip: { x: -14, y: -14 },
    locate: ({ x, y }: Hold) => {
      const box = dialRef.current?.getBoundingClientRect()
      const { placing, tasks } = tide.get()
      const length = tasks.find((task) => task.id === placing?.id)?.minutes ?? 0
      if (box === undefined) return null
      const scale = SIZE / box.width
      const dx = (x - box.left - box.width / 2) * scale
      const dy = (y - box.top - box.height / 2) * scale
      const far = Math.hypot(dx, dy)
      if (far < 150 || far > CENTRE + 30) return null
      const time = timeAt(dx, dy, turn)
      return time === null ? null : time - length / 2
    },
  }
  return (
    <div className={s.day} data-list={list}>
      <Waiting surface={surface} />
      <Dial surface={surface} dialRef={dialRef} turn={turn} />
      <ToggleGroup
        className={s.lists}
        aria-label="List under the ring"
        value={[list]}
        onValueChange={([value]) => isList(value) && setList(value)}
      >
        <Toggle value="waiting" className={s.toggle}>
          Unscheduled
        </Toggle>
        <Toggle value="agenda" className={s.toggle}>
          Agenda
        </Toggle>
        <Toggle value="selected" className={s.toggle}>
          Selected
        </Toggle>
      </ToggleGroup>
      <div className={s.side}>
        <Agenda />
        <Details />
      </div>
    </div>
  )
}

function Page() {
  const [view, setView] = useState<View>("day")
  return (
    <main className={s.page}>
      <header className={s.header}>
        <h1>
          {TODAY.weekday} {TODAY.day} {TODAY.month}
        </h1>
        <ToggleGroup
          className={s.views}
          aria-label="View"
          value={[view]}
          onValueChange={([value]) => isView(value) && setView(value)}
        >
          <Toggle value="day" className={s.toggle}>
            <IconRotateClockwise2 size={18} stroke={1.75} aria-hidden="true" />
            Day
          </Toggle>
          <Toggle value="week" className={s.toggle}>
            <IconCircleDashed size={18} stroke={1.75} aria-hidden="true" />
            Week
          </Toggle>
        </ToggleGroup>
        <Link href="/" prefetch={false} className={s.brand}>
          Tide
        </Link>
      </header>
      {view === "day" ? <Day /> : <Week />}
      <Ghost />
    </main>
  )
}

/** Brief 3, Nocturne: the day as a clock face at night. */
export function NocturneVision() {
  return (
    <TideShell className={`${s.root} ${outfit.variable}`} mark={mark}>
      <Page />
    </TideShell>
  )
}
