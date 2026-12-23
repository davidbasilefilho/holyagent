"use client"

import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import { Progress } from "@base-ui/react/progress"
import { Toolbar } from "@base-ui/react/toolbar"
import {
  IconAnchor,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconHome,
  IconMail,
  IconMessages,
  IconPlayerStop,
  IconPlus,
  IconSwimming,
  IconX,
  type TablerIcon,
} from "@tabler/icons-react"
import { type RefObject, useEffect, useRef, useState } from "react"

import {
  CATEGORY_NAME,
  type Category,
  DAY_END,
  DAY_START,
  type PastDay,
  type Task,
  weekTotals,
} from "../../tide/data"
import { type Drag, previewLabel, useDrag } from "../../tide/drag"
import { scrollSmoothly, useLanding } from "../../tide/flight"
import { Shell, useContainer, usePlacingInView } from "../../tide/parts"
import { actionsFor, focusControl, usePlanner } from "../../tide/planner"
import { clock, countdown, duration, span } from "../../tide/time"

import s from "./vision.module.css"

const PX = 4
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, index) => 6 + index)
const FLOAT = { duration: 620, easing: "cubic-bezier(0.22, 0.8, 0.24, 1)" }

const left = (minute: number) => (minute - DAY_START) * PX

const ICONS: Readonly<Record<Category, TablerIcon>> = {
  deep: IconAnchor,
  people: IconMessages,
  admin: IconMail,
  body: IconSwimming,
  home: IconHome,
}

function Mark({ category }: { readonly category: Category }) {
  const Icon = ICONS[category]
  return <Icon size={18} stroke={1.75} aria-hidden="true" />
}

const markOf = (category: Category) => <Mark category={category} />

/** Vision 2, Tide coming in: tasks float on a river of hours, waiting ones rest on the bank. */
export function TideVision() {
  return (
    <Shell
      className={s.root ?? ""}
      words={{ waiting: "the shelf", day: "the water", place: "Set afloat" }}
      mark={markOf}
    >
      <Page />
    </Shell>
  )
}

function Page() {
  const planner = usePlanner()
  const scroller = useRef<HTMLDivElement>(null)
  const river = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)
  const { totals } = planner

  const drag = useDrag({
    scroller,
    axis: "x",
    locate: ({ x, y }, task, grab) => {
      const view = scroller.current?.getBoundingClientRect()
      const water = river.current?.getBoundingClientRect()
      if (view !== undefined && water !== undefined && y > view.top - 40 && y < view.bottom + 24)
        return DAY_START + (x - (task.start === null ? 28 : grab.x) - water.left) / PX
      const bank = shelf.current?.getBoundingClientRect()
      return bank !== undefined && y > bank.top && x > bank.left && x < bank.right
        ? "waiting"
        : null
    },
  })

  const share = totals.planned === 0 ? 0 : Math.round((totals.focused / totals.planned) * 100)

  return (
    <main className={s.page}>
      <header className={s.header}>
        <h1>
          {planner.today.toLocaleDateString("en-GB", {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
        </h1>
        <div className={s.tools}>
          <WeekSheet />
          <Button className={s.pill} onClick={() => planner.openEditor(null)}>
            <IconPlus size={20} stroke={1.75} aria-hidden="true" />
            Add task
          </Button>
        </div>
        <Progress.Root
          className={s.plan}
          value={share}
          getAriaValueText={() => `${share}% of the plan`}
        >
          <Progress.Label className={s.planLabel}>
            {duration(totals.focused)} focused of the {duration(totals.planned)} planned today,{" "}
            {totals.done} of {totals.tasks} tasks done
          </Progress.Label>
          <Progress.Track className={s.planTrack}>
            <i style={{ transform: `scaleX(${share / 100})` }} />
          </Progress.Track>
        </Progress.Root>
      </header>

      <Band drag={drag} scroller={scroller} river={river} />
      <Selection />

      <div className={s.bank}>
        <Shelf drag={drag} shelf={shelf} />
        <FocusCard />
      </div>

      {planner.running && planner.placing === null ? (
        <a className={s.running} href="#focus">
          {countdown(planner.left)} left
        </a>
      ) : null}

      {drag.dragged === null ? null : (
        <div
          className={s.ghost}
          ref={drag.ghostRef}
          data-category={drag.dragged.category}
          style={{ minWidth: Math.min(drag.dragged.minutes * PX, 320) }}
          aria-hidden="true"
        >
          <Mark category={drag.dragged.category} />
          {drag.dragged.title}
        </div>
      )}
    </main>
  )
}

function Block({ task, drag }: { readonly task: Task; readonly drag: Drag }) {
  const planner = usePlanner()
  const ref = useLanding<HTMLLIElement>(task.id, task.start, FLOAT)
  const start = task.start ?? 0
  const selected = planner.selected?.id === task.id
  return (
    <li
      ref={ref}
      className={s.block}
      style={{ left: left(start) + 3, width: task.minutes * PX - 6 }}
      data-category={task.category}
      data-small={task.minutes < 30 ? "" : undefined}
      data-selected={selected ? "" : undefined}
      data-focus={planner.focusTask?.id === task.id ? "" : undefined}
      data-done={task.done ? "" : undefined}
      data-held={drag.dragged?.id === task.id ? "" : undefined}
      {...drag.handle(task)}
    >
      <button
        type="button"
        data-task={task.id}
        aria-pressed={selected}
        title={task.minutes < 30 ? task.title : undefined}
        onClick={() => planner.select(selected ? null : task.id)}
      >
        <span className={s.blockTop}>
          {task.done ? (
            <IconCheck size={18} stroke={2.25} aria-hidden="true" />
          ) : (
            <Mark category={task.category} />
          )}
          <span>{clock(start)}</span>
        </span>
        <span className={task.minutes < 30 ? "sr-only" : s.blockTitle}>{task.title}</span>
        <span className="sr-only">
          , {CATEGORY_NAME[task.category]}, {duration(task.minutes)}
          {task.done ? ", done" : ""}
        </span>
      </button>
    </li>
  )
}

function Band({
  drag,
  scroller,
  river,
}: {
  readonly drag: Drag
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly river: RefObject<HTMLDivElement | null>
}) {
  const planner = usePlanner()
  const { now } = planner
  const { preview } = drag

  const [openAt] = useState(now)
  useEffect(() => {
    const view = scroller.current
    view?.scrollTo({ left: left(openAt) - view.clientWidth * 0.3 })
  }, [scroller, openAt])

  usePlacingInView((start) => {
    const view = scroller.current
    if (view === null) return
    const at = left(start)
    if (at < view.scrollLeft + 24 || at > view.scrollLeft + view.clientWidth - 260)
      scrollSmoothly(view, { left: at - view.clientWidth * 0.3 })
  })

  const drift = (hours: number) => {
    const view = scroller.current
    if (view !== null) scrollSmoothly(view, { left: view.scrollLeft + hours * 60 * PX })
  }

  return (
    <section className={s.band} aria-labelledby="band-title">
      <div className={s.bandHead}>
        <h2 id="band-title">Today on the water</h2>
        <div className={s.bandTools}>
          <Button className={s.round} aria-label="Earlier" onClick={() => drift(-2)}>
            <IconChevronLeft size={22} stroke={1.75} aria-hidden="true" />
          </Button>
          <Button
            className={s.nowButton}
            onClick={() => {
              const view = scroller.current
              if (view !== null) scrollSmoothly(view, { left: left(now) - view.clientWidth * 0.3 })
            }}
          >
            Now
          </Button>
          <Button className={s.round} aria-label="Later" onClick={() => drift(2)}>
            <IconChevronRight size={22} stroke={1.75} aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div className={s.waterframe}>
        <i className={s.waveBack} aria-hidden="true" />
        <div className={s.scroller} ref={scroller}>
          <div
            className={s.river}
            ref={river}
            style={{ width: (DAY_END - DAY_START) * PX }}
            data-placing={preview === null ? undefined : ""}
          >
            <div aria-hidden="true">
              {planner.sessions.map(({ taskId, from, to }) => (
                <i
                  key={`${taskId}-${from}`}
                  className={s.deep}
                  style={{ left: left(from), width: Math.max(2, ((to ?? now) - from) * PX) }}
                />
              ))}
              {HOURS.map((hour) => (
                <span key={hour} className={s.hour} style={{ left: left(hour * 60) }}>
                  {clock(hour * 60)}
                </span>
              ))}
            </div>
            <div className={s.now} style={{ left: left(now) }}>
              <span>
                <span className="sr-only">Now </span>
                {clock(now)}
              </span>
            </div>
            <ul className={s.blocks}>
              {planner.scheduled.map((task) => (
                <Block key={task.id} task={task} drag={drag} />
              ))}
            </ul>
            {preview === null ? null : (
              <div
                className={s.preview}
                data-conflict={preview.conflict === null ? undefined : ""}
                style={{
                  transform: `translateX(${left(preview.start)}px)`,
                  width: preview.task.minutes * PX,
                }}
                aria-hidden="true"
              >
                <span>{previewLabel(preview)}</span>
              </div>
            )}
          </div>
        </div>
        <i className={s.waveFront} aria-hidden="true" />
      </div>
    </section>
  )
}

/** The actions of the selected task, in a row whose room is kept whether or not one is selected. */
function Selection() {
  const planner = usePlanner()
  const { selected } = planner
  if (selected === null)
    return (
      <section className={s.selection} aria-label="Selected task">
        <p className={s.hint}>Select a task on the water or the shelf to see what you can do.</p>
      </section>
    )
  return (
    <section className={s.selection} aria-label="Selected task">
      <p className={s.selectedName}>
        <strong>{selected.title}</strong>
        <span>
          {selected.start === null ? "On the shelf" : span(selected.start, selected.minutes)},{" "}
          {CATEGORY_NAME[selected.category].toLowerCase()}
        </span>
      </p>
      <Toolbar.Root className={s.actions} aria-label={`Actions for ${selected.title}`}>
        {actionsFor(planner, selected).map(({ key, label, icon: Icon, run }) => (
          <Toolbar.Button key={key} onClick={run}>
            <Icon size={20} stroke={1.75} aria-hidden="true" />
            {label.replace(planner.words.waiting, "shelf")}
          </Toolbar.Button>
        ))}
      </Toolbar.Root>
    </section>
  )
}

function Chip({ task, drag }: { readonly task: Task; readonly drag: Drag }) {
  const planner = usePlanner()
  const ref = useLanding<HTMLLIElement>(task.id, null, FLOAT)
  const selected = planner.selected?.id === task.id
  return (
    <li
      ref={ref}
      className={s.chip}
      data-category={task.category}
      data-selected={selected ? "" : undefined}
      data-done={task.done ? "" : undefined}
      data-held={drag.dragged?.id === task.id ? "" : undefined}
      {...drag.handle(task)}
    >
      <button
        type="button"
        data-task={task.id}
        aria-pressed={selected}
        onClick={() => planner.select(selected ? null : task.id)}
      >
        {task.done ? (
          <IconCheck size={18} stroke={2.25} aria-hidden="true" />
        ) : (
          <Mark category={task.category} />
        )}
        <span className={s.chipName}>{task.title}</span>
        <span className="sr-only">
          , {CATEGORY_NAME[task.category]}
          {task.done ? ", done" : ""},
        </span>
        <span className={s.chipLength}>{duration(task.minutes)}</span>
      </button>
    </li>
  )
}

function Shelf({
  drag,
  shelf,
}: {
  readonly drag: Drag
  readonly shelf: RefObject<HTMLElement | null>
}) {
  const { waiting } = usePlanner()
  return (
    <section
      className={s.shelf}
      ref={shelf}
      aria-labelledby="shelf-title"
      data-over={drag.overWaiting ? "" : undefined}
    >
      <h2 id="shelf-title">Waiting on the shelf</h2>
      {waiting.length === 0 ? (
        <p className={s.hint}>The shelf is empty. Add a task, or bring one back from the water.</p>
      ) : (
        <ul>
          {waiting.map((task) => (
            <Chip key={task.id} task={task} drag={drag} />
          ))}
        </ul>
      )}
    </section>
  )
}

function FocusCard() {
  const planner = usePlanner()
  const { subject, focusTask, running, left: remaining } = planner
  const control = focusControl(planner)
  const share =
    subject === null ? 0 : Math.min(100, (planner.focusedOn(subject.id) / subject.minutes) * 100)
  return (
    <section className={s.focus} id="focus" aria-labelledby="focus-title">
      <div className={s.focusHead}>
        <h2 id="focus-title">{subject?.title ?? "Nothing to focus on yet"}</h2>
        <p>
          {subject === null
            ? "Pick a task from the shelf or the water."
            : subject.start === null
              ? `${duration(subject.minutes)}, on the shelf`
              : `Planned ${span(subject.start, subject.minutes)}`}
        </p>
      </div>
      <div className={s.basin} data-running={running ? "" : undefined}>
        <Progress.Root value={Math.round(share)} aria-label="Focused so far">
          <Progress.Track
            className={s.basinWater}
            style={{ transform: `translateX(${share - 100}%)` }}
            data-empty={share === 0 ? "" : undefined}
          />
        </Progress.Root>
        <p className={s.timer} role="timer" aria-label="Time left">
          {subject === null ? "00:00" : countdown(remaining)}
        </p>
        <span className={s.state}>
          {running
            ? remaining < 0
              ? "Past the plan"
              : "The tide is rising"
            : focusTask === null
              ? "Ready"
              : "Paused"}
        </span>
      </div>
      <div className={s.controls}>
        <Button className={s.start} disabled={control.disabled} onClick={control.run}>
          <control.icon size={20} stroke={1.75} aria-hidden="true" />
          {control.label}
        </Button>
        <Button className={s.stop} disabled={focusTask === null} onClick={planner.stop}>
          <IconPlayerStop size={20} stroke={1.75} aria-hidden="true" />
          Stop
        </Button>
      </div>
    </section>
  )
}

const CHART = { width: 560, height: 200, top: 16 } as const

/** A line through the points that never swings past them, so the swell stays true to the days. */
const swell = (points: ReadonlyArray<readonly [number, number]>) =>
  points
    .map(([x, y], index) => {
      const before = points[index - 1]
      if (before === undefined) return `M${x},${y}`
      const middle = (before[0] + x) / 2
      return `C${middle},${before[1]} ${middle},${y} ${x},${y}`
    })
    .join(" ")

function Swell({ week }: { readonly week: ReadonlyArray<PastDay> }) {
  const most = Math.max(...week.map((day) => Math.max(day.planned, day.focused)))
  const step = CHART.width / week.length
  const line = (value: (day: PastDay) => number) => {
    const y = (day: PastDay) => CHART.height - (value(day) / most) * (CHART.height - CHART.top)
    const points = week.map((day, index) => [step * (index + 0.5), y(day)] as const)
    const [first, last] = [points[0], points.at(-1)]
    if (first === undefined || last === undefined) return []
    return [[0, first[1]] as const, ...points, [CHART.width, last[1]] as const]
  }
  const focused = line((day) => day.focused)
  return (
    <div className={s.chart}>
      <svg
        viewBox={`0 0 ${CHART.width} ${CHART.height}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          className={s.swell}
          d={`${swell(focused)} L${CHART.width},${CHART.height} L0,${CHART.height} Z`}
        />
        <path className={s.swellLine} d={swell(focused)} />
        <path className={s.planLine} d={swell(line((day) => day.planned))} />
      </svg>
      <ol className={s.chartDays} aria-hidden="true">
        {week.map((day) => (
          <li key={day.key}>{day.short}</li>
        ))}
      </ol>
      <ul className={s.legend} aria-hidden="true">
        <li>Focused</li>
        <li data-plan="">Planned</li>
      </ul>
    </div>
  )
}

function WeekSheet() {
  const { week } = usePlanner()
  const container = useContainer()
  const totals = weekTotals(week)
  return (
    <Dialog.Root>
      <Dialog.Trigger className={s.quietPill}>Last week</Dialog.Trigger>
      <Dialog.Portal container={container}>
        <Dialog.Backdrop data-part="backdrop" className={s.sheetBackdrop} />
        <Dialog.Popup className={s.sheet}>
          <div className={s.sheetHead}>
            <Dialog.Title>Last week</Dialog.Title>
            <Dialog.Close className={s.round} aria-label="Close last week">
              <IconX size={22} stroke={1.75} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Description className={s.summary}>
            <strong>{duration(totals.focused)}</strong> of focus, out of {duration(totals.planned)}{" "}
            planned. {totals.done} of {totals.tasks} tasks done
            {totals.best === undefined ? "" : `, and ${totals.best.long} ran highest`}.
          </Dialog.Description>
          <Swell week={week} />
          <table className={s.days}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Planned</th>
                <th scope="col">Focused</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody>
              {week.map((day) => (
                <tr key={day.key}>
                  <th scope="row">{day.long}</th>
                  <td>{duration(day.planned)}</td>
                  <td>{duration(day.focused)}</td>
                  <td>
                    {day.done} of {day.tasks.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
