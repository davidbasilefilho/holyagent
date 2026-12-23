"use client"

import { Button } from "@base-ui/react/button"
import {
  IconArrowBackUp,
  IconArrowsMoveVertical,
  IconBottle,
  IconCheck,
  IconFriends,
  IconHome,
  IconMail,
  IconPalette,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRipple,
  IconStack2,
  IconTrash,
  IconYoga,
  IconChartBar,
} from "@tabler/icons-react"
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react"

import { vars } from "../../tide/css"
import { TODAY } from "../../tide/data"
import {
  type Category,
  CATEGORY_NAMES,
  clock,
  countdown,
  DAY_END,
  DAY_MINUTES,
  DAY_START,
  fraction,
  HOURS,
  length,
  type ScheduledTask,
  span,
  STEP,
  type Task,
} from "../../tide/model"
import { FastClock, NoticeLine, PlacingBar } from "../../tide/parts"
import { CLOSED, type Editor, TaskDialog } from "../../tide/task-dialog"
import { type Day, useDay } from "../../tide/use-day"
import { type Planner, prefersLessMotion, slideFrom, usePlanner } from "../../tide/use-planner"
import { reviewWeek } from "../../tide/week"
import { fredoka } from "./fonts"
import { across, HALF, line, pile, WATER } from "./stream"

import styles from "./pebbles.module.css"

const THEME = `${fredoka.variable} ${styles.theme}`

const VIEWS = ["pile", "stream", "jar", "week"] as const
type View = (typeof VIEWS)[number]
const VIEW_NAMES = { pile: "Pile", stream: "Stream", jar: "Jar", week: "Week" } as const
const VIEW_ICONS = {
  pile: IconStack2,
  stream: IconRipple,
  jar: IconBottle,
  week: IconChartBar,
} as const

const ICONS = {
  studio: IconPalette,
  admin: IconMail,
  people: IconFriends,
  body: IconYoga,
  home: IconHome,
} as const

/** A spring: it overshoots a little and settles. */
const SPRING =
  "linear(0, 0.035 2%, 0.281 7%, 0.723 13%, 0.938 17%, 1.077 20%, 1.115 24%, 1.12 27%, 1.1 31%, 1.04 38%, 0.99 46%, 0.98 54%, 0.997 68%, 1.003 80%, 1)"

/** How wide a pebble is for the time it takes. */
const breadth = (minutes: number) => Math.min(132, 36 + minutes * 0.62)

/** One of four outlines, always the same one for the same task. */
const shapeOf = (id: string) =>
  Array.from(id).reduce((total, letter) => total + letter.charCodeAt(0), 0) % 4

function Icon({ category }: { readonly category: Category }) {
  const Drawing = ICONS[category]
  return <Drawing aria-hidden="true" />
}

function Mark({ category }: { readonly category: Category }) {
  return (
    <span className={styles.mark} data-category={category}>
      <Icon category={category} />
    </span>
  )
}

interface PartProps {
  readonly day: Day
  readonly planner: Planner
}

/** The waiting pebbles. The ones that stay behind settle into the room a leaving one makes. */
function Tray({ day, planner, add }: PartProps & { readonly add: () => void }) {
  const list = useRef<HTMLUListElement>(null)
  const places = useRef(new Map<string, number>())
  const order = day.waiting.map((task) => task.id).join()
  useLayoutEffect(() => {
    const before = places.current
    const after = new Map<string, number>()
    for (const item of list.current?.children ?? []) {
      const id = item.getAttribute("data-item") ?? ""
      const top = (item as HTMLElement).offsetTop
      const moved = (before.get(id) ?? top) - top
      after.set(id, top)
      if (moved !== 0 && !prefersLessMotion())
        item.animate([{ transform: `translateY(${moved}px)` }, { transform: "none" }], {
          duration: 600,
          easing: SPRING,
        })
    }
    places.current = after
  }, [order])

  return (
    <section className={styles.tray} data-drop="waiting" aria-labelledby="pile-title">
      <h2 id="pile-title">
        The pile <span>{day.open} waiting</span>
      </h2>
      {day.waiting.length === 0 && <p>No pebbles left. They are all in the stream.</p>}
      <ul ref={list}>
        {day.waiting.map((task) => (
          <li
            key={task.id}
            data-item={task.id}
            data-done={task.done || undefined}
            data-selected={day.selectedId === task.id || undefined}
          >
            <div {...planner.draggable(task)} className={styles.waiting}>
              <Button
                className={styles.pebble}
                data-grip=""
                data-category={task.category}
                data-shape={shapeOf(task.id)}
                disabled={task.done}
                aria-label={`Set ${task.title} in the stream`}
                style={vars({
                  "--wide": `${breadth(task.minutes)}px`,
                  "--tall": `${breadth(task.minutes) * 0.74}px`,
                })}
                onClick={() => planner.place(task)}
              >
                {task.done ? <IconCheck aria-hidden="true" /> : <Icon category={task.category} />}
              </Button>
              <Button
                className={styles.card}
                data-focus={task.id}
                aria-pressed={day.selectedId === task.id}
                onClick={() => day.select(task.id)}
              >
                <b>{task.title}</b>
                <small>{length(task.minutes)}</small>
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <Button className={styles.add} onClick={add}>
        <IconPlus aria-hidden="true" />
        Add task
      </Button>
    </section>
  )
}

function Resting({ day, planner, task }: PartProps & { readonly task: ScheduledTask }) {
  const middle = task.start + task.minutes / 2
  const live = day.focus.active && day.focus.task?.id === task.id
  return (
    <li
      {...planner.draggable(task)}
      className={styles.resting}
      data-done={task.done || undefined}
      data-selected={day.selectedId === task.id || undefined}
      data-short={task.minutes < 45 || undefined}
      style={vars({
        "--at": fraction(task.start),
        "--size": task.minutes / DAY_MINUTES,
        "--across": across(middle),
        "--wide": `${breadth(task.minutes)}px`,
      })}
    >
      <Button
        className={styles.pebble}
        data-grip=""
        data-category={task.category}
        data-shape={shapeOf(task.id)}
        disabled={task.done}
        aria-label={`Move ${task.title}`}
        onClick={() => planner.place(task)}
      >
        {task.done ? <IconCheck aria-hidden="true" /> : <Icon category={task.category} />}
      </Button>
      <Button
        className={styles.card}
        data-focus={task.id}
        aria-pressed={day.selectedId === task.id}
        onClick={() => day.select(task.id)}
      >
        <b>{task.title}</b>
        <small>{live ? `${countdown(day.focus.left)} left` : span(task.start, task.minutes)}</small>
      </Button>
    </li>
  )
}

function Stream({
  day,
  planner,
  course,
  scroller,
}: PartProps & {
  readonly course: React.RefObject<HTMLDivElement | null>
  readonly scroller: React.RefObject<HTMLDivElement | null>
}) {
  const { preview } = planner
  const toNow = (behavior: ScrollBehavior) => {
    const area = scroller.current
    area?.scrollTo({
      top: fraction(day.minute) * area.scrollHeight - area.clientHeight * 0.3,
      behavior,
    })
  }
  // The stream opens at the present moment, once.
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    toNow("instant")
  })
  return (
    <section className={styles.stream} aria-labelledby="stream-title">
      <h2 id="stream-title">
        The day{" "}
        <Button onClick={() => toNow(prefersLessMotion() ? "instant" : "smooth")}>Go to now</Button>
      </h2>
      <div className={styles.scroller} ref={scroller}>
        {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the preview takes the keys */}
        <div
          className={styles.course}
          ref={course}
          onClick={(event) => planner.placeAt(event.clientX, event.clientY)}
        >
          <svg viewBox={`0 0 100 ${DAY_MINUTES}`} preserveAspectRatio="none" aria-hidden="true">
            <path className={styles.water} d={WATER} />
            <path className={styles.ripple} d={line(DAY_START, DAY_END, 9)} />
            <path className={styles.ripple} d={line(DAY_START, DAY_END, 2)} />
            {day.sessions.map((session) => (
              <path
                key={`${session.taskId}-${session.start}`}
                className={styles.wet}
                d={line(session.start / 60, session.end / 60, -HALF + 2.5)}
              />
            ))}
          </svg>
          <div aria-hidden="true">
            {HOURS.map((hour) => (
              <span
                key={hour}
                className={styles.hour}
                style={vars({
                  "--at": fraction(hour * 60),
                  "--bank": across(hour * 60) - HALF,
                })}
              >
                {clock(hour * 60)}
              </span>
            ))}
          </div>
          <ul>
            {day.scheduled.map((task) => (
              <Resting key={task.id} day={day} planner={planner} task={task} />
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
                "--across": across(preview.start + preview.task.minutes / 2),
                "--wide": `${breadth(preview.task.minutes)}px`,
              })}
            >
              <span className={styles.outline} />
              <span className={styles.tag}>
                {preview.blocker === null ? clock(preview.start) : "Taken"}
              </span>
            </div>
          )}
          <div
            className={styles.now}
            style={vars({ "--at": fraction(day.minute), "--bank": across(day.minute) - HALF })}
          >
            <time aria-label={`Now ${clock(day.minute)}`}>{clock(day.minute)}</time>
          </div>
        </div>
      </div>
      <PlacingBar planner={planner} className={styles.placing} />
    </section>
  )
}

/** The glass. A pebble goes in for each quarter hour that has begun, and the water keeps the time. */
function Glass({ day }: { readonly day: Day }) {
  const { focus } = day
  const { task } = focus
  const clip = useId()
  if (task === null) return null
  const total = task.minutes / STEP
  const begun = Math.min(total, Math.ceil(task.focused / (STEP * 60)))
  const count = focus.active ? Math.max(1, begun) : begun
  const running = focus.status === "running"
  return (
    <svg
      className={styles.glass}
      viewBox="0 0 220 288"
      data-running={running || undefined}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clip}>
          <path d="M44 34H176C176 54 200 58 200 84V244C200 264 188 276 168 276H52C32 276 20 264 20 244V84C20 58 44 54 44 34Z" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect className={styles.inside} width="220" height="288" />
        <g
          className={styles.level}
          style={{ transform: `translateY(${(276 - focus.progress * 214).toFixed(2)}px)` }}
        >
          <path
            className={styles.back}
            d="M-220 4C-165 -6 -165 -6 -110 4S-55 14 0 4S55 -6 110 4S165 14 220 4S275 -6 330 4S385 14 440 4V300H-220Z"
          />
          <path
            className={styles.front}
            d="M-220 6C-165 14 -165 14 -110 6S-55 -2 0 6S55 14 110 6S165 -2 220 6S275 14 330 6S385 -2 440 6V300H-220Z"
          />
        </g>
        {pile(total).map((rest, index) => (
          <g
            key={`${task.id}-${rest.x}-${rest.y}`}
            transform={`translate(${rest.x} ${rest.y}) rotate(${rest.tilt})`}
          >
            <ellipse
              className={index < count ? styles.settled : styles.missing}
              data-category={task.category}
              rx={rest.width / 2}
              ry={rest.height / 2}
              style={vars({ "--index": index })}
            />
          </g>
        ))}
      </g>
      <line className={styles.full} x1="30" x2="190" y1="62" y2="62" />
      <path
        className={styles.outlineGlass}
        d="M44 34H176C176 54 200 58 200 84V244C200 264 188 276 168 276H52C32 276 20 264 20 244V84C20 58 44 54 44 34Z"
      />
      <path className={styles.shine} d="M34 100V196" />
      <rect className={styles.lid} x="36" y="10" width="148" height="24" rx="10" />
    </svg>
  )
}

function Jar({ day, planner, edit }: PartProps & { readonly edit: (task: Task | null) => void }) {
  const { focus } = day
  const { task } = focus
  const subject = day.selected ?? task
  return (
    <section className={styles.jar} aria-labelledby="jar-title">
      <h2 id="jar-title">The jar</h2>
      {task === null ? (
        <p>Pick a pebble to put in the jar.</p>
      ) : (
        <>
          <Glass day={day} />
          <div className={styles.readout}>
            <p>{task.title}</p>
            <div className={styles.timer} role="timer" aria-label="Time left">
              {countdown(focus.left)}
            </div>
            <p>
              {
                {
                  idle: `${length(Math.floor(task.focused / 60))} of ${length(task.minutes)} done`,
                  running: "Filling up",
                  paused: "Paused",
                  up: "The jar is full",
                }[focus.status]
              }
            </p>
          </div>
          <div className={styles.controls}>
            <Button className={styles.primary} data-focus="primary" onClick={focus.primary?.run}>
              {focus.status === "running" ? (
                <IconPlayerPauseFilled aria-hidden="true" />
              ) : focus.status === "up" || task.done ? (
                <IconCheck aria-hidden="true" />
              ) : (
                <IconPlayerPlayFilled aria-hidden="true" />
              )}
              {focus.primary?.label}
            </Button>
            {focus.status === "up" ? (
              <Button onClick={focus.extend}>
                <IconPlus aria-hidden="true" />
                15 min
              </Button>
            ) : (
              <Button disabled={!focus.active} focusableWhenDisabled onClick={focus.stop}>
                <IconPlayerStopFilled aria-hidden="true" />
                Stop
              </Button>
            )}
          </div>
          <FastClock day={day} className={styles.fast} />
        </>
      )}
      {subject !== null && (
        <div className={styles.actions}>
          <h3>{subject.id === task?.id ? "This pebble" : subject.title}</h3>
          <div>
            {subject.id !== task?.id && !subject.done && (
              <Button onClick={() => day.start(subject.id)}>
                <IconPlayerPlayFilled aria-hidden="true" />
                Focus
              </Button>
            )}
            <Button onClick={() => day.toggle(subject.id)}>
              <IconCheck aria-hidden="true" />
              {subject.done ? "Not done" : "Done"}
            </Button>
            <Button onClick={() => edit(subject)}>
              <IconPencil aria-hidden="true" />
              Edit
            </Button>
            {!subject.done && (
              <Button onClick={() => planner.place(subject)}>
                <IconArrowsMoveVertical aria-hidden="true" />
                {subject.start === null ? "Set down" : "Move"}
              </Button>
            )}
            {!subject.done && subject.start !== null && (
              <Button onClick={() => day.unschedule(subject.id)}>
                <IconArrowBackUp aria-hidden="true" />
                To the pile
              </Button>
            )}
            <Button onClick={() => planner.remove(subject)}>
              <IconTrash aria-hidden="true" />
              Remove
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}

function Week({ day }: { readonly day: Day }) {
  const week = reviewWeek(day.tasks)
  const [chosen, setChosen] = useState(6)
  const entry = week.days[chosen]
  return (
    <section className={styles.week} aria-labelledby="week-title">
      <h2 id="week-title">
        Last seven days <span>{length(week.focused)}</span>
      </h2>
      <div className={styles.stacks}>
        {week.days.map((item, index) => (
          <Button
            key={item.day}
            aria-pressed={index === chosen}
            onClick={() => setChosen(index)}
            style={vars({ "--index": index })}
          >
            <span className={styles.stack} aria-hidden="true">
              {item.tasks
                .toSorted((a, b) => Number(b.done) - Number(a.done) || b.minutes - a.minutes)
                .map((task, place) => (
                  <i
                    key={`${task.start}-${task.title}`}
                    data-category={task.category}
                    data-missing={!task.done || undefined}
                    data-shape={place % 4}
                    style={vars({ "--minutes": task.minutes })}
                  />
                ))}
            </span>
            <span>{item.today ? "Now" : item.short}</span>
            <small>
              {item.done}
              <span className={styles.hidden}> done</span>
            </small>
          </Button>
        ))}
      </div>
      {entry !== undefined && (
        <div className={styles.day} key={entry.day}>
          <h3>
            {entry.name} {entry.day}
          </h3>
          <p>
            {length(entry.focused)} focused of {length(entry.planned)} planned. {entry.done} of{" "}
            {entry.tasks.length} pebbles set.
          </p>
          <ul>
            {entry.tasks.map((task) => (
              <li key={`${task.start}-${task.title}`}>
                <Mark category={task.category} />
                <span>{task.title}</span>
                {task.done ? (
                  <IconCheck aria-label="Done" />
                ) : (
                  <small>{entry.today ? "to do" : "not done"}</small>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className={styles.whole}>
        <h3>All seven</h3>
        <p>
          {week.done} of {week.count} pebbles, {length(week.focused)} of {length(week.planned)}{" "}
          planned. {week.best.name} was the fullest.
        </p>
        <ul>
          {week.categories.map(({ category, focused }) => (
            <li key={category}>
              <Mark category={category} />
              <span>{CATEGORY_NAMES[category]}</span>
              <span>{length(focused)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

/** The stream: a tray of pebbles, the day winding past, a jar that fills, and last week in stacks. */
export function Pebbles() {
  const day = useDay()
  const [view, setView] = useState<View>("stream")
  const [editor, setEditor] = useState<Editor>(CLOSED)
  const course = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)

  const planner = usePlanner(day, {
    locate: (x, y) => {
      const area = scroller.current?.getBoundingClientRect()
      const box = course.current?.getBoundingClientRect()
      if (!area || !box) return null
      if (x < area.left || x > area.right || y < area.top || y > area.bottom) return null
      return DAY_START + ((y - box.top) / box.height) * DAY_MINUTES
    },
    hold: (task) => task.minutes / 2,
    reach: 45,
    scroller: () => scroller.current,
    land: (element, from) => slideFrom(element, from, { duration: 750, easing: SPRING }),
    onDragStart: () => setView("stream"),
  })

  const edit = (task: Task | null) => setEditor({ open: true, task })
  const { drag } = planner

  return (
    <main className={`${THEME} ${styles.page}`} data-view={view}>
      <header className={styles.header}>
        <h1>
          {TODAY.weekday} {TODAY.day} {TODAY.month}
        </h1>
        <NoticeLine
          day={day}
          planner={planner}
          className={styles.notice}
          idle={
            <p>
              {day.totals.done} of {day.totals.count} done, {length(Math.floor(day.totals.focused))}{" "}
              of {length(day.totals.planned)} focused
            </p>
          }
        />
      </header>

      <div className={styles.window}>
        <div className={styles.panels}>
          <Tray day={day} planner={planner} add={() => edit(null)} />
          <Stream day={day} planner={planner} course={course} scroller={scroller} />
          <Jar day={day} planner={planner} edit={edit} />
          <Week day={day} />
        </div>
      </div>

      <nav className={styles.bar} aria-label="Views">
        {VIEWS.map((name) => {
          const Drawing = VIEW_ICONS[name]
          return (
            <Button key={name} aria-pressed={view === name} onClick={() => setView(name)}>
              <Drawing aria-hidden="true" />
              {VIEW_NAMES[name]}
              {name === "jar" && day.focus.active && <span>{countdown(day.focus.left)}</span>}
            </Button>
          )
        })}
      </nav>

      {drag !== null && (
        <div ref={planner.ghostRef} className={styles.ghost} aria-hidden="true">
          <span
            className={styles.pebble}
            data-category={drag.task.category}
            data-shape={shapeOf(drag.task.id)}
            style={vars({
              "--wide": `${breadth(drag.task.minutes)}px`,
              "--tall": `${breadth(drag.task.minutes) * 0.74}px`,
            })}
          >
            <Icon category={drag.task.category} />
          </span>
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
