"use client"

import { Dialog } from "@base-ui/react/dialog"
import {
  IconBriefcase2,
  IconCalendarWeek,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconFeather,
  IconHeartbeat,
  IconHome,
  IconMinus,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRipple,
  IconUsers,
  IconX,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import { useEffect, useRef, useState } from "react"

import { actionsFor } from "../../lib/actions"
import { useDrag, useShift } from "../../lib/drag"
import {
  clockTime,
  countdown,
  duration,
  progressOf,
  remainingSeconds,
  spokenDuration,
  timeSpan,
} from "../../lib/format"
import {
  type CategoryId,
  categoryName,
  DAY_END,
  DAY_START,
  landing,
  type ScheduledTask,
  type Task,
} from "../../lib/model"
import { PlaceSlider, type Placing, usePlacing } from "../../lib/placing"
import { focusSoon, type Planner, usePlanner } from "../../lib/planner"
import { type Editing, TaskDialog } from "../../lib/task-dialog"
import { Announcer, Hidden, IconButton, usePortal, useView, VisionRoot } from "../../lib/ui"
import { type Week, weekOf } from "../../lib/week"

import styles from "./vision.module.css"

const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-soft-normal.woff2",
  weight: "100 900",
  variable: "--serif",
  fallback: ["Georgia", "serif"],
})
const sans = localFont({
  src: "../../../node_modules/@fontsource-variable/nunito-sans/files/nunito-sans-latin-wght-normal.woff2",
  weight: "200 1000",
  variable: "--humanist",
  fallback: ["Segoe UI", "sans-serif"],
})

const SETTLE = { duration: 620, easing: "cubic-bezier(0.22, 0.8, 0.24, 1)" }
const DAY = DAY_END - DAY_START
const HOURS = Array.from({ length: DAY / 60 + 1 }, (_, index) => index)
/** How far a press on earlier or later moves the river, in minutes. */
const PAGE = 120

const share = (minutes: number) => `${(minutes / DAY) * 100}%`
const slot = (start: number, minutes: number) => ({
  left: share(start - DAY_START),
  width: share(minutes),
})

const ICONS: Readonly<Record<CategoryId, typeof IconFeather>> = {
  deep: IconFeather,
  admin: IconBriefcase2,
  people: IconUsers,
  health: IconHeartbeat,
  home: IconHome,
}

const Mark = ({
  category,
  size = 18,
}: {
  readonly category: CategoryId
  readonly size?: number
}) => {
  const Icon = ICONS[category]
  return <Icon aria-hidden="true" size={size} stroke={1.6} />
}

/** A strip of waves twice as wide as its place, so it can drift without a seam. */
const Waves = ({ className }: { readonly className?: string | undefined }) => (
  <svg className={className} viewBox="0 0 1600 24" preserveAspectRatio="none" aria-hidden="true">
    <path
      d={`M0 12 ${Array.from({ length: 16 }, () => "q25 -13 50 0 t50 0").join(" ")} V24 H0 Z`}
    />
  </svg>
)

export const Vision = () => (
  <VisionRoot className={`${styles.root} ${serif.variable} ${sans.variable}`}>
    {(now) => <River now={now} />}
  </VisionRoot>
)

const River = ({ now }: { readonly now: number }) => {
  const planner = usePlanner(now)
  const placing = usePlacing(planner)
  const [view, setView] = useView(["day", "week"], "day")
  const [editing, setEditing] = useState<Editing | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const water = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)

  const { dragging, ghostRef, lift } = useDrag({
    settle: SETTLE,
    scroller: () => scroller.current,
    resolve: (id, point, grab, from) => {
      const task = planner.find(id)
      const band = water.current?.getBoundingClientRect()
      const frame = scroller.current?.getBoundingClientRect()
      const bank = shelf.current?.getBoundingClientRect()
      if (task === undefined || band === undefined || frame === undefined) return null
      const { x, y } = point
      if (y >= frame.top - 16 && y <= frame.bottom + 8 && x >= frame.left && x <= frame.right) {
        const left = x - (from === "slot" ? grab.x : 16)
        const wanted = DAY_START + ((left - band.left) / band.width) * DAY
        return { kind: "slot", ...landing(planner.tasks, task, wanted) }
      }
      const isBank =
        bank !== undefined && x >= bank.left && x <= bank.right && y >= bank.top && y <= bank.bottom
      return isBank ? { kind: "list" } : null
    },
    onDrop: (id, target) => {
      if (target.kind === "list") planner.unschedule(id)
      else if (target.valid) planner.schedule(id, target.start)
      else planner.refuse(id, target.start)
    },
  })

  const showNow = (behavior: ScrollBehavior) => {
    const frame = scroller.current
    const band = water.current
    if (frame === null || band === null) return
    const at = (Math.max(DAY_START, planner.minute) - DAY_START) / DAY
    const room = frame.clientWidth < 600 ? 0.2 : 0.28
    frame.scrollTo({ left: at * band.offsetWidth - frame.clientWidth * room, behavior })
  }
  const first = useRef(showNow)
  useEffect(() => first.current("instant"), [])
  const flow = (minutes: number) =>
    scroller.current?.scrollBy({
      left: (minutes / DAY) * (water.current?.offsetWidth ?? 0),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    })

  const heldTask = dragging === null ? undefined : planner.find(dragging.id)
  const picked = planner.tasks.find((task) => task.id === chosen)
  const subject = planner.active ?? (picked === undefined || picked.done ? planner.upNext : picked)
  const date = new Date(now)
  const { totals } = planner
  const filled = totals.planned === 0 ? 0 : Math.min(1, totals.focused / totals.planned)

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.date}>
          {date.toLocaleDateString("en-GB", { weekday: "long" })}
          <span>{date.toLocaleDateString("en-GB", { day: "numeric", month: "long" })}</span>
        </h1>
        <div className={styles.controls}>
          <button type="button" className={styles.quiet} onClick={() => setView("week")}>
            <IconCalendarWeek aria-hidden="true" size={20} stroke={1.6} />
            Weekly review
          </button>
          <button
            type="button"
            className={styles.solid}
            data-add=""
            onClick={() => setEditing({ kind: "new" })}
          >
            <IconPlus aria-hidden="true" size={20} stroke={1.8} />
            Add task
          </button>
        </div>
        <div className={styles.plan}>
          <span className={styles.line} aria-hidden="true">
            <span style={{ transform: `scaleX(${filled})` }} />
          </span>
        </div>
      </header>

      <section aria-label="Today’s river">
        <div className={styles.riverHead}>
          <p>
            {duration(Math.floor(totals.focused))} of {duration(totals.planned)} focused
          </p>
          <div className={styles.flow}>
            <button type="button" onClick={() => flow(-PAGE)}>
              <IconChevronLeft aria-hidden="true" size={18} stroke={1.8} />
              Earlier
            </button>
            <button type="button" onClick={() => showNow("smooth")}>
              <IconRipple aria-hidden="true" size={18} stroke={1.8} />
              Now
            </button>
            <button type="button" onClick={() => flow(PAGE)}>
              Later
              <IconChevronRight aria-hidden="true" size={18} stroke={1.8} />
            </button>
          </div>
        </div>
        <div className={styles.banks}>
          <div ref={scroller} className={styles.scroller}>
            <div
              ref={water}
              className={styles.water}
              data-placing={placing.current === null ? undefined : ""}
              onPointerUp={(event) => {
                const task = placing.current?.task
                if (task === undefined || event.button !== 0) return
                const band = event.currentTarget.getBoundingClientRect()
                const wanted = DAY_START + ((event.clientX - 16 - band.left) / band.width) * DAY
                const { start, valid } = landing(planner.tasks, task, wanted)
                if (valid) placing.put(start)
                else planner.refuse(task.id, start)
              }}
            >
              <div className={styles.hours} aria-hidden="true">
                {HOURS.map((hour) => (
                  <span key={hour} style={{ left: share(hour * 60) }}>
                    {clockTime(DAY_START + hour * 60)}
                  </span>
                ))}
              </div>
              <div className={styles.surface} aria-hidden="true">
                <Waves className={styles.waves} />
                <Waves className={styles.wavesBehind} />
              </div>
              <div className={styles.depths} aria-hidden="true">
                {planner.scheduled.map((task) => (
                  <span
                    key={task.id}
                    style={{ ...slot(task.start, task.minutes) }}
                    data-active={planner.active?.id === task.id ? "" : undefined}
                  >
                    <span style={{ transform: `scaleX(${progressOf(task)})` }} />
                  </span>
                ))}
              </div>
              <ol className={styles.afloat}>
                {planner.scheduled.map((task, index) => (
                  <Boat
                    key={task.id}
                    task={task}
                    flag={flagOf(planner.scheduled, index)}
                    isActive={planner.active?.id === task.id}
                    isPicked={chosen === task.id}
                    isHeld={dragging?.id === task.id}
                    onPick={() => setChosen(chosen === task.id ? null : task.id)}
                    onPointerDown={lift(task.id, "slot")}
                  />
                ))}
              </ol>
              {dragging?.target?.kind === "slot" && heldTask !== undefined && (
                <div
                  className={styles.berth}
                  data-clash={dragging.target.valid ? undefined : ""}
                  style={slot(dragging.target.start, heldTask.minutes)}
                >
                  <span>
                    {dragging.target.valid
                      ? timeSpan(dragging.target.start, heldTask.minutes)
                      : "No room here"}
                  </span>
                </div>
              )}
              {placing.current !== null && (
                <PlaceSlider
                  placing={placing}
                  className={styles.berth}
                  style={slot(placing.current.start, placing.current.task.minutes)}
                >
                  <span>{timeSpan(placing.current.start, placing.current.task.minutes)}</span>
                </PlaceSlider>
              )}
              {planner.minute >= DAY_START && (
                <div className={styles.present} style={{ left: share(planner.minute - DAY_START) }}>
                  <span>
                    <Hidden>Now </Hidden>
                    {clockTime(planner.minute)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className={styles.deck}>
          {placing.current !== null ? (
            <PlacingRow placing={placing} />
          ) : picked !== undefined ? (
            <ActionRow
              task={picked}
              planner={planner}
              placing={placing}
              onEdit={(task) => setEditing({ kind: "edit", task })}
              onClose={() => {
                setChosen(null)
                focusSoon(`[data-task="${CSS.escape(picked.id)}"]`)
              }}
            />
          ) : (
            <NextLine planner={planner} />
          )}
        </div>
      </section>

      <div className={styles.lower}>
        <FocusCard planner={planner} task={subject} />
        <section
          ref={shelf}
          className={styles.shelf}
          aria-labelledby="shelf-title"
          data-over={dragging?.target?.kind === "list" ? "" : undefined}
        >
          <h2 id="shelf-title">On the bank</h2>
          <Shelf
            planner={planner}
            placing={placing}
            chosen={chosen}
            onPick={(id) => setChosen(chosen === id ? null : id)}
            held={dragging?.id ?? null}
            lift={lift}
          />
        </section>
      </div>

      <WeekSheet
        week={weekOf(now, planner.tasks)}
        open={view === "week"}
        onClose={() => setView("day")}
      />
      {dragging !== null && heldTask !== undefined && (
        <div
          ref={ghostRef}
          className={styles.ghost}
          data-category={heldTask.category}
          aria-hidden="true"
        >
          <Mark category={heldTask.category} />
          <span>{heldTask.title}</span>
        </div>
      )}
      <TaskDialog
        planner={planner}
        editing={editing}
        onClose={() => setEditing(null)}
        mark={(category) => <Mark category={category} />}
      />
      <Announcer message={planner.message} />
    </main>
  )
}

const isSmall = (task: Task) => task.minutes < 30

/**
 * A quarter hour is too narrow for words, so its name flies on a flag above it. Neighbours use two
 * heights, and a flag ends where the next one at its height begins.
 */
const flagOf = (tasks: ReadonlyArray<ScheduledTask>, index: number) => {
  const task = tasks[index]
  if (task === undefined || !isSmall(task)) return null
  const small = tasks.filter(isSmall)
  const order = small.indexOf(task)
  const next = small[order + 2]
  return {
    row: order % 2,
    room: next === undefined ? 240 : Math.min(240, (next.start - task.start) * 3.4),
  }
}

const Boat = ({
  task,
  flag,
  isActive,
  isPicked,
  isHeld,
  onPick,
  onPointerDown,
}: {
  readonly task: ScheduledTask
  readonly flag: { readonly row: number; readonly room: number } | null
  readonly isActive: boolean
  readonly isPicked: boolean
  readonly isHeld: boolean
  readonly onPick: () => void
  readonly onPointerDown: ReturnType<ReturnType<typeof useDrag>["lift"]>
}) => (
  <li
    className={styles.boat}
    style={slot(task.start, task.minutes)}
    data-settle={task.id}
    data-held={isHeld ? "" : undefined}
  >
    <button
      type="button"
      data-task={task.id}
      data-category={task.category}
      data-done={task.done ? "" : undefined}
      data-active={isActive ? "" : undefined}
      data-small={flag === null ? undefined : ""}
      aria-pressed={isPicked}
      onClick={onPick}
      onPointerDown={onPointerDown}
    >
      <span className={styles.mark}>
        <Mark category={task.category} />
        {task.done && (
          <span className={styles.tick}>
            <IconCheck aria-hidden="true" size={12} stroke={3} />
          </span>
        )}
      </span>
      {flag === null ? (
        <span className={styles.name}>{task.title}</span>
      ) : (
        <span className={styles.flag} data-row={flag.row} style={{ maxWidth: flag.room }}>
          {task.title}
        </span>
      )}
      <span className={styles.when}>
        <Hidden>, </Hidden>
        {isActive ? `${countdown(remainingSeconds(task))} left` : duration(task.minutes)}
        <Hidden>
          , {clockTime(task.start)}, {categoryName(task.category)}
          {task.done ? ", done" : ""}
        </Hidden>
      </span>
    </button>
  </li>
)

const ActionRow = ({
  task,
  planner,
  placing,
  onEdit,
  onClose,
}: {
  readonly task: Task
  readonly planner: Planner
  readonly placing: Placing
  readonly onEdit: (task: Task) => void
  readonly onClose: () => void
}) => {
  const actions = actionsFor({
    task,
    planner,
    placing,
    place: "Set afloat",
    back: "To shelf",
    onEdit,
  })
  return (
    <fieldset className={styles.actions} aria-label={`Actions for ${task.title}`}>
      <span className={styles.actionsName}>
        <Mark category={task.category} />
        <span>{task.title}</span>
      </span>
      <span className={styles.actionsList}>
        {actions.map(({ key, label, icon: Icon, run }) => (
          <button key={key} type="button" onClick={run} data-key={key}>
            <Icon aria-hidden="true" size={18} stroke={1.7} />
            {label}
          </button>
        ))}
      </span>
      <IconButton label="Close actions" className={styles.close} onClick={onClose}>
        <IconX aria-hidden="true" size={18} stroke={1.8} />
      </IconButton>
    </fieldset>
  )
}

const PlacingRow = ({ placing }: { readonly placing: Placing }) => {
  if (placing.current === null) return null
  return (
    <fieldset className={styles.actions} aria-label={`Set ${placing.current.task.title} afloat`}>
      <span className={styles.actionsName}>
        <span>
          {placing.current.task.title} at {clockTime(placing.current.start)}
        </span>
      </span>
      <span className={styles.actionsList}>
        <button type="button" onClick={() => placing.move(-1)}>
          <IconMinus aria-hidden="true" size={18} stroke={1.7} />
          Earlier
        </button>
        <button type="button" onClick={() => placing.move(1)}>
          <IconPlus aria-hidden="true" size={18} stroke={1.7} />
          Later
        </button>
        <button type="button" onClick={placing.cancel}>
          Cancel
        </button>
        <button type="button" className={styles.solid} onClick={placing.confirm}>
          Set here
        </button>
      </span>
    </fieldset>
  )
}

/** What the reserved row says while nothing is selected. */
const NextLine = ({ planner }: { readonly planner: Planner }) => {
  const next = planner.scheduled.find((task) => !task.done && task.start > planner.minute)
  return (
    <p className={styles.next}>
      {next === undefined
        ? "Nothing else is afloat today."
        : `${next.title} floats by at ${clockTime(next.start)}, in ${duration(next.start - planner.minute)}.`}
    </p>
  )
}

const Shelf = ({
  planner,
  placing,
  chosen,
  onPick,
  held,
  lift,
}: {
  readonly planner: Planner
  readonly placing: Placing
  readonly chosen: string | null
  readonly onPick: (id: string) => void
  readonly held: string | null
  readonly lift: ReturnType<typeof useDrag>["lift"]
}) => {
  const list = useShift(SETTLE)
  if (planner.waiting.length === 0)
    return <p className={styles.empty}>The bank is clear. Drag a task here to let it wait.</p>
  return (
    <ul ref={list} className={styles.chips}>
      {planner.waiting.map((task) => (
        <li
          key={task.id}
          className={styles.chip}
          data-settle={task.id}
          data-category={task.category}
          data-held={held === task.id ? "" : undefined}
          data-done={task.done ? "" : undefined}
        >
          <button
            type="button"
            className={styles.chipName}
            data-task={task.id}
            aria-pressed={chosen === task.id}
            onClick={() => onPick(task.id)}
            onPointerDown={lift(task.id, "list")}
          >
            <Mark category={task.category} />
            <span>{task.title}</span>
            <span className={styles.length}>{duration(task.minutes)}</span>
            <Hidden>, {categoryName(task.category)}</Hidden>
          </button>
          <IconButton
            label={`Set ${task.title} afloat`}
            className={styles.launch}
            disabled={task.done}
            onClick={() => placing.begin(task.id)}
          >
            <IconRipple aria-hidden="true" size={18} stroke={1.7} />
          </IconButton>
        </li>
      ))}
    </ul>
  )
}

const FocusCard = ({
  planner,
  task,
}: {
  readonly planner: Planner
  readonly task: Task | null
}) => {
  const { active, running } = planner
  if (task === null)
    return (
      <section className={styles.focus} aria-labelledby="focus-title">
        <div className={styles.focusText}>
          <h2 id="focus-title">High tide</h2>
          <p className={styles.empty}>Everything is done. Add a task to start the timer again.</p>
        </div>
      </section>
    )
  const seconds = remainingSeconds(task)
  return (
    <section className={styles.focus} aria-labelledby="focus-title">
      <div
        className={styles.tide}
        data-running={running ? "" : undefined}
        style={{
          transform: `translateX(calc(${progressOf(task) - 1} * (100% + 24px)))`,
        }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 1600" preserveAspectRatio="none">
          <path
            d={`M12 0 ${Array.from({ length: 8 }, () => "q16 50 0 100 t0 100").join(" ")} H0 V0 Z`}
          />
        </svg>
      </div>
      <div className={styles.focusText}>
        <h2 id="focus-title">
          <Hidden>Focus: </Hidden>
          {task.title}
        </h2>
        <p className={styles.span}>
          {task.start === null
            ? `Waiting on the bank, ${duration(task.minutes)}`
            : `${timeSpan(task.start, task.minutes)}, ${duration(task.minutes)}`}
        </p>
        <p
          className={styles.numerals}
          role="timer"
          aria-label={`${spokenDuration(Math.abs(seconds) / 60)} ${seconds < 0 ? "over" : "left"}`}
        >
          {countdown(seconds)}
        </p>
        <div className={styles.run}>
          {running ? (
            <button type="button" className={styles.solid} data-start="" onClick={planner.pause}>
              <IconPlayerPauseFilled aria-hidden="true" size={18} />
              Pause
            </button>
          ) : (
            <button
              type="button"
              className={styles.solid}
              data-start=""
              onClick={() => planner.start(task.id)}
            >
              <IconPlayerPlayFilled aria-hidden="true" size={18} />
              {active === null ? "Start focus" : "Resume"}
            </button>
          )}
          <button
            type="button"
            className={styles.quiet}
            disabled={active === null}
            onClick={() => {
              planner.stop()
              focusSoon("[data-start]")
            }}
          >
            <IconPlayerStopFilled aria-hidden="true" size={18} />
            Stop
          </button>
          <span className={styles.state}>
            {active === null
              ? `${duration(Math.floor(task.focused / 60))} focused so far`
              : running
                ? seconds < 0
                  ? "Past the plan"
                  : `Full at ${clockTime((planner.minute + seconds / 60) % 1440)}`
                : "Paused"}
          </span>
        </div>
      </div>
    </section>
  )
}

/** A smooth line through points that never overshoots them, as an SVG path. */
const swell = (points: ReadonlyArray<readonly [number, number]>) =>
  points
    .map(([x, y], index) => {
      const last = points[index - 1]
      if (last === undefined) return `M${x} ${y}`
      const middle = (last[0] + x) / 2
      return `C${middle} ${last[1]} ${middle} ${y} ${x} ${y}`
    })
    .join(" ")

const CHART = { width: 700, height: 240, top: 24 }

const WeekSheet = ({
  week,
  open,
  onClose,
}: {
  readonly week: Week
  readonly open: boolean
  readonly onClose: () => void
}) => {
  const host = usePortal()
  const sheet = useRef<HTMLDivElement>(null)
  const most = Math.max(...week.days.map((day) => Math.max(day.planned, day.focused)), 60)
  const x = (index: number) => ((index + 0.5) / week.days.length) * CHART.width
  const y = (minutes: number) => CHART.height - (minutes / most) * (CHART.height - CHART.top)
  const line = (key: "focused" | "planned") => {
    const inner = week.days.map((day, index) => [x(index), y(day[key])] as const)
    const start = inner[0]?.[1] ?? 0
    const end = inner.at(-1)?.[1] ?? 0
    return swell([[0, start], ...inner, [CHART.width, end]])
  }
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal container={host}>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup ref={sheet} className={styles.sheet} initialFocus={sheet}>
          <header className={styles.sheetHead}>
            <Dialog.Title className={styles.sheetTitle}>How the week flowed</Dialog.Title>
            <Dialog.Close render={<IconButton label="Close the weekly review" />}>
              <IconX aria-hidden="true" size={22} stroke={1.7} />
            </Dialog.Close>
          </header>
          <Dialog.Description className={styles.lead}>
            You focused {duration(week.focused)} of the {duration(week.planned)} you planned, and
            finished {week.done} of {week.total} tasks.
          </Dialog.Description>
          <div className={styles.chart} aria-hidden="true">
            <svg viewBox={`0 0 ${CHART.width} ${CHART.height}`} preserveAspectRatio="none">
              <path className={styles.area} d={`${line("focused")} V${CHART.height} H0 Z`} />
              <path className={styles.planned} d={line("planned")} />
            </svg>
            <p className={styles.key}>
              <span data-kind="focused" /> Focused <span data-kind="planned" /> Planned
            </p>
          </div>
          <table className={styles.days}>
            <thead>
              <tr>
                <th scope="col">
                  <Hidden>Measure</Hidden>
                </th>
                {week.days.map((day) => (
                  <th key={day.key} scope="col">
                    {day.isToday ? "Today" : day.short}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Focused</th>
                {week.days.map((day) => (
                  <td key={day.key}>{hours(day.focused)}</td>
                ))}
              </tr>
              <tr>
                <th scope="row">Planned</th>
                {week.days.map((day) => (
                  <td key={day.key}>{hours(day.planned)}</td>
                ))}
              </tr>
              <tr>
                <th scope="row">Done</th>
                {week.days.map((day) => (
                  <td key={day.key}>
                    {day.done}/{day.tasks.length}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          <h3 className={styles.sheetSub}>Where the focus went</h3>
          <ul className={styles.streams}>
            {week.categories.map(({ id, name, focused }) => (
              <li
                key={id}
                data-category={id}
                style={{ flexGrow: Math.max(focused, week.focused / 8) }}
              >
                <Mark category={id} size={20} />
                <span>{name}</span>
                <span>{duration(focused)}</span>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** Hours and minutes as "4:15", short enough for seven columns. */
const hours = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(Math.round(minutes) % 60).padStart(2, "0")}`
