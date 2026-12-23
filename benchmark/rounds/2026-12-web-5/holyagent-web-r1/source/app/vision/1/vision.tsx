"use client"

import { Button } from "@base-ui/react/button"
import { Progress } from "@base-ui/react/progress"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconCalendarPlus, IconCheck, IconPlayerStop, IconPlus } from "@tabler/icons-react"
import { type CSSProperties, type RefObject, useEffect, useRef, useState } from "react"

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
import { Shell, TaskMenu, usePlacingInView } from "../../tide/parts"
import { actionsFor, focusControl, usePlanner } from "../../tide/planner"
import { clock, countdown, duration, span } from "../../tide/time"

import s from "./vision.module.css"

const HOUR_PX = 80
const PX = HOUR_PX / 60
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, index) => 6 + index)
const SLIDE = { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" }

const top = (minute: number) => (minute - DAY_START) * PX

type Pane = "inbox" | "day" | "focus" | "week"

const PANES: ReadonlyArray<readonly [Pane, string]> = [
  ["inbox", "Inbox"],
  ["day", "Day"],
  ["focus", "Focus"],
  ["week", "Week"],
]

function Mark({ category }: { readonly category: Category }) {
  return <i className={s.mark} data-category={category} aria-hidden="true" />
}

const markOf = (category: Category) => <Mark category={category} />

/** Vision 1, Grid: three open columns under a large date, one signal blue. */
export function GridVision() {
  return (
    <Shell
      className={s.root ?? ""}
      words={{ waiting: "the inbox", day: "the timeline", place: "Schedule" }}
      mark={markOf}
    >
      <Page />
    </Shell>
  )
}

function Page() {
  const planner = usePlanner()
  const [pane, setPane] = useState<Pane>("day")
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const inbox = useRef<HTMLElement>(null)

  const drag = useDrag({
    scroller,
    onStart: () => setPane("day"),
    locate: ({ x, y }, task, grab) => {
      const box = track.current?.getBoundingClientRect()
      const view = scroller.current?.getBoundingClientRect()
      if (box !== undefined && view !== undefined && x > view.left && x < view.right)
        if (y > view.top - 24 && y < view.bottom + 24)
          return DAY_START + (y - (task.start === null ? 16 : grab.y) - box.top) / PX
      const list = inbox.current?.getBoundingClientRect()
      return list !== undefined && x > list.left && x < list.right && y > list.top
        ? "waiting"
        : null
    },
  })

  const view = pane === "week" ? "week" : "day"
  const switchTo = (value: ReadonlyArray<string>) => {
    const next = PANES.find(([key]) => key === value[0])
    if (next !== undefined) setPane(next[0])
  }
  const placingId = planner.placing?.task.id
  const [shownFor, setShownFor] = useState<string | undefined>(undefined)
  // Placing happens on the timeline, so a phone turns to it.
  if (placingId !== shownFor) {
    setShownFor(placingId)
    if (placingId !== undefined) setPane("day")
  }

  return (
    <>
      <header className={s.header}>
        <h1 className={s.date}>
          {planner.today.toLocaleDateString("en-GB", { weekday: "long" })} {planner.today.getDate()}
          <span>
            {planner.today.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
          </span>
        </h1>
        <dl className={s.totals}>
          <div>
            <dt>Planned</dt>
            <dd>{duration(planner.totals.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{duration(planner.totals.focused)}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {planner.totals.done} of {planner.totals.tasks}
            </dd>
          </div>
        </dl>
        <div className={s.tools}>
          <ToggleGroup
            className={s.switch}
            aria-label="View"
            value={[view]}
            onValueChange={switchTo}
          >
            <Toggle value="day">Day</Toggle>
            <Toggle value="week">Week</Toggle>
          </ToggleGroup>
          <Button className={s.add} onClick={() => planner.openEditor(null)}>
            <IconPlus size={18} aria-hidden="true" />
            Add task
          </Button>
        </div>
      </header>

      <main className={s.main} data-pane={pane}>
        {view === "week" ? (
          <Week />
        ) : (
          <div className={s.columns}>
            <Inbox drag={drag} sectionRef={inbox} />
            <Day drag={drag} scroller={scroller} track={track} shown={pane === "day"} />
            <Focus />
          </div>
        )}
      </main>

      <ToggleGroup className={s.tabs} aria-label="Sections" value={[pane]} onValueChange={switchTo}>
        {PANES.map(([key, label]) => (
          <Toggle key={key} value={key}>
            {label}
            {key === "focus" && planner.focusTask !== null ? (
              <span className={s.tabTimer}>{countdown(planner.left)}</span>
            ) : null}
          </Toggle>
        ))}
      </ToggleGroup>

      {drag.dragged === null ? null : (
        <div className={s.ghost} ref={drag.ghostRef} aria-hidden="true">
          <Mark category={drag.dragged.category} />
          {drag.dragged.title}
        </div>
      )}
    </>
  )
}

function InboxRow({ task, drag }: { readonly task: Task; readonly drag: Drag }) {
  const planner = usePlanner()
  const ref = useLanding<HTMLLIElement>(task.id, null, SLIDE)
  return (
    <li
      ref={ref}
      className={s.row}
      data-selected={planner.selected?.id === task.id ? "" : undefined}
      data-held={drag.dragged?.id === task.id ? "" : undefined}
      data-done={task.done ? "" : undefined}
      {...drag.handle(task)}
    >
      <button
        type="button"
        className={s.rowMain}
        data-task={task.id}
        aria-pressed={planner.selected?.id === task.id}
        onClick={() => planner.select(task.id)}
      >
        <Mark category={task.category} />
        <span className={s.name}>{task.title}</span>
        <span className={s.meta}>
          {CATEGORY_NAME[task.category]}, {duration(task.minutes)}
          {task.done ? ", done" : ""}
        </span>
      </button>
      <Button
        className={s.icon}
        aria-label={`Schedule ${task.title}`}
        title="Schedule"
        onClick={() => planner.beginPlacing(task.id)}
      >
        <IconCalendarPlus size={18} aria-hidden="true" />
      </Button>
      <TaskMenu task={task} className={s.icon} />
    </li>
  )
}

function Inbox({
  drag,
  sectionRef,
}: {
  readonly drag: Drag
  readonly sectionRef: RefObject<HTMLElement | null>
}) {
  const { waiting } = usePlanner()
  return (
    <section
      ref={sectionRef}
      className={s.inbox}
      aria-labelledby="inbox-title"
      data-over={drag.overWaiting ? "" : undefined}
    >
      <div className={s.head}>
        <h2 id="inbox-title">Inbox</h2>
        <span>{waiting.length} waiting</span>
      </div>
      {waiting.length === 0 ? (
        <p className={s.empty}>Everything is scheduled. Add a task, or drag one back here.</p>
      ) : (
        <ul className={s.list}>
          {waiting.map((task) => (
            <InboxRow key={task.id} task={task} drag={drag} />
          ))}
        </ul>
      )}
    </section>
  )
}

function Block({ task, drag }: { readonly task: Task; readonly drag: Drag }) {
  const planner = usePlanner()
  const ref = useLanding<HTMLLIElement>(task.id, task.start, SLIDE)
  const start = task.start ?? 0
  const selected = planner.selected?.id === task.id
  const inFocus = planner.focusTask?.id === task.id
  return (
    <li
      ref={ref}
      className={s.block}
      style={{ top: top(start), height: task.minutes * PX }}
      data-short={task.minutes < 45 ? "" : undefined}
      data-selected={selected ? "" : undefined}
      data-focus={inFocus ? "" : undefined}
      data-done={task.done ? "" : undefined}
      data-held={drag.dragged?.id === task.id ? "" : undefined}
      {...drag.handle(task)}
    >
      <button
        type="button"
        className={s.blockMain}
        data-task={task.id}
        aria-pressed={selected}
        onClick={() => planner.select(task.id)}
      >
        <Mark category={task.category} />
        <span className={s.name}>{task.title}</span>
        <span className={s.meta}>
          <span className="sr-only">{`${span(start, task.minutes)}, `}</span>
          {CATEGORY_NAME[task.category]}, {duration(task.minutes)}
          {task.done ? ", done" : inFocus ? `, ${countdown(planner.left)} left` : ""}
        </span>
        {task.done ? <IconCheck className={s.check} size={16} aria-hidden="true" /> : null}
      </button>
      <TaskMenu task={task} className={s.icon} />
    </li>
  )
}

function Day({
  drag,
  scroller,
  track,
  shown,
}: {
  readonly drag: Drag
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly track: RefObject<HTMLDivElement | null>
  readonly shown: boolean
}) {
  const planner = usePlanner()
  const { now } = planner
  const { preview } = drag

  // The timeline opens a little before the present moment.
  const [openAt] = useState(now)
  useEffect(() => {
    if (shown) scroller.current?.scrollTo({ top: top(openAt) - 160 })
  }, [scroller, openAt, shown])

  usePlacingInView((start) => {
    const view = scroller.current
    if (view === null) return
    const at = top(start)
    if (at < view.scrollTop + 40 || at > view.scrollTop + view.clientHeight - 200)
      scrollSmoothly(view, { top: at - 120 })
  })

  return (
    <section className={s.day} aria-labelledby="day-title">
      <div className={s.head}>
        <h2 id="day-title">Day</h2>
        <Button
          className={s.link}
          onClick={() => scrollSmoothly(scroller.current, { top: top(now) - 160 })}
        >
          Jump to now
        </Button>
      </div>
      <div className={s.scroller} ref={scroller}>
        <div
          className={s.track}
          ref={track}
          style={{ height: (DAY_END - DAY_START) * PX }}
          data-placing={planner.placing === null ? undefined : ""}
        >
          <div className={s.hours} aria-hidden="true">
            {HOURS.map((hour) => (
              <span key={hour} style={{ top: top(hour * 60) }}>
                {clock(hour * 60)}
              </span>
            ))}
          </div>
          <div className={s.lane} aria-hidden="true">
            {planner.sessions.map(({ taskId, from, to }) => (
              <i
                key={`${taskId}-${from}`}
                data-running={to === null ? "" : undefined}
                style={{ top: top(from), height: Math.max(2, ((to ?? now) - from) * PX) }}
              />
            ))}
          </div>
          <div className={s.now} style={{ top: top(now) }}>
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
              style={{ top: top(preview.start), height: preview.task.minutes * PX }}
              aria-hidden="true"
            >
              {previewLabel(preview)}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

function Focus() {
  const planner = usePlanner()
  const { subject, selected, focusTask, running, left } = planner
  const control = focusControl(planner)
  const reading = subject === null ? "00:00" : countdown(left)
  const share =
    subject === null ? 0 : Math.min(100, (planner.focusedOn(subject.id) / subject.minutes) * 100)
  const listed = selected ?? subject
  return (
    <section className={s.focus} aria-labelledby="focus-title">
      <div className={s.head}>
        <h2 id="focus-title">Focus</h2>
        <span>{running ? "Running" : focusTask === null ? "Ready" : "Paused"}</span>
      </div>
      <p
        className={s.timer}
        role="timer"
        aria-label="Time left"
        data-running={running ? "" : undefined}
        style={{ "--chars": reading.length } as CSSProperties}
      >
        {reading}
      </p>
      <Progress.Root className={s.progress} value={Math.round(share)} aria-label="Focused so far">
        <Progress.Track className={s.progressTrack}>
          <i
            className={s.progressBand}
            data-running={running ? "" : undefined}
            style={{ transform: `scaleX(${share / 100})` }}
          />
        </Progress.Track>
      </Progress.Root>
      <div className={s.subject}>
        {subject === null ? (
          <p className={s.empty}>Pick a task from the inbox or the day to focus on it.</p>
        ) : (
          <>
            <p className={s.subjectName}>{subject.title}</p>
            <p className={s.meta}>
              {duration(planner.focusedOn(subject.id))} of {duration(subject.minutes)} focused
            </p>
          </>
        )}
      </div>
      <div className={s.controls}>
        <Button className={s.start} disabled={control.disabled} onClick={control.run}>
          <control.icon size={18} aria-hidden="true" />
          {control.label}
        </Button>
        <Button className={s.stop} disabled={focusTask === null} onClick={planner.stop}>
          <IconPlayerStop size={18} aria-hidden="true" />
          Stop
        </Button>
      </div>
      {listed === null ? null : (
        <div className={s.selected}>
          <h3>
            <Mark category={listed.category} />
            {listed.title}
          </h3>
          <p className={s.meta}>
            {CATEGORY_NAME[listed.category]},{" "}
            {listed.start === null ? "not scheduled" : span(listed.start, listed.minutes)}
          </p>
          <ul>
            {actionsFor(planner, listed)
              .filter(({ key }) => key !== "focus" || listed.id !== subject?.id)
              .map(({ key, label, icon: Icon, run }) => (
                <li key={key}>
                  <Button onClick={run}>
                    <Icon size={18} aria-hidden="true" />
                    {label}
                  </Button>
                </li>
              ))}
          </ul>
        </div>
      )}
    </section>
  )
}

/** A day of the week drawn to its length: the plan as an outline, the focus filled in. */
function Bar({ day, longest }: { readonly day: PastDay; readonly longest: number }) {
  return (
    <span className={s.bar} aria-hidden="true">
      <i style={{ width: `${(day.planned / longest) * 100}%` }} />
      <b style={{ width: `${(day.focused / longest) * 100}%` }} />
    </span>
  )
}

function Week() {
  const { week } = usePlanner()
  const totals = weekTotals(week)
  const longest = Math.max(...week.map((day) => Math.max(day.planned, day.focused)))
  const share = (day: { readonly focused: number; readonly planned: number }) =>
    `${Math.round((day.focused / day.planned) * 100)}%`
  return (
    <div className={s.week}>
      <section className={s.weekTable} aria-labelledby="week-title">
        <div className={s.head}>
          <h2 id="week-title">Last seven days</h2>
          <span>
            {week[0]?.date} to {week.at(-1)?.date}
          </span>
        </div>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className={s.barHead}>
                Focused, against the plan
              </th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col" className={s.wide}>
                Share
              </th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {week.map((day, index) => (
              <tr key={day.key} style={{ "--row": index } as CSSProperties}>
                <th scope="row">
                  <span className={s.wide}>{day.long}</span>
                  <span className={s.narrow}>{day.short}</span>
                  <span className={s.rowDate}>{day.date}</span>
                  <Bar day={day} longest={longest} />
                </th>
                <td className={s.barCell}>
                  <span className="sr-only">{share(day)} of the plan</span>
                  <Bar day={day} longest={longest} />
                </td>
                <td>{duration(day.planned)}</td>
                <td>{duration(day.focused)}</td>
                <td className={s.wide}>{share(day)}</td>
                <td>
                  {day.done} of {day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td className={s.barCell}>{share(totals)} of the plan</td>
              <td>{duration(totals.planned)}</td>
              <td>{duration(totals.focused)}</td>
              <td className={s.wide}>{share(totals)}</td>
              <td>
                {totals.done} of {totals.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section className={s.categories} aria-labelledby="categories-title">
        <div className={s.head}>
          <h2 id="categories-title">Where the focus went</h2>
        </div>
        <ul>
          {totals.byCategory.map(({ category, focused }) => (
            <li key={category}>
              <Mark category={category} />
              <span>{CATEGORY_NAME[category]}</span>
              <span>{Math.round((focused / totals.focused) * 100)}%</span>
              <span>{duration(focused)}</span>
            </li>
          ))}
        </ul>
        {totals.best === undefined ? null : (
          <p className={s.note}>
            {totals.best.long} held the most focus: {duration(totals.best.focused)} of{" "}
            {duration(totals.best.planned)} planned.
          </p>
        )}
      </section>
    </div>
  )
}
