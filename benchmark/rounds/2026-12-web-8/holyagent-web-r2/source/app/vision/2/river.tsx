"use client"

import { Dialog } from "@base-ui/react/dialog"
import {
  IconArrowBackUp,
  IconArrowsHorizontal,
  IconBrain,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconHome,
  IconMail,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRun,
  IconTrash,
  IconUsers,
  IconX,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import { type Category, CATEGORY_NAME, DAY_END, DAY_START, type Task } from "../../tide/data"
import { TaskEditor, useEditor } from "../../tide/editor"
import { NoticeBar, PlaceBar, SpeedToggle, useInView } from "../../tide/parts"
import {
  focusTask,
  type Placing,
  PlaceSlider,
  placementText,
  prefersStill,
  usePlacing,
} from "../../tide/placing"
import { remaining, type Scheduled, share, span, type Tide, useTide } from "../../tide/store"
import {
  bestDay,
  clock,
  countdown,
  dateParts,
  focusByCategory,
  HOURS,
  lastWeek,
  length,
  type PastDay,
  useToday,
  weekTotals,
} from "../../tide/time"

import styles from "./river.module.css"

const RANGE = DAY_END - DAY_START

const place = (start: number, duration: number): CSSProperties => ({
  left: `${((start - DAY_START) / RANGE) * 100}%`,
  width: `${(duration / RANGE) * 100}%`,
})

const ICONS = {
  deep: IconBrain,
  meeting: IconUsers,
  admin: IconMail,
  health: IconRun,
  home: IconHome,
} as const

function CategoryIcon({ category, size = 18 }: { readonly category: Category; size?: number }) {
  const Icon = ICONS[category]
  return <Icon aria-hidden="true" size={size} stroke={1.75} />
}

/** Vision 2, Tide Coming In: the day is a river that moves sideways, and focus is its water. */
export function River({ builtOn, fonts }: { readonly builtOn: string; readonly fonts: string }) {
  const tide = useTide("shelf")
  const editor = useEditor()
  const today = useToday(builtOn)
  const [weekOpen, setWeekOpen] = useState(false)
  const river = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)
  const card = useRef<HTMLElement>(null)
  const cardInView = useInView(card)
  const theme = `${styles.theme} ${fonts}`

  const placing = usePlacing({
    tide,
    minuteAt: (x, y) => {
      const band = river.current?.getBoundingClientRect()
      const box = track.current?.getBoundingClientRect()
      if (band === undefined || box === undefined || y < band.top || y > band.bottom) return null
      return DAY_START + ((x - box.left) / box.width) * RANGE
    },
    overTray: (x, y) => {
      const box = shelf.current?.getBoundingClientRect()
      return box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
    },
    scrollers: () => [river.current],
    settle: { duration: 620, easing: "cubic-bezier(0.22, 0.8, 0.3, 1)" },
  })

  const flowTo = (left: number, smooth: boolean) =>
    river.current?.scrollTo({ left, behavior: smooth && !prefersStill() ? "smooth" : "auto" })
  const toNow = (smooth: boolean) => {
    if (river.current === null || track.current === null) return
    const x = ((tide.now - DAY_START) / RANGE) * track.current.offsetWidth
    flowTo(x - river.current.clientWidth * 0.32, smooth)
  }
  const drift = (direction: number) => {
    if (river.current !== null)
      flowTo(river.current.scrollLeft + direction * river.current.clientWidth * 0.6, true)
  }
  useEffect(() => {
    toNow(false)
    // oxlint-disable-next-line react/exhaustive-deps -- only as the page opens
  }, [])

  const date = dateParts(today)
  const { totals, active } = tide

  return (
    <main className={`${theme} ${styles.root}`}>
      <header className={styles.header}>
        <div>
          <h1>
            {date.weekday}, {date.day} {date.month}
          </h1>
          <div className={styles.level}>
            <div aria-hidden="true">
              <i style={{ scale: `${Math.min(1, totals.focused / totals.planned)} 1` }} />
            </div>
            <p>
              {length(Math.floor(totals.focused))} focused of the {length(totals.planned)} planned
            </p>
          </div>
        </div>
        <div className={styles.tools}>
          <SpeedToggle tide={tide} className={styles.quiet} />
          <button type="button" className={styles.soft} onClick={() => setWeekOpen(true)}>
            Last week
          </button>
          <button type="button" className={styles.solid} onClick={editor.add}>
            <IconPlus aria-hidden="true" size={20} /> Add task
          </button>
        </div>
      </header>

      <section className={styles.band} aria-label="Today along the hours">
        <div className={styles.water} aria-hidden="true" />
        <div ref={river} className={styles.river}>
          <div ref={track} className={styles.track}>
            <div className={styles.hours} aria-hidden="true">
              {HOURS.map((hour) => (
                <span
                  key={hour}
                  style={place(hour * 60, 60)}
                  data-hidden={Math.abs(hour * 60 - tide.now) < 26 ? "" : undefined}
                >
                  {clock(hour * 60)}
                </span>
              ))}
            </div>
            <div className={styles.depths} aria-hidden="true">
              {tide.sessions.map((session) => (
                <i key={session.id} style={place(session.start, session.end - session.start)} />
              ))}
            </div>
            <div
              className={styles.now}
              data-running={tide.running ? "" : undefined}
              style={place(tide.now, 0)}
              aria-hidden="true"
            >
              <span>{clock(tide.now)}</span>
            </div>
            <ol className={styles.blocks} aria-label="Scheduled tasks">
              {tide.scheduled.map((task) => (
                <Block key={task.id} task={task} tide={tide} placing={placing} />
              ))}
            </ol>
            <Preview placing={placing} />
          </div>
        </div>
        <div className={styles.surface} aria-hidden="true" />
      </section>

      <div className={styles.deck}>
        {placing.placement?.mode === "keys" ? (
          <PlaceBar placing={placing} className={styles.placeBar} />
        ) : (
          <Actions tide={tide} placing={placing} onEdit={editor.edit} />
        )}
        <div className={styles.drift}>
          <button type="button" className={styles.soft} onClick={() => drift(-1)}>
            <IconChevronLeft aria-hidden="true" size={20} /> Earlier
          </button>
          <button type="button" className={styles.soft} onClick={() => toNow(true)}>
            Now
          </button>
          <button type="button" className={styles.soft} onClick={() => drift(1)}>
            Later <IconChevronRight aria-hidden="true" size={20} />
          </button>
        </div>
      </div>

      <div className={styles.shore}>
        <section
          ref={shelf}
          className={styles.shelf}
          aria-labelledby="shelf-title"
          data-over={placing.placement?.overTray === true ? "" : undefined}
        >
          <h2 id="shelf-title">On the shelf</h2>
          <p>
            {tide.waiting.length === 0
              ? "The shelf is empty. Add a task, or bring one back from the river."
              : `${tide.waiting.length} waiting. Drag one onto the river, or pick it and press Schedule.`}
          </p>
          <ul>
            {tide.waiting.map((task) => (
              <li key={task.id} data-block={task.id}>
                <button
                  type="button"
                  id={`task-${task.id}`}
                  className={styles.chip}
                  data-category={task.category}
                  data-done={task.done ? "" : undefined}
                  data-lifted={placing.placement?.taskId === task.id ? "" : undefined}
                  aria-pressed={tide.selectedId === task.id}
                  onClick={() => tide.select(task.id)}
                  {...placing.handle(task)}
                >
                  {task.done ? (
                    <IconCheck aria-hidden="true" size={18} />
                  ) : (
                    <CategoryIcon category={task.category} />
                  )}
                  {task.title}
                  <span>{length(task.duration)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <FocusCard tide={tide} card={card} />
      </div>

      {active !== null && !cardInView ? (
        <div className={styles.buoy}>
          <button
            type="button"
            onClick={() =>
              card.current?.scrollIntoView({
                block: "center",
                behavior: prefersStill() ? "auto" : "smooth",
              })
            }
          >
            {active.title} <strong>{countdown(remaining(active))}</strong>
          </button>
          <button
            type="button"
            aria-label={tide.running ? "Pause" : "Resume"}
            onClick={() => (tide.running ? tide.pause() : tide.start(active.id))}
          >
            {tide.running ? (
              <IconPlayerPause aria-hidden="true" size={22} />
            ) : (
              <IconPlayerPlay aria-hidden="true" size={22} />
            )}
          </button>
        </div>
      ) : null}

      {placing.dragging && placing.placement !== null ? (
        <div ref={placing.ghostRef} className={styles.ghost} aria-hidden="true">
          <CategoryIcon category={placing.placement.task.category} />
          {placing.placement.task.title}
        </div>
      ) : null}
      <WeekSheet
        open={weekOpen}
        onClose={() => setWeekOpen(false)}
        days={lastWeek(today)}
        theme={theme}
      />
      <TaskEditor
        tide={tide}
        editor={editor}
        className={`${theme} ${styles.dialog}`}
        backdropClassName={styles.veil}
        mark={CategoryIcon}
        onAdded={focusTask}
      />
      <NoticeBar tide={tide} className={styles.notice} />
    </main>
  )
}

interface TaskProps {
  readonly task: Scheduled
  readonly tide: Tide
  readonly placing: Placing
}

function Block({ task, tide, placing }: TaskProps) {
  const small = task.duration < 30
  return (
    <li className={styles.block} style={place(task.start, task.duration)} data-block={task.id}>
      <button
        type="button"
        id={`task-${task.id}`}
        aria-pressed={tide.selectedId === task.id}
        data-category={task.category}
        data-size={small ? "small" : task.duration < 45 ? "medium" : "large"}
        data-done={task.done ? "" : undefined}
        data-live={tide.active?.id === task.id ? "" : undefined}
        data-lifted={placing.placement?.taskId === task.id ? "" : undefined}
        onClick={() => tide.select(task.id)}
        {...placing.handle(task)}
      >
        <i style={{ scale: `${share(task)} 1` }} aria-hidden="true" />
        <strong>{task.title}</strong>
        <span className="tide-hidden">
          {`, ${clock(task.start)} to ${clock(task.start + task.duration)}, ${CATEGORY_NAME[task.category]}${task.done ? ", done" : ""}`}
        </span>
        <span aria-hidden="true">
          {task.done ? (
            <IconCheck aria-hidden="true" size={18} stroke={2.25} />
          ) : (
            <CategoryIcon category={task.category} />
          )}
          {small ? null : (
            <time>
              {clock(task.start)}
              {task.duration < 60 ? "" : ` to ${clock(task.start + task.duration)}`}
            </time>
          )}
        </span>
      </button>
    </li>
  )
}

function Preview({ placing }: { readonly placing: Placing }) {
  const { placement } = placing
  if (placement === null || placement.start === null) return null
  const style = place(placement.start, placement.task.duration)
  const label = <span>{placementText(placement)}</span>
  return placement.mode === "keys" ? (
    <PlaceSlider placing={placing} placement={placement} className={styles.preview} style={style}>
      {label}
    </PlaceSlider>
  ) : (
    <div
      className={styles.preview}
      style={style}
      data-conflict={placement.conflict === undefined ? undefined : ""}
      aria-hidden="true"
    >
      {label}
    </div>
  )
}

/** What can be done with the selected task, in a row that is always there, so nothing moves. */
function Actions({
  tide,
  placing,
  onEdit,
}: {
  readonly tide: Tide
  readonly placing: Placing
  readonly onEdit: (task: Task) => void
}) {
  const { selected: task } = tide
  if (task === null)
    return <p className={styles.hint}>Pick a task on the river or the shelf to change it.</p>
  const live = tide.running && tide.active?.id === task.id
  return (
    <div
      className={styles.actions}
      role="toolbar"
      aria-label={`Actions for ${task.title}`}
      key={task.id}
    >
      <p>{task.title}</p>
      <button type="button" onClick={() => tide.toggleDone(task.id)}>
        <IconCheck aria-hidden="true" size={20} /> {task.done ? "Reopen" : "Done"}
      </button>
      <button
        type="button"
        disabled={task.done}
        onClick={() => (live ? tide.pause() : tide.start(task.id))}
      >
        {live ? (
          <IconPlayerPause aria-hidden="true" size={20} />
        ) : (
          <IconPlayerPlay aria-hidden="true" size={20} />
        )}
        {live ? "Pause" : "Start focus"}
      </button>
      <button type="button" disabled={task.done} onClick={() => placing.begin(task)}>
        <IconArrowsHorizontal aria-hidden="true" size={20} />
        {task.start === null ? "Schedule" : "Move"}
      </button>
      <button
        type="button"
        disabled={task.start === null}
        onClick={() => {
          tide.unplace(task.id)
          focusTask(task.id)
        }}
      >
        <IconArrowBackUp aria-hidden="true" size={20} /> To shelf
      </button>
      <button type="button" onClick={() => onEdit(task)}>
        <IconPencil aria-hidden="true" size={20} /> Edit
      </button>
      <button type="button" onClick={() => tide.remove(task.id)}>
        <IconTrash aria-hidden="true" size={20} /> Remove
      </button>
    </div>
  )
}

const STATUS = {
  idle: "Ready when you are",
  running: "The tide is coming in",
  paused: "Slack water, paused",
  finished: "High water, time is up",
} as const

function FocusCard({
  tide,
  card,
}: {
  readonly tide: Tide
  readonly card: React.RefObject<HTMLElement | null>
}) {
  const { focus: task, timer } = tide
  return (
    <section
      ref={card}
      className={styles.card}
      aria-labelledby="focus-title"
      data-status={timer.status}
    >
      <div
        className={styles.fill}
        style={{ translate: `${(task === null ? 0 : share(task)) * 100 - 100}% 0` }}
        aria-hidden="true"
      />
      <div className={styles.cardText}>
        <h2 id="focus-title">{task === null ? "Nothing to focus on yet" : task.title}</h2>
        {task === null ? (
          <p>Pick a task on the river or the shelf.</p>
        ) : (
          <p>
            {span(task) ?? "Not on the river yet"}, {CATEGORY_NAME[task.category].toLowerCase()}
          </p>
        )}
        <p
          className={styles.timer}
          role="timer"
          aria-label={task === null ? "No time set" : `${countdown(remaining(task))} left`}
        >
          {task === null ? "00:00" : countdown(remaining(task))}
        </p>
        <p className={styles.state}>
          {task === null
            ? ""
            : task.done
              ? "Done for today"
              : timer.status === "running"
                ? `${STATUS.running}, full at ${clock(tide.now + remaining(task))}`
                : STATUS[timer.status]}
        </p>
        {task === null ? null : (
          <div className={styles.controls}>
            {timer.status === "running" ? (
              <button type="button" className={styles.solid} onClick={tide.pause}>
                <IconPlayerPause aria-hidden="true" size={20} /> Pause
              </button>
            ) : timer.status === "finished" ? (
              <button
                type="button"
                className={styles.solid}
                onClick={() => tide.toggleDone(task.id)}
              >
                <IconCheck aria-hidden="true" size={20} /> Mark done
              </button>
            ) : (
              <button
                type="button"
                className={styles.solid}
                disabled={task.done || remaining(task) === 0}
                onClick={() => tide.start(task.id)}
              >
                <IconPlayerPlay aria-hidden="true" size={20} />
                {timer.status === "paused" ? "Resume" : "Start focus"}
              </button>
            )}
            <button
              type="button"
              className={styles.outline}
              disabled={tide.active === null}
              onClick={tide.stop}
            >
              <IconPlayerStop aria-hidden="true" size={20} /> Stop
            </button>
            <button type="button" className={styles.quiet} onClick={() => tide.extend(task.id)}>
              Add 15 min
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

/** A smooth line through points that never overshoots them. */
const swell = (points: ReadonlyArray<readonly [number, number]>) =>
  points
    .map(([x, y], index) => {
      const before = points[index - 1]
      if (before === undefined) return `M${x},${y}`
      const middle = (before[0] + x) / 2
      return `C${middle},${before[1]} ${middle},${y} ${x},${y}`
    })
    .join("")

function Swell({ days }: { readonly days: ReadonlyArray<PastDay> }) {
  const top = Math.max(...days.map((day) => day.planned)) * 1.12
  const points = (value: (day: PastDay) => number) => {
    const inner = days.map(
      (day, index) => [index * 100 + 50, 200 - (value(day) / top) * 200] as const,
    )
    const first = inner[0]?.[1] ?? 200
    const last = inner.at(-1)?.[1] ?? 200
    return [[0, first + 10] as const, ...inner, [700, last + 10] as const]
  }
  const focused = swell(points((day) => day.focused))
  return (
    <figure className={styles.swell}>
      <div className={styles.sea}>
        <svg viewBox="0 0 700 200" preserveAspectRatio="none" aria-hidden="true">
          <path className={styles.area} d={`${focused}V200H0Z`} />
          <path className={styles.crest} d={focused} />
          <path className={styles.plan} d={swell(points((day) => day.planned))} />
        </svg>
        {days.map((day, index) => (
          <span
            key={day.iso}
            aria-hidden="true"
            style={{
              left: `${((index + 0.5) / days.length) * 100}%`,
              top: `${(1 - day.focused / top) * 100}%`,
            }}
          >
            {length(day.focused).replace(" min", "").replace(" h", "h")}
          </span>
        ))}
      </div>
      <figcaption>
        <span>Focused</span> <span>Planned</span>
      </figcaption>
    </figure>
  )
}

function WeekSheet({
  open,
  onClose,
  days,
  theme,
}: {
  readonly open: boolean
  readonly onClose: () => void
  readonly days: ReadonlyArray<PastDay>
  readonly theme: string
}) {
  const totals = weekTotals(days)
  const best = bestDay(days)
  return (
    <Dialog.Root open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.veil} />
        <Dialog.Popup className={`${theme} ${styles.sheet}`}>
          <div className={styles.sheetHead}>
            <Dialog.Title>Last week</Dialog.Title>
            <Dialog.Close className={styles.round} aria-label="Close last week">
              <IconX aria-hidden="true" size={22} />
            </Dialog.Close>
          </div>
          <Dialog.Description className={styles.summary}>
            You focused for {length(totals.focused)} of the {length(totals.planned)} you planned and
            finished {totals.done} of {totals.tasks} tasks.
            {best === undefined ? "" : ` The highest water was on ${best.weekday}.`}
          </Dialog.Description>
          <Swell days={days} />
          <table className={styles.table}>
            <caption className="tide-hidden">Each day of last week</caption>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Focused</th>
                <th scope="col">Planned</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr key={day.iso}>
                  <th scope="row">
                    {day.weekday} <span>{day.date}</span>
                  </th>
                  <td>{length(day.focused)}</td>
                  <td>{length(day.planned)}</td>
                  <td>
                    {day.done} of {day.tasks.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Where the water went</h3>
          <ul className={styles.where}>
            {focusByCategory(days).map(({ category, focused }) => (
              <li key={category} data-category={category}>
                <CategoryIcon category={category} />
                {CATEGORY_NAME[category]} <strong>{length(focused)}</strong>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
