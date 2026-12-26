"use client"

import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import { Toolbar } from "@base-ui/react/toolbar"
import {
  IconArrowBackUp,
  IconArrowsHorizontal,
  IconBook2,
  IconBrush,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClipboardText,
  IconGripVertical,
  IconLeaf,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRipple,
  IconTrash,
  IconUsers,
  IconX,
} from "@tabler/icons-react"
import { type ReactNode, useEffect, useRef, useState } from "react"

import {
  type CategoryId,
  categoryName,
  DAY_END,
  DAY_START,
  type DayRecord,
  type Task,
  TODAY,
} from "../../../lib/tide/data"
import {
  type Grab,
  prefersReducedMotion,
  previewOf,
  useRevealPlacing,
  useTaskDrag,
} from "../../../lib/tide/drag"
import {
  composeStyles,
  type Editing,
  FastClock,
  focusTask,
  focusUndo,
  NoticeStrip,
  PlacingBar,
  PlanProgress,
  type Styles,
  TaskDialog,
} from "../../../lib/tide/parts"
import { type Planner, useHashView, usePlanner } from "../../../lib/tide/planner"
import {
  clockTime,
  countdown,
  duration,
  focusByCategory,
  hoursFigure,
  remainingOf,
  type ScheduledTask,
  shareOf,
  spanOf,
  totalsOf,
  weekTotals,
} from "../../../lib/tide/time"

import vision from "./river.module.css"

const SPAN = DAY_END - DAY_START
const HOURS = Array.from({ length: SPAN / 60 }, (_, index) => DAY_START + index * 60)

const leftOf = (minute: number) => `${((minute - DAY_START) / SPAN) * 100}%`
const widthOf = (minutes: number) => `${(minutes / SPAN) * 100}%`

const ICONS = {
  make: IconBrush,
  people: IconUsers,
  admin: IconClipboardText,
  learn: IconBook2,
  self: IconLeaf,
} as const

const mark = (category: CategoryId) => {
  const Icon = ICONS[category]
  return <Icon aria-hidden="true" size={18} stroke={1.75} />
}

type Source = ReturnType<typeof useTaskDrag>["source"]

const Boat = ({
  task,
  planner,
  source,
  styles,
  dragging,
}: {
  readonly task: ScheduledTask
  readonly planner: Planner
  readonly source: Source
  readonly styles: Styles
  readonly dragging: boolean
}) => {
  const { state, selected, dispatch } = planner
  const running = state.timer?.taskId === task.id && state.timer.status === "running"
  return (
    <li
      className={styles.boat}
      style={{ left: leftOf(task.start), width: widthOf(task.minutes) }}
      data-day-task={task.id}
      data-category={task.category}
      data-short={task.minutes < 30 || undefined}
      data-selected={selected?.id === task.id || undefined}
      data-running={running || undefined}
      data-done={task.done || undefined}
      data-dragging={dragging || undefined}
      {...source(task, true)}
    >
      <Button
        className={styles.boatMain}
        data-focus-task={task.id}
        aria-pressed={selected?.id === task.id}
        onClick={() => dispatch({ type: "select", id: task.id })}
      >
        <span
          className={styles.boatFill}
          style={{ transform: `scaleX(${shareOf(task)})` }}
          aria-hidden="true"
        />
        <span className={styles.boatIcon}>
          {task.done ? (
            <IconCheck aria-hidden="true" size={18} stroke={2.5} />
          ) : (
            mark(task.category)
          )}
        </span>
        <span className={styles.boatTitle}>{task.title}</span>
        <span className={styles.boatTime}>
          {clockTime(task.start)}
          <span className={styles.srOnly}>
            {` to ${clockTime(task.start + task.minutes)}, ${categoryName(task.category)}, ${Math.floor(task.focused / 60)} of ${task.minutes} minutes focused${task.done ? ", done" : ""}`}
          </span>
        </span>
      </Button>
      <span className={styles.boatGrip} data-grip="" aria-hidden="true">
        <IconGripVertical size={18} />
      </span>
    </li>
  )
}

/** A straight line between two days would lie about nothing, but the week should read as a swell. */
const swell = (points: ReadonlyArray<readonly [number, number]>) =>
  points
    .map(([x, y], index) => {
      const before = points[index - 1]
      if (before === undefined) return `M${x} ${y}`
      const middle = (before[0] + x) / 2
      return `C${middle} ${before[1]} ${middle} ${y} ${x} ${y}`
    })
    .join("")

const CHART = { width: 560, height: 200, top: 28, bottom: 8 }

const WeekChart = ({
  week,
  styles,
}: {
  readonly week: ReadonlyArray<DayRecord>
  readonly styles: Styles
}) => {
  const days = week.map((record) => totalsOf(record.tasks))
  const most = Math.max(...days.map((day) => Math.max(day.planned, day.focused)), 60)
  const step = CHART.width / days.length
  const y = (minutes: number) =>
    CHART.height - CHART.bottom - (minutes / most) * (CHART.height - CHART.top - CHART.bottom)
  const points = (pick: (index: number) => number) =>
    days.map((_, index) => [step * (index + 0.5), y(pick(index))] as const)
  const focused = points((index) => days[index]?.focused ?? 0)
  const planned = points((index) => days[index]?.planned ?? 0)
  // The swell runs on to both edges of the sheet instead of ending at the first and last day.
  const spread = (line: ReadonlyArray<readonly [number, number]>) => {
    const first = line[0]?.[1] ?? 0
    const last = line[line.length - 1]?.[1] ?? 0
    return [[0, first] as const, ...line, [CHART.width, last] as const]
  }
  return (
    <figure className={styles.chart}>
      <svg viewBox={`0 0 ${CHART.width} ${CHART.height}`} aria-hidden="true">
        <g className={styles.swellRise}>
          <path className={styles.swell} d={`${swell(spread(focused))}V${CHART.height}H0Z`} />
          <path className={styles.swellEdge} d={swell(spread(focused))} />
        </g>
        <path className={styles.plannedLine} d={swell(spread(planned))} />
        {focused.map(([x, at], index) => (
          <g key={week[index]?.id}>
            <circle className={styles.buoy} cx={x} cy={at} r={5} />
          </g>
        ))}
      </svg>
      <div className={styles.chartDays} aria-hidden="true">
        {week.map((record) => (
          <span key={record.id}>{record.short}</span>
        ))}
      </div>
      <figcaption className={styles.chartKey}>
        <span data-key="focused">Focused</span>
        <span data-key="planned">Planned</span>
      </figcaption>
    </figure>
  )
}

const WeekSheet = ({
  planner,
  open,
  onClose,
  styles,
}: {
  readonly planner: Planner
  readonly open: boolean
  readonly onClose: () => void
  readonly styles: Styles
}) => {
  const { week } = planner
  const totals = weekTotals(week)
  return (
    <Dialog.Root open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <Dialog.Portal>
        <Dialog.Backdrop className={`${styles.theme} ${styles.backdrop}`} />
        <Dialog.Popup className={`${styles.theme} ${styles.sheet}`}>
          <div className={styles.sheetHead}>
            <Dialog.Title className={styles.sheetTitle}>The past seven days</Dialog.Title>
            <Dialog.Close className={styles.iconButton} aria-label="Close">
              <IconX aria-hidden="true" size={20} />
            </Dialog.Close>
          </div>
          <Dialog.Description className={styles.sheetLead}>
            You focused for {duration(totals.focused)} of the {duration(totals.planned)} you
            planned, and finished {totals.done} of {totals.count} tasks.
          </Dialog.Description>
          <WeekChart week={week} styles={styles} />
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Focused</th>
                <th scope="col">Planned</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody>
              {week.map((record) => {
                const day = totalsOf(record.tasks)
                return (
                  <tr key={record.id}>
                    <th scope="row">
                      {record.weekday} {record.date}
                      {record.id === TODAY.id ? <small> so far</small> : null}
                    </th>
                    <td>{hoursFigure(day.focused)}</td>
                    <td>{hoursFigure(day.planned)}</td>
                    <td>
                      {day.done} of {day.count}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <h3 className={styles.sheetSub}>Where the time went</h3>
          <ul className={styles.streams}>
            {focusByCategory(week).map((category) => (
              <li key={category.id} data-category={category.id}>
                {mark(category.id)}
                <span>{category.name}</span>
                <strong>{duration(category.minutes)}</strong>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const TaskActions = ({
  planner,
  styles,
  onEdit,
}: {
  readonly planner: Planner
  readonly styles: Styles
  readonly onEdit: (task: Task) => void
}) => {
  const { selected, state, dispatch } = planner
  if (selected === null)
    return (
      <p className={styles.stripHint}>
        Choose a task on the water or on the shelf to work with it.
      </p>
    )
  const running = state.timer?.taskId === selected.id && state.timer.status === "running"
  const act = (icon: ReactNode, label: string, onClick: () => void, disabled = false) => (
    <Toolbar.Button
      className={styles.act}
      onClick={onClick}
      disabled={disabled}
      focusableWhenDisabled
    >
      {icon}
      {label}
    </Toolbar.Button>
  )
  const props = { "aria-hidden": true, size: 18, stroke: 1.75 } as const
  return (
    <div className={styles.stripInner}>
      <p className={styles.stripTask}>
        <strong>{selected.title}</strong>
        <span>
          {selected.start === null
            ? `${duration(selected.minutes)}, on the shelf`
            : spanOf(selected.start, selected.minutes)}
        </span>
      </p>
      <Toolbar.Root className={styles.acts} aria-label={`Actions for ${selected.title}`}>
        {act(<IconCheck {...props} />, selected.done ? "Not done" : "Done", () =>
          dispatch({ type: "toggleDone", id: selected.id }),
        )}
        {act(
          running ? <IconPlayerPause {...props} /> : <IconPlayerPlay {...props} />,
          running ? "Pause" : "Focus",
          () => dispatch(running ? { type: "pause" } : { type: "start", id: selected.id }),
        )}
        {act(
          <IconArrowsHorizontal {...props} />,
          selected.start === null ? "Set afloat" : "Move",
          () => dispatch({ type: "beginPlacing", id: selected.id }),
        )}
        {act(
          <IconArrowBackUp {...props} />,
          "Back to shelf",
          () => {
            dispatch({ type: "unschedule", id: selected.id })
          },
          selected.start === null,
        )}
        {act(<IconPencil {...props} />, "Edit", () => onEdit(selected))}
        {act(<IconTrash {...props} />, "Remove", () => {
          dispatch({ type: "remove", id: selected.id })
          focusUndo()
        })}
      </Toolbar.Root>
    </div>
  )
}

const FocusCard = ({ planner, styles }: { readonly planner: Planner; readonly styles: Styles }) => {
  const { state, dispatch, focusTask: task } = planner
  const status = state.timer?.status
  const running = status === "running"
  const ended = status === "ended"
  return (
    <section className={styles.focus} aria-labelledby="focus-title">
      <div className={styles.focusHead}>
        <h2 id="focus-title">{task === null ? "Focus" : task.title}</h2>
        <p>
          {task === null
            ? "Choose a task first"
            : task.start === null
              ? `${duration(task.minutes)} planned`
              : `${spanOf(task.start, task.minutes)}, ${duration(task.minutes)}`}
        </p>
      </div>
      <PlanProgress task={task} className={styles.basin}>
        <span
          className={styles.basinWater}
          data-running={running || undefined}
          style={{
            // An empty band hides the wave's crest too, which stands out past the water's edge.
            transform:
              task === null || task.focused === 0
                ? "translateX(-106%)"
                : `translateX(${(shareOf(task) - 1) * 100}%)`,
          }}
        />
        <span className={styles.basinText}>
          <span className={styles.numerals} role="timer" aria-label="Time left">
            {task === null ? "00:00" : countdown(remainingOf(task))}
          </span>
          <span className={styles.basinNote}>
            {ended
              ? "The time is up"
              : task === null
                ? "nothing running"
                : `left, ${Math.floor(task.focused / 60)} min in`}
          </span>
        </span>
      </PlanProgress>
      <div className={styles.focusActions}>
        <Button
          className={styles.primary}
          disabled={task === null}
          focusableWhenDisabled
          onClick={() => {
            if (task === null) return
            dispatch(
              running
                ? { type: "pause" }
                : ended
                  ? { type: "extend" }
                  : { type: "start", id: task.id },
            )
          }}
        >
          {running ? (
            <IconPlayerPause aria-hidden="true" size={20} stroke={1.75} />
          ) : ended ? (
            <IconPlus aria-hidden="true" size={20} stroke={1.75} />
          ) : (
            <IconPlayerPlay aria-hidden="true" size={20} stroke={1.75} />
          )}
          {running
            ? "Pause"
            : ended
              ? "15 minutes more"
              : status === "paused"
                ? "Carry on"
                : "Start focus"}
        </Button>
        <Button
          className={styles.secondary}
          disabled={state.timer === null}
          focusableWhenDisabled
          onClick={() => dispatch({ type: "stop" })}
        >
          <IconPlayerStop aria-hidden="true" size={20} stroke={1.75} />
          Stop
        </Button>
      </div>
    </section>
  )
}

/** Tide Coming In: the day as a river, the waiting tasks as chips on its bank. */
export const RiverVision = ({ fonts }: { readonly fonts: string }) => {
  const styles = composeStyles(vision, fonts)
  const planner = usePlanner()
  const { state, dispatch, scheduled, waiting, now, selected } = planner
  const [view, setView] = useHashView(["day", "week"], "day")
  const [editing, setEditing] = useState<Editing>(null)
  const bandRef = useRef<HTMLDivElement>(null)
  const riverRef = useRef<HTMLDivElement>(null)
  const shelfRef = useRef<HTMLElement>(null)
  const totals = totalsOf(state.tasks)
  const running = state.timer?.status === "running"

  const { drag, ghostRef, source } = useTaskDrag({
    planner,
    axis: "x",
    landing: { duration: 720, easing: "cubic-bezier(0.22, 0.7, 0.2, 1)" },
    // The band sits above the shelf, so on a small screen the page itself may need to follow.
    scroller: () => bandRef.current,
    locate: (x: number, y: number, grab: Grab) => {
      const band = bandRef.current?.getBoundingClientRect()
      const river = riverRef.current?.getBoundingClientRect()
      const shelf = shelfRef.current?.getBoundingClientRect()
      if (band === undefined || river === undefined || shelf === undefined) return null
      if (y > band.top && y < band.bottom) {
        const left = x - (grab.fromDay ? grab.x : 28)
        return { minute: DAY_START + ((left - river.left) / river.width) * SPAN }
      }
      return y > shelf.top && y < shelf.bottom && x > shelf.left && x < shelf.right
        ? "waiting"
        : null
    },
  })
  const preview = previewOf(planner, drag)
  useRevealPlacing(planner)

  const scrollTo = (left: number, behavior: ScrollBehavior) =>
    bandRef.current?.scrollTo({ left, behavior: prefersReducedMotion() ? "instant" : behavior })
  const showNow = (behavior: ScrollBehavior) => {
    const band = bandRef.current
    const river = riverRef.current
    if (band === null || river === null) return
    scrollTo(((now - DAY_START) / SPAN) * river.offsetWidth - band.clientWidth * 0.3, behavior)
  }
  const shift = (direction: 1 | -1) => {
    const band = bandRef.current
    if (band !== null) scrollTo(band.scrollLeft + direction * band.clientWidth * 0.6, "smooth")
  }

  // The band opens at the present.
  const nowRef = useRef(showNow)
  useEffect(() => {
    nowRef.current("instant")
  }, [])

  return (
    <div className={`${styles.theme} ${styles.root}`}>
      <header className={styles.header}>
        <div className={styles.today}>
          <h1>
            {TODAY.weekday}, {TODAY.date} {TODAY.month}
          </h1>
          <p>
            <span className={styles.dayLine} aria-hidden="true">
              <span style={{ transform: `scaleX(${totals.share})` }} />
            </span>
            {duration(totals.focused)} of {duration(totals.planned)} focused
          </p>
        </div>
        <div className={styles.headTools}>
          <Button className={styles.secondary} onClick={() => setView("week")}>
            <IconRipple aria-hidden="true" size={20} stroke={1.75} />
            The week
          </Button>
          <Button className={styles.primary} onClick={() => setEditing("new")}>
            <IconPlus aria-hidden="true" size={20} stroke={1.75} />
            Add a task
          </Button>
        </div>
      </header>

      <main>
        <section className={styles.water} aria-labelledby="water-title">
          <h2 id="water-title" className={styles.srOnly}>
            The day
          </h2>
          <div className={styles.band} ref={bandRef}>
            <div className={styles.river} ref={riverRef}>
              <span className={styles.wavesBack} aria-hidden="true" />
              <span className={styles.body} aria-hidden="true" />
              {state.sessions.map((session) => (
                <span
                  key={`${session.taskId}-${session.from}`}
                  className={styles.depth}
                  style={{
                    left: leftOf(session.from / 60),
                    width: widthOf((session.to - session.from) / 60),
                  }}
                  aria-hidden="true"
                />
              ))}
              {HOURS.map((hour) => (
                <span key={hour} className={styles.hour} style={{ left: leftOf(hour) }}>
                  {/* The label of the present takes the place of an hour it would cover. */}
                  {now - hour > -14 && now - hour < 40 ? null : clockTime(hour)}
                </span>
              ))}
              <div
                className={styles.now}
                data-running={running || undefined}
                style={{ left: leftOf(now) }}
              >
                <span>Now {clockTime(now)}</span>
              </div>
              <ul aria-label="Tasks on the day">
                {scheduled.map((task) => (
                  <Boat
                    key={task.id}
                    task={task}
                    planner={planner}
                    source={source}
                    styles={styles}
                    dragging={drag?.task.id === task.id || state.placing?.taskId === task.id}
                  />
                ))}
              </ul>
              {preview === null ? null : (
                <div
                  className={styles.preview}
                  data-preview=""
                  data-blocked={preview.reason !== null || undefined}
                  style={{ left: leftOf(preview.start), width: widthOf(preview.task.minutes) }}
                  aria-hidden="true"
                >
                  <span>{clockTime(preview.start)}</span>
                </div>
              )}
              <span className={styles.wavesFront} aria-hidden="true" />
            </div>
          </div>
          <div className={styles.bandTools}>
            <FastClock planner={planner} styles={styles} />
            <div className={styles.bandMoves}>
              <Button className={styles.float} onClick={() => shift(-1)}>
                <IconChevronLeft aria-hidden="true" size={18} />
                Earlier
              </Button>
              <Button className={styles.float} onClick={() => showNow("smooth")}>
                Now
              </Button>
              <Button className={styles.float} onClick={() => shift(1)}>
                Later
                <IconChevronRight aria-hidden="true" size={18} />
              </Button>
            </div>
          </div>
        </section>

        <div className={styles.strip}>
          {state.placing === null ? (
            <TaskActions planner={planner} styles={styles} onEdit={setEditing} />
          ) : (
            <PlacingBar planner={planner} styles={styles} />
          )}
        </div>

        <div className={styles.bank}>
          <section
            className={styles.shelf}
            ref={shelfRef}
            aria-labelledby="shelf-title"
            data-target={(drag?.overWaiting && drag.task.start !== null) || undefined}
          >
            <div className={styles.shelfHead}>
              <h2 id="shelf-title">On the shelf</h2>
              <p>
                {waiting.length === 0
                  ? "All afloat"
                  : `${waiting.length} waiting, ${duration(waiting.reduce((sum, t) => sum + t.minutes, 0))}`}
              </p>
            </div>
            {waiting.length === 0 ? (
              <p className={styles.shelfEmpty}>
                Every task is on the water. Drag one back here to take it off the day.
              </p>
            ) : (
              <ul className={styles.chips}>
                {waiting.map((task) => (
                  <li
                    key={task.id}
                    className={styles.chip}
                    data-category={task.category}
                    data-selected={selected?.id === task.id || undefined}
                    data-done={task.done || undefined}
                    data-dragging={drag?.task.id === task.id || undefined}
                    {...source(task, false)}
                  >
                    <Button
                      className={styles.chipMain}
                      data-focus-task={task.id}
                      aria-pressed={selected?.id === task.id}
                      onClick={() => dispatch({ type: "select", id: task.id })}
                      onDoubleClick={() => dispatch({ type: "beginPlacing", id: task.id })}
                    >
                      {task.done ? <IconCheck aria-hidden="true" size={18} /> : mark(task.category)}
                      <span className={styles.chipTitle}>{task.title}</span>
                      <span className={styles.chipTime}>
                        {duration(task.minutes)}
                        <span className={styles.srOnly}>, {categoryName(task.category)}</span>
                      </span>
                    </Button>
                    <span className={styles.chipGrip} data-grip="" aria-hidden="true">
                      <IconGripVertical size={18} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <FocusCard planner={planner} styles={styles} />
        </div>
      </main>

      <div className={styles.toast}>
        <NoticeStrip planner={planner} styles={styles} />
      </div>

      {drag === null ? null : (
        <div
          ref={ghostRef}
          className={styles.ghost}
          style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }}
          aria-hidden="true"
        >
          <span className={styles.ghostChip} data-category={drag.task.category}>
            {mark(drag.task.category)}
            <span className={styles.chipTitle}>{drag.task.title}</span>
            <span className={styles.chipTime}>
              {drag.start === null
                ? duration(drag.task.minutes)
                : spanOf(drag.start, drag.task.minutes)}
            </span>
          </span>
          {drag.reason === null ? null : <span className={styles.ghostReason}>{drag.reason}</span>}
        </div>
      )}

      <WeekSheet
        planner={planner}
        open={view === "week"}
        onClose={() => {
          setView("day")
          if (selected !== null && document.activeElement === document.body) focusTask(selected.id)
        }}
        styles={styles}
      />
      <TaskDialog
        planner={planner}
        editing={editing}
        onClose={() => setEditing(null)}
        styles={styles}
        mark={mark}
      />
    </div>
  )
}
