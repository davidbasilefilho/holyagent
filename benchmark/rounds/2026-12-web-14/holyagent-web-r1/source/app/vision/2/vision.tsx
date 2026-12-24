"use client"

import { Progress } from "@base-ui/react/progress"
import { Toolbar } from "@base-ui/react/toolbar"
import {
  IconArrowsMoveHorizontal,
  IconCalendarPlus,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconInbox,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRestore,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import { type MouseEvent, useEffect, useLayoutEffect, useRef } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { Countdown, FastClock, Hidden, PlacingBar } from "../../tide/controls"
import { TODAY } from "../../tide/data"
import { beginDrag, type DragSurface, type Hold, moveGhost } from "../../tide/drag"
import {
  atPercent,
  type CategoryId,
  categoryName,
  clashWith,
  clock,
  DAY_END,
  DAY_START,
  dayShare,
  duration,
  HOURS,
  lengthPercent,
  type ScheduledTask,
  scheduled,
  share,
  span,
  type Task,
  totals,
  waiting,
} from "../../tide/model"
import { type Feel, jumpTo, prefersStill, reveal, useArrival, useListFlip } from "../../tide/motion"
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
import { fraunces, sourceSans } from "./fonts"
import { WeekSheet } from "./week-sheet"

import s from "./vision.module.css"

/** Things float into place and settle, without a bounce. */
const FEEL: Feel = { duration: 620, easing: "cubic-bezier(0.22, 0.8, 0.24, 1)" }

const mark = (category: CategoryId) => <CategoryIcon category={category} />

function Chip({ task, surface }: { readonly task: Task; readonly surface: DragSurface }) {
  const tide = useTideStore()
  const actions = useTaskActions()
  const ref = useRef<HTMLLIElement>(null)
  const selected = useTide((state) => state.selected === task.id)
  const lifted = useLifted(task.id)
  useArrival(ref, task.id, null, FEEL)
  return (
    <li
      ref={ref}
      className={s.chip}
      data-category={task.category}
      data-flip={task.id}
      data-task={task.id}
      data-lifted={lifted ? "" : undefined}
      data-selected={selected ? "" : undefined}
      onPointerDown={(event) => beginDrag(event, task.id, tide, surface)}
    >
      <button
        type="button"
        className={s.chipMain}
        data-task-button={task.id}
        aria-pressed={selected}
        onClick={() => tide.select(task.id)}
      >
        {task.done ? (
          <IconCheck size={18} stroke={2.25} aria-hidden="true" />
        ) : (
          <CategoryIcon category={task.category} />
        )}
        <span className={s.chipName}>
          {task.title}
          <Hidden>
            , {categoryName(task.category)}
            {task.done ? ", done" : ""},{" "}
          </Hidden>
        </span>
        <span className={s.quiet}>{duration(task.minutes)}</span>
      </button>
      <Tip label="Plan on the river">
        <button
          type="button"
          className={s.chipPlan}
          data-no-drag=""
          aria-label={`Plan ${task.title} on the river`}
          onClick={() => actions.beginPlacing(task.id)}
        >
          <IconCalendarPlus size={18} stroke={1.75} aria-hidden="true" />
        </button>
      </Tip>
    </li>
  )
}

function Shelf({ surface }: { readonly surface: DragSurface }) {
  const tide = useTideStore()
  const tasks = waiting(useTide((state) => state.tasks))
  const over = useTide((state) => state.placing?.shelf === true)
  const listRef = useRef<HTMLUListElement>(null)
  useListFlip(listRef, tasks.map((task) => task.id).join(), FEEL)
  return (
    <section
      className={s.shelf}
      data-shelf=""
      data-over={over ? "" : undefined}
      aria-labelledby="shelf-title"
    >
      <div className={s.head}>
        <h2 id="shelf-title">On the bank</h2>
        <button type="button" className={s.button} onClick={() => tide.openEditor(null)}>
          <IconPlus size={20} stroke={1.75} aria-hidden="true" />
          Add a task
        </button>
      </div>
      {tasks.length === 0 ? (
        <p className={s.quiet}>Everything is afloat. Drag a task here to take it off the river.</p>
      ) : (
        <ul ref={listRef} className={s.chips}>
          {tasks.map((task) => (
            <Chip key={task.id} task={task} surface={surface} />
          ))}
        </ul>
      )}
    </section>
  )
}

function Block({ task, surface }: { readonly task: ScheduledTask; readonly surface: DragSurface }) {
  const tide = useTideStore()
  const ref = useRef<HTMLLIElement>(null)
  const selected = useTide((state) => state.selected === task.id)
  const lifted = useLifted(task.id)
  const running = useTide((state) => state.timer?.taskId === task.id && state.timer.running)
  const ratio = useTide((state) => share(task, state.focus[task.id] ?? 0))
  useArrival(ref, task.id, task.start, FEEL)
  return (
    <li
      ref={ref}
      className={s.slot}
      style={{ left: atPercent(task.start), width: lengthPercent(task.minutes) }}
      data-task={task.id}
      data-lifted={lifted ? "" : undefined}
    >
      {/* Its label is the text inside, which sits deeper than the rule looks. */}
      {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label */}
      <button
        type="button"
        className={s.block}
        data-category={task.category}
        data-small={task.minutes < 30 ? "" : undefined}
        data-done={task.done ? "" : undefined}
        data-running={running ? "" : undefined}
        data-task-button={task.id}
        aria-pressed={selected}
        onPointerDown={(event) => beginDrag(event, task.id, tide, surface)}
        onClick={() => tide.select(task.id)}
      >
        <span className={s.hull} style={{ "--drift": `${-(task.start % 7)}s` }}>
          <span className={s.hullWater} style={{ transform: `scaleX(${ratio})` }} />
          <span className={s.hullText}>
            {task.done ? (
              <IconCheck size={18} stroke={2.25} aria-hidden="true" />
            ) : (
              <CategoryIcon category={task.category} />
            )}
            <span className={s.hullName}>{task.title}</span>
            <span className={s.hullTime}>
              <Hidden>{categoryName(task.category)}, </Hidden>
              {span(task.start, task.minutes)}
              <Hidden>{task.done ? ", done" : ""}</Hidden>
            </span>
          </span>
        </span>
      </button>
    </li>
  )
}

/** Where the day has been focused, the water is deeper. */
function DeepWater() {
  const sessions = useTide((state) => state.sessions)
  const now = useTide((state) => (state.timer?.running === true ? state.now : 0))
  return sessions.map((session) => {
    const from = session.from / 60
    const to = (session.to ?? now) / 60
    return (
      <span
        key={`${session.taskId}-${session.from}`}
        className={s.deep}
        aria-hidden="true"
        style={{ left: atPercent(from), width: lengthPercent(to - from) }}
      />
    )
  })
}

function Buoy() {
  const minute = useMinute()
  return (
    <div className={s.buoy} style={{ left: atPercent(minute) }}>
      <span>
        <Hidden>Now </Hidden>
        {clock(minute)}
      </span>
    </div>
  )
}

function Preview() {
  const placing = useTide((state) => state.placing)
  const tasks = useTide((state) => state.tasks)
  const task = tasks.find((other) => other.id === placing?.id)
  if (task === undefined || placing === null || placing.start === null) return null
  const clash = clashWith(tasks, task.id, placing.start, task.minutes)
  const short = task.minutes < 45
  const text =
    clash === undefined
      ? short
        ? clock(placing.start)
        : span(placing.start, task.minutes)
      : short
        ? "Taken"
        : `Over ${clash.title}`
  return (
    <div
      className={s.preview}
      data-by={placing.by}
      data-clash={clash === undefined ? undefined : ""}
      aria-hidden="true"
      style={{ left: atPercent(placing.start), width: lengthPercent(task.minutes) }}
    >
      <span>{text}</span>
    </div>
  )
}

/** The actions of the selected task, in a strip of the river kept free for them. */
function ActionRow() {
  const actions = useTaskActions()
  const task = useSelected()
  const placing = useTide((state) => state.placing?.by === "keys")
  const running = useTide((state) => state.timer?.taskId === state.selected && state.timer?.running)
  if (task === undefined || placing) return null
  const planned = task.start !== null
  const list = [
    {
      label: running === true ? "Pause" : "Focus",
      icon: running === true ? IconPlayerPause : IconPlayerPlay,
      run: () => actions.toggleFocus(task.id),
    },
    {
      label: task.done ? "Reopen" : "Done",
      icon: task.done ? IconRestore : IconCheck,
      run: () => actions.complete(task),
    },
    {
      label: planned ? "Move" : "Plan",
      icon: planned ? IconArrowsMoveHorizontal : IconCalendarPlus,
      run: () => actions.beginPlacing(task.id),
    },
    ...(planned ? [{ label: "To bank", icon: IconInbox, run: () => actions.shelve(task.id) }] : []),
    { label: "Edit", icon: IconPencil, run: () => actions.edit(task.id) },
    { label: "Remove", icon: IconTrash, run: () => actions.remove(task.id) },
  ]
  return (
    <Toolbar.Root key={task.id} className={s.actions} aria-label={`Actions for ${task.title}`}>
      <span className={s.actionsName}>{task.title}</span>
      {list.map(({ label, icon: Icon, run }) => (
        <Toolbar.Button key={label} className={s.act} onClick={run}>
          <Icon size={18} stroke={1.75} aria-hidden="true" />
          <span>{label}</span>
        </Toolbar.Button>
      ))}
    </Toolbar.Root>
  )
}

function River({
  surface,
  scrollRef,
  trackRef,
}: {
  readonly surface: DragSurface
  readonly scrollRef: React.RefObject<HTMLDivElement | null>
  readonly trackRef: React.RefObject<HTMLOListElement | null>
}) {
  const tide = useTideStore()
  const tasks = scheduled(useTide((state) => state.tasks))
  const placing = useTide((state) => state.placing)
  const length = useTide(
    (state) => state.tasks.find((task) => task.id === state.placing?.id)?.minutes ?? 0,
  )
  const start = placing?.by === "keys" ? placing.start : null

  useLayoutEffect(() => {
    jumpTo(scrollRef.current, dayShare(tide.get().now / 60), "instant", "x")
  }, [scrollRef, tide])
  useEffect(() => {
    if (start !== null) reveal(scrollRef.current, dayShare(start), dayShare(start + length), "x")
  }, [scrollRef, start, length])

  const drift = (direction: 1 | -1) =>
    scrollRef.current?.scrollBy({
      left: direction * scrollRef.current.clientWidth * 0.6,
      behavior: prefersStill() ? "instant" : "smooth",
    })
  const pick = (event: MouseEvent<HTMLElement>) => {
    const track = trackRef.current
    if (placing?.by !== "keys" || track === null) return
    const box = track.getBoundingClientRect()
    const raw = DAY_START + ((event.clientX - box.left) / box.width) * (DAY_END - DAY_START)
    tide.movePlacing(raw - length / 2)
  }

  return (
    <section className={s.river} aria-labelledby="river-title">
      <div className={s.riverHead}>
        <h2 id="river-title">Today</h2>
        <div className={s.pager}>
          <button type="button" className={s.button} onClick={() => drift(-1)}>
            <IconChevronLeft size={20} stroke={1.75} aria-hidden="true" />
            Earlier
          </button>
          <button
            type="button"
            className={s.button}
            onClick={() => jumpTo(scrollRef.current, dayShare(tide.get().now / 60), "smooth", "x")}
          >
            Now
          </button>
          <button type="button" className={s.button} onClick={() => drift(1)}>
            Later
            <IconChevronRight size={20} stroke={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className={s.band}>
        <div className={s.water} aria-hidden="true">
          <span className={s.wave} data-depth="far" />
        </div>
        <div ref={scrollRef} className={s.scroll}>
          {/* Pressing the river while placing is a shortcut; the placing bar does the same. */}
          {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
          <ol ref={trackRef} className={s.track} onClick={pick}>
            <li className={s.bed} aria-hidden="true">
              {HOURS.map((hour) => (
                <span key={hour} className={s.hour}>
                  {clock(hour * 60)}
                </span>
              ))}
              <DeepWater />
            </li>
            {tasks.map((task) => (
              <Block key={task.id} task={task} surface={surface} />
            ))}
            <li className={s.over}>
              <Preview />
              <Buoy />
            </li>
          </ol>
        </div>
        <div className={s.water} data-front="" aria-hidden="true">
          <span className={s.wave} />
        </div>
        <div className={s.strip}>
          <ActionRow />
          <PlacingBar
            earlier={<IconChevronLeft size={20} aria-hidden="true" />}
            later={<IconChevronRight size={20} aria-hidden="true" />}
          />
        </div>
      </div>
    </section>
  )
}

function FocusCard() {
  const actions = useTaskActions()
  const { task, status, left, ratio } = useFocus()
  return (
    <section
      className={s.focus}
      aria-labelledby="focus-title"
      data-status={status}
      style={{ "--level": ratio }}
    >
      <div className={s.fill} aria-hidden="true">
        <span className={s.fillEdge} />
      </div>
      <div className={s.focusText}>
        <h2 id="focus-title" className={s.focusTitle}>
          {task?.title ?? "Nothing chosen yet"}
        </h2>
        <p className={s.focusSpan}>
          {task === undefined
            ? "Choose a task on the river or the bank to focus on it."
            : `${
                task.start === null ? "Not on the river yet" : span(task.start, task.minutes)
              }, ${status === "running" ? "tide rising" : status === "paused" ? "paused" : duration(task.minutes)}`}
        </p>
      </div>
      <Countdown seconds={left} className={s.timer} />
      {task === undefined ? null : (
        <div className={s.focusControls}>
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
            {status === "running" ? "Pause" : status === "paused" ? "Go on" : "Start focus"}
          </button>
          {status === "idle" ? null : (
            <button type="button" className={s.button} onClick={actions.stop}>
              <IconPlayerStop size={20} stroke={1.75} aria-hidden="true" />
              Stop
            </button>
          )}
          <FastClock className={s.fast} />
        </div>
      )}
    </section>
  )
}

function DayLine() {
  const tasks = useTide((state) => state.tasks)
  const day = totals(
    tasks,
    useTide((state) => state.focus),
  )
  return (
    <Progress.Root
      className={s.dayLine}
      value={Math.min(day.focused, day.planned)}
      max={Math.max(1, day.planned)}
      getAriaValueText={() => `${duration(day.focused)} of ${duration(day.planned)}`}
    >
      <Progress.Track className={s.dayTrack}>
        <Progress.Indicator className={s.dayFill} />
      </Progress.Track>
      <Progress.Label className={s.quiet}>
        {duration(day.focused)} focused of {duration(day.planned)} planned, {day.done} of{" "}
        {day.count} tasks done
      </Progress.Label>
    </Progress.Root>
  )
}

function Ghost({ hour }: { readonly hour: () => number }) {
  const placing = useTide((state) => state.placing)
  const task = useTide((state) => state.tasks.find((other) => other.id === state.placing?.id))
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (ref.current !== null && task !== undefined)
      ref.current.style.width = `${(hour() * task.minutes) / 60 - 4}px`
    moveGhost()
  })
  if (task === undefined || placing?.by !== "pointer") return null
  return (
    <div
      ref={ref}
      className={s.ghost}
      data-category={task.category}
      data-small={task.minutes < 30 ? "" : undefined}
      data-ghost=""
      aria-hidden="true"
    >
      <span className={s.hullText}>
        <CategoryIcon category={task.category} />
        <span className={s.hullName}>{task.title}</span>
      </span>
    </div>
  )
}

function Page() {
  const scrollRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLOListElement>(null)
  const surface: DragSurface = {
    axis: "x",
    grip: { x: 28, y: 32 },
    scroller: () => scrollRef.current,
    locate: ({ x, y, grabX }: Hold) => {
      const area = scrollRef.current?.getBoundingClientRect()
      const track = trackRef.current?.getBoundingClientRect()
      if (area === undefined || track === undefined) return null
      if (y < area.top || y > area.bottom || x < area.left || x > area.right) return null
      return DAY_START + ((x - grabX - track.left) / track.width) * (DAY_END - DAY_START)
    },
  }
  return (
    <main className={s.page}>
      <header className={s.header}>
        <h1 className={s.date}>
          {TODAY.weekday} {TODAY.day} {TODAY.month}
        </h1>
        <div className={s.headerActions}>
          <Link href="/" prefetch={false} className={s.brand}>
            Tide
          </Link>
          <WeekSheet />
        </div>
        <DayLine />
      </header>
      <River surface={surface} scrollRef={scrollRef} trackRef={trackRef} />
      <div className={s.lower}>
        <Shelf surface={surface} />
        <FocusCard />
      </div>
      <Ghost hour={() => (trackRef.current?.offsetWidth ?? 0) / HOURS.length} />
    </main>
  )
}

/** Brief 2, Tide coming in: the day as a river. */
export function RiverVision() {
  return (
    <TideShell className={`${s.root} ${fraunces.variable} ${sourceSans.variable}`} mark={mark}>
      <Page />
    </TideShell>
  )
}
