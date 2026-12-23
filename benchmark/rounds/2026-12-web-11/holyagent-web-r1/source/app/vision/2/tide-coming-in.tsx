"use client"

import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import {
  IconArrowBarToDown,
  IconArrowsMoveHorizontal,
  IconBrush,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconGripVertical,
  IconHome,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconReceipt,
  IconRipple,
  IconSwimming,
  IconTrash,
  IconUsers,
  IconX,
} from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"

import { vars } from "../../tide/css"
import { TODAY } from "../../tide/data"
import {
  type Category,
  CATEGORY_NAMES,
  clock,
  countdown,
  DAY_MINUTES,
  DAY_START,
  fraction,
  HOURS,
  length,
  type ScheduledTask,
  span,
  type Task,
} from "../../tide/model"
import { FastClock, NoticeLine, PlacingBar } from "../../tide/parts"
import { CLOSED, type Editor, TaskDialog } from "../../tide/task-dialog"
import { type Day, useDay } from "../../tide/use-day"
import { type Planner, prefersLessMotion, slideFrom, usePlanner } from "../../tide/use-planner"
import { reviewWeek, type Week, WEEK_SPAN } from "../../tide/week"
import { literata, sourceSans } from "./fonts"

import styles from "./tide-coming-in.module.css"

const THEME = `${literata.variable} ${sourceSans.variable} ${styles.theme}`

const ICONS = {
  studio: IconBrush,
  admin: IconReceipt,
  people: IconUsers,
  body: IconSwimming,
  home: IconHome,
} as const

function Mark({ category }: { readonly category: Category }) {
  const Icon = ICONS[category]
  return (
    <span className={styles.mark} data-category={category}>
      <Icon aria-hidden="true" />
    </span>
  )
}

interface PartProps {
  readonly day: Day
  readonly planner: Planner
}

/** A task afloat on the water, as wide as it is long. */
function Block({ day, planner, task }: PartProps & { readonly task: ScheduledTask }) {
  const live = day.focus.task?.id === task.id && day.focus.active
  return (
    <li
      {...planner.draggable(task)}
      className={styles.block}
      data-category={task.category}
      data-done={task.done || undefined}
      data-selected={day.selectedId === task.id || undefined}
      data-narrow={task.minutes < 30 || undefined}
      style={vars({ "--at": fraction(task.start), "--size": task.minutes / DAY_MINUTES })}
    >
      <Button
        className={styles.blockName}
        data-focus={task.id}
        aria-pressed={day.selectedId === task.id}
        onClick={() => day.select(task.id)}
      >
        {task.done ? (
          <span className={styles.mark}>
            <IconCheck aria-label="Done:" />
          </span>
        ) : (
          <Mark category={task.category} />
        )}
        <b>{task.title}</b>
        <small>{live ? `${countdown(day.focus.left)} left` : span(task.start, task.minutes)}</small>
      </Button>
      {!task.done && (
        <Button
          className={styles.grip}
          data-grip=""
          aria-label={`Move ${task.title}`}
          onClick={() => planner.place(task)}
        >
          <IconGripVertical aria-hidden="true" />
        </Button>
      )}
    </li>
  )
}

function River({
  day,
  planner,
  water,
  scroller,
}: PartProps & {
  readonly water: React.RefObject<HTMLDivElement | null>
  readonly scroller: React.RefObject<HTMLDivElement | null>
}) {
  const { preview } = planner
  const smooth = () => (prefersLessMotion() ? "instant" : "smooth")
  const toNow = (behavior: ScrollBehavior) => {
    const area = scroller.current
    if (area === null) return
    area.scrollTo({
      left: fraction(day.minute) * area.scrollWidth - area.clientWidth * 0.3,
      behavior,
    })
  }
  const drift = (hours: number) => {
    const area = scroller.current
    area?.scrollBy({ left: (hours * area.scrollWidth) / (DAY_MINUTES / 60), behavior: smooth() })
  }
  // The river opens at the present moment, once.
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    toNow("instant")
  })

  return (
    <section className={styles.river} aria-label="The day">
      <div className={styles.steer}>
        <Button onClick={() => drift(-2)}>
          <IconChevronLeft aria-hidden="true" />
          Earlier
        </Button>
        <Button onClick={() => toNow(smooth())}>Now</Button>
        <Button onClick={() => drift(2)}>
          Later
          <IconChevronRight aria-hidden="true" />
        </Button>
        <NoticeLine
          day={day}
          planner={planner}
          className={styles.notice}
          idle={<p>Drag a task from the shelf onto the water.</p>}
        />
      </div>
      <div className={styles.band}>
        <div className={styles.scroller} ref={scroller}>
          {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the preview takes the keys */}
          <div
            className={styles.water}
            ref={water}
            onClick={(event) => planner.placeAt(event.clientX, event.clientY)}
          >
            <div aria-hidden="true">
              {HOURS.map((hour) => (
                <span
                  key={hour}
                  className={styles.hour}
                  style={vars({ "--at": fraction(hour * 60) })}
                >
                  {clock(hour * 60)}
                </span>
              ))}
              <div className={styles.surface} />
              {day.sessions.map((session) => (
                <div
                  key={`${session.taskId}-${session.start}`}
                  className={styles.deep}
                  style={vars({
                    "--at": fraction(session.start / 60),
                    "--size": (session.end - session.start) / 60 / DAY_MINUTES,
                  })}
                >
                  <div className={styles.surface} />
                </div>
              ))}
            </div>
            <ul className={styles.blocks}>
              {day.scheduled.map((task) => (
                <Block key={task.id} day={day} planner={planner} task={task} />
              ))}
            </ul>
            {preview !== null && (
              <div
                {...planner.placingProps}
                className={styles.preview}
                data-blocked={preview.blocker !== null || undefined}
                style={vars({
                  "--at": fraction(preview.start),
                  "--size": preview.task.minutes / DAY_MINUTES,
                })}
              >
                <time>{preview.blocker === null ? clock(preview.start) : "Taken"}</time>
              </div>
            )}
            <div className={styles.shallows} aria-hidden="true" />
            <div className={styles.now} style={vars({ "--at": fraction(day.minute) })}>
              <time aria-label={`Now ${clock(day.minute)}`}>{clock(day.minute)}</time>
            </div>
          </div>
        </div>
        <PlacingBar planner={planner} className={styles.placing} />
      </div>
    </section>
  )
}

/** What can be done with the selected task. Its row keeps its height, so nothing moves below it. */
function Actions({
  day,
  planner,
  edit,
}: PartProps & { readonly edit: (task: Task | null) => void }) {
  const { selected: task, focus } = day
  if (task === null) return <div className={styles.actions} />
  const timed = focus.active && focus.task?.id === task.id
  return (
    <section className={styles.actions} aria-label={`Selected: ${task.title}`}>
      <p>
        <strong>{task.title}</strong>
        <span>
          {task.start === null
            ? `On the shelf, ${length(task.minutes)}`
            : span(task.start, task.minutes)}
        </span>
      </p>
      <Button onClick={() => day.toggle(task.id)}>
        <IconCheck aria-hidden="true" />
        {task.done ? "Not done" : "Done"}
      </Button>
      {!task.done && !timed && (
        <Button onClick={() => day.start(task.id)}>
          <IconPlayerPlayFilled aria-hidden="true" />
          Focus
        </Button>
      )}
      {!task.done && (
        <Button onClick={() => planner.place(task)}>
          <IconArrowsMoveHorizontal aria-hidden="true" />
          {task.start === null ? "Set afloat" : "Move"}
        </Button>
      )}
      {!task.done && task.start !== null && (
        <Button onClick={() => day.unschedule(task.id)}>
          <IconArrowBarToDown aria-hidden="true" />
          To the shelf
        </Button>
      )}
      <Button onClick={() => edit(task)}>
        <IconPencil aria-hidden="true" />
        Edit
      </Button>
      <Button onClick={() => planner.remove(task)}>
        <IconTrash aria-hidden="true" />
        Remove
      </Button>
    </section>
  )
}

function Shelf({ day, planner }: PartProps) {
  return (
    <section className={styles.shelf} data-drop="waiting" aria-labelledby="shelf-title">
      <h2 id="shelf-title">
        On the shelf <span>{day.open} waiting</span>
      </h2>
      {day.waiting.length === 0 && <p>The shelf is empty. The whole day is afloat.</p>}
      <ul>
        {day.waiting.map((task) => (
          <li
            key={task.id}
            {...planner.draggable(task)}
            className={styles.chip}
            data-done={task.done || undefined}
            data-selected={day.selectedId === task.id || undefined}
          >
            <Button
              data-focus={task.id}
              aria-pressed={day.selectedId === task.id}
              onClick={() => day.select(task.id)}
            >
              <Mark category={task.category} />
              <b>{task.title}</b>
              <span>{length(task.minutes)}</span>
            </Button>
            {!task.done && (
              <Button
                className={styles.grip}
                data-grip=""
                aria-label={`Set ${task.title} afloat`}
                onClick={() => planner.place(task)}
              >
                <IconGripVertical aria-hidden="true" />
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function FocusCard({ day }: { readonly day: Day }) {
  const { focus } = day
  const { task } = focus
  if (task === null)
    return (
      <section className={styles.focus} aria-label="Focus">
        <h2>Nothing to focus on yet</h2>
        <p>Pick a task on the water or the shelf.</p>
      </section>
    )
  const running = focus.status === "running"
  return (
    <section className={styles.focus} aria-labelledby="focus-title">
      <h2 id="focus-title">{task.title}</h2>
      <p>
        <Mark category={task.category} />
        {CATEGORY_NAMES[task.category]},{" "}
        {task.start === null ? length(task.minutes) : span(task.start, task.minutes)}
      </p>
      <div className={styles.basin} data-running={running || undefined}>
        <div
          className={styles.fill}
          style={vars({ "--share": focus.progress })}
          aria-hidden="true"
        />
        <div className={styles.timer} role="timer" aria-label="Time left">
          {countdown(focus.left)}
        </div>
        <span>
          {focus.status === "up"
            ? "Time is up"
            : focus.status === "paused"
              ? "paused, of "
              : "left of "}
          {focus.status !== "up" && <span className={styles.whole}>{length(task.minutes)}</span>}
        </span>
      </div>
      <div className={styles.controls}>
        <Button className={styles.primary} data-focus="primary" onClick={focus.primary?.run}>
          {running ? (
            <IconPlayerPauseFilled aria-hidden="true" />
          ) : focus.status === "up" || task.done ? (
            <IconCheck aria-hidden="true" />
          ) : (
            <IconPlayerPlayFilled aria-hidden="true" />
          )}
          {focus.primary?.label}
        </Button>
        {focus.status === "up" ? (
          <Button className={styles.second} onClick={focus.extend}>
            <IconPlus aria-hidden="true" />
            15 min
          </Button>
        ) : (
          <Button
            className={styles.second}
            disabled={!focus.active}
            focusableWhenDisabled
            onClick={focus.stop}
          >
            <IconPlayerStopFilled aria-hidden="true" />
            Stop
          </Button>
        )}
        <FastClock day={day} className={styles.fast} />
      </div>
    </section>
  )
}

const CHART = { width: 480, height: 200, base: 168, top: 24, side: 28 } as const

/** A smooth line through the days: level at each one, so the week reads as a swell. */
const swell = (points: ReadonlyArray<readonly [number, number]>) =>
  points
    .map(([x, y], index) => {
      const before = points[index - 1]
      if (before === undefined) return `M${x},${y}`
      const middle = (before[0] + x) / 2
      return `C${middle},${before[1]} ${middle},${y} ${x},${y}`
    })
    .join(" ")

function Swell({ week }: { readonly week: Week }) {
  const most = Math.max(...week.days.map((entry) => Math.max(entry.planned, entry.focused)))
  const step = (CHART.width - CHART.side * 2) / (week.days.length - 1)
  const point = (value: number, index: number) =>
    [CHART.side + index * step, CHART.base - (value / most) * (CHART.base - CHART.top)] as const
  const focused = week.days.map((entry, index) => point(entry.focused, index))
  const planned = week.days.map((entry, index) => point(entry.planned, index))
  return (
    <figure className={styles.swell}>
      <svg viewBox={`0 0 ${CHART.width} ${CHART.height}`} aria-hidden="true">
        <g className={styles.rise}>
          <path
            className={styles.area}
            d={`${swell(focused)} L${CHART.width - CHART.side},${CHART.base} L${CHART.side},${CHART.base} Z`}
          />
          <path className={styles.crest} d={swell(focused)} />
        </g>
        <path className={styles.plan} d={swell(planned)} />
        {week.days.map((entry, index) => (
          <g key={entry.day}>
            <circle cx={focused[index]?.[0]} cy={focused[index]?.[1]} r="4.5" />
            <text x={CHART.side + index * step} y={CHART.height - 6}>
              {entry.short}
            </text>
          </g>
        ))}
      </svg>
      <figcaption>
        <span>
          <i data-kind="focused" /> Focused
        </span>
        <span>
          <i data-kind="planned" /> Planned
        </span>
      </figcaption>
    </figure>
  )
}

function WeekSheet({ day }: { readonly day: Day }) {
  const week = reviewWeek(day.tasks)
  return (
    <Dialog.Portal>
      <Dialog.Backdrop className={`${THEME} ${styles.veil}`} />
      <Dialog.Popup className={`${THEME} ${styles.sheet}`}>
        <div className={styles.sheetHead}>
          <Dialog.Title>The week</Dialog.Title>
          <Dialog.Close className={styles.round} aria-label="Close the week">
            <IconX aria-hidden="true" />
          </Dialog.Close>
        </div>
        <Dialog.Description>
          {WEEK_SPAN}. {length(week.focused)} focused of {length(week.planned)} planned, and{" "}
          {week.done} of {week.count} tasks done. {week.best.name} was the high tide.
        </Dialog.Description>
        <Swell week={week} />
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
            {week.days.map((entry) => (
              <tr key={entry.day}>
                <th scope="row">
                  {entry.name} {entry.day}
                </th>
                <td>{length(entry.focused)}</td>
                <td>{length(entry.planned)}</td>
                <td>
                  {entry.done} of {entry.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3>Where the focus went</h3>
        <ul className={styles.went}>
          {week.categories.map(({ category, focused }) => (
            <li key={category}>
              <Mark category={category} />
              {CATEGORY_NAMES[category]} <b>{length(focused)}</b>
            </li>
          ))}
        </ul>
      </Dialog.Popup>
    </Dialog.Portal>
  )
}

/** The river: the day's tasks afloat on it, the waiting ones on the shelf, the timer as a tide. */
export function TideComingIn() {
  const day = useDay()
  const [editor, setEditor] = useState<Editor>(CLOSED)
  const water = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)

  const planner = usePlanner(day, {
    locate: (x, y) => {
      const area = scroller.current?.getBoundingClientRect()
      const box = water.current?.getBoundingClientRect()
      if (!area || !box) return null
      if (x < area.left || x > area.right || y < area.top || y > area.bottom) return null
      return DAY_START + ((x - box.left) / box.width) * DAY_MINUTES
    },
    hold: (task) => Math.min(task.minutes / 2, 15),
    reach: 45,
    scroller: () => scroller.current,
    land: (element, from) =>
      slideFrom(element, from, { duration: 700, easing: "cubic-bezier(0.25, 0.7, 0.25, 1)" }),
    // On a narrow screen the shelf runs past the band, so the band comes back into view.
    onDragStart: () => scroller.current?.scrollIntoView({ block: "nearest" }),
  })

  const edit = (task: Task | null) => setEditor({ open: true, task })
  const { drag } = planner
  const { focus, totals } = day

  return (
    <main className={`${THEME} ${styles.page}`}>
      <header className={styles.header}>
        <h1>
          {TODAY.weekday}, {TODAY.day} {TODAY.month}
        </h1>
        <Dialog.Root>
          <Dialog.Trigger className={styles.pill}>
            <IconRipple aria-hidden="true" />
            Week in review
          </Dialog.Trigger>
          <WeekSheet day={day} />
        </Dialog.Root>
        <Button className={styles.pill} onClick={() => edit(null)}>
          <IconPlus aria-hidden="true" />
          Add task
        </Button>
        <div className={styles.plan}>
          <span className={styles.thread} aria-hidden="true">
            <i style={vars({ "--share": totals.share })} />
          </span>
          {length(Math.floor(totals.focused))} of {length(totals.planned)} focused
        </div>
      </header>

      <River day={day} planner={planner} water={water} scroller={scroller} />
      <Actions day={day} planner={planner} edit={edit} />
      <div className={styles.shore}>
        <Shelf day={day} planner={planner} />
        <FocusCard day={day} />
      </div>

      {focus.active && focus.task !== null && (
        <div className={styles.afloat}>
          <span>{focus.task.title}</span>
          <b>{countdown(focus.left)}</b>
          <Button className={styles.primary} onClick={focus.primary?.run}>
            {focus.primary?.label}
          </Button>
        </div>
      )}
      {drag !== null && (
        <div ref={planner.ghostRef} className={styles.ghost} aria-hidden="true">
          <Mark category={drag.task.category} />
          <b>{drag.task.title}</b>
        </div>
      )}
      <TaskDialog
        day={day}
        editor={editor}
        onClose={() => setEditor((was) => ({ ...was, open: false }))}
        theme={THEME}
        popup={styles.dialog}
        mark={(category) => <Mark category={category} />}
      />
    </main>
  )
}
