"use client"

import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import {
  IconArrowBackUp,
  IconArrowsMove,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconEdit,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import { type CSSProperties, type ReactNode, useId, useLayoutEffect, useRef, useState } from "react"

import { actionsFor, CATEGORY_ICON, type TaskAction } from "../../tide/actions"
import { type Carrying, useCarry } from "../../tide/carry"
import { type Category, CATEGORY_NAME, type Task, TODAY } from "../../tide/data"
import { type Editing, FastClock, NoticeLine, PlacementBar, TaskDialog } from "../../tide/parts"
import {
  blankDraft,
  progressOf,
  secondsLeft,
  type Tide,
  totalsOf,
  useTide,
} from "../../tide/planner"
import {
  clockText,
  DAY_END,
  DAY_START,
  figureText,
  HOURS,
  lengthText,
  spanText,
  timerText,
} from "../../tide/time"

import styles from "./river.module.css"

const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/newsreader/files/newsreader-latin-standard-normal.woff2",
  weight: "200 800",
  variable: "--font-serif",
  fallback: ["Georgia", "serif"],
})

const sans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-humanist",
  fallback: ["Segoe UI", "sans-serif"],
})

const theme = `${serif.variable} ${sans.variable} ${styles["theme"]}`

/** The width of an hour of the river in pixels. */
const HOUR = 232

/** The bank on either side of the river, so the first and last hour can be read. */
const BANK = 48

const leftOf = (minutes: number) => BANK + ((minutes - DAY_START) / 60) * HOUR

const widthOf = (duration: number) => (duration / 60) * HOUR

const ACTION_ICON: Readonly<Record<TaskAction["key"], ReactNode>> = {
  focus: <IconPlayerPlay size={18} aria-hidden="true" />,
  done: <IconCheck size={18} aria-hidden="true" />,
  place: <IconArrowsMove size={18} aria-hidden="true" />,
  shelve: <IconArrowBackUp size={18} aria-hidden="true" />,
  edit: <IconEdit size={18} aria-hidden="true" />,
  remove: <IconTrash size={18} aria-hidden="true" />,
}

/** The order of the actions in the row under the river. */
const ACTION_ORDER: ReadonlyArray<TaskAction["key"]> = [
  "done",
  "focus",
  "place",
  "shelve",
  "edit",
  "remove",
]

function Mark({ category, size = 18 }: { readonly category: Category; readonly size?: number }) {
  const Icon = CATEGORY_ICON[category]
  return <Icon size={size} stroke={1.75} aria-hidden="true" />
}

/** One length of water that repeats without a seam: two wave lengths of 240 px. */
const wavePath = (height: number, depth: number) =>
  `M0 ${height} Q60 0 120 ${height} T240 ${height} T360 ${height} T480 ${height} V${depth} H0 Z`

interface Stretch {
  readonly id: string
  readonly left: number
  readonly width: number
}

/** A band of waves that drifts sideways for ever, over its whole length or only `over` stretches. */
function Waves({
  className,
  over,
}: {
  readonly className?: string | undefined
  readonly over?: ReadonlyArray<Stretch>
}) {
  const id = useId()
  return (
    <svg className={className} width="100%" height="100%" aria-hidden="true">
      <defs>
        <pattern id={id} width="240" height="200" patternUnits="userSpaceOnUse">
          <path d={wavePath(12, 200)} />
        </pattern>
        {over === undefined ? null : (
          <clipPath id={`${id}-over`}>
            {over.map((stretch) => (
              <rect key={stretch.id} x={stretch.left} width={stretch.width} height="200" />
            ))}
          </clipPath>
        )}
      </defs>
      <g clipPath={over === undefined ? undefined : `url(#${id}-over)`}>
        <rect
          className={styles["drift"]}
          x="-240"
          width={leftOf(DAY_END) + BANK + 480}
          height="100%"
          fill={`url(#${id})`}
        />
      </g>
    </svg>
  )
}

interface TaskProps {
  readonly task: Task
  readonly tide: Tide
  readonly carrying: Carrying
}

/** A task afloat on the river: as wide as it is long, over water deepened where it was focused. */
function Afloat({ task, tide, carrying }: TaskProps) {
  const start = task.start ?? 0
  const small = task.duration <= 30
  const running = tide.running && tide.focus?.id === task.id
  return (
    <li
      className={styles["berth"]}
      style={{ left: leftOf(start), width: widthOf(task.duration) }}
      data-held={carrying.carry?.task.id === task.id || undefined}
    >
      <button
        type="button"
        data-task={task.id}
        data-lands={task.id}
        className={styles["block"]}
        data-category={task.category}
        data-small={small || undefined}
        data-tiny={task.duration <= 15 || undefined}
        data-done={task.done || undefined}
        data-running={running || undefined}
        aria-pressed={tide.selected === task.id}
        onPointerDown={(event) => carrying.press(event, task)}
        onClick={() => tide.select(task.id)}
      >
        <span className={styles["blockIcon"]}>
          {task.done ? (
            <IconCheck size={18} stroke={2} aria-label="Done" />
          ) : (
            <Mark category={task.category} />
          )}
        </span>
        <span className={styles["blockTitle"]}>{task.title}</span>
        <span className={styles["blockTime"]}>{spanText(start, task.duration)}</span>
      </button>
    </li>
  )
}

/** The day as a river that moves sideways under its hours. */
function RiverBand({
  tide,
  carrying,
  scroller,
  lane,
}: {
  readonly tide: Tide
  readonly carrying: Carrying
  readonly scroller: React.RefObject<HTMLElement | null>
  readonly lane: React.RefObject<HTMLDivElement | null>
}) {
  const { carry } = carrying
  return (
    <section
      ref={scroller}
      aria-label="The river of the day"
      className={styles["river"]}
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrolling region has to take focus to scroll by keys
      tabIndex={0}
    >
      <div ref={lane} className={styles["lane"]} style={{ width: leftOf(DAY_END) + BANK }}>
        <Waves className={styles["wavesBack"]} />
        <div className={styles["water"]} aria-hidden="true" />
        {[...HOURS, DAY_END / 60].map((hour) => (
          <div
            key={hour}
            className={styles["hour"]}
            style={{ left: leftOf(hour * 60) }}
            aria-hidden="true"
          >
            {clockText(hour * 60)}
          </div>
        ))}
        {carry?.spot ? (
          <div
            className={styles["slot"]}
            data-fits={carry.spot.fits || undefined}
            style={{ left: leftOf(carry.spot.start), width: widthOf(carry.task.duration) }}
            aria-hidden="true"
          >
            <span>
              {carry.spot.clash === null
                ? clockText(carry.spot.start)
                : `No room by ${carry.spot.clash.title}`}
            </span>
          </div>
        ) : null}
        <ol className={styles["fleet"]}>
          {tide.scheduled.map((task) => (
            <Afloat key={task.id} task={task} tide={tide} carrying={carrying} />
          ))}
        </ol>
        <Waves className={styles["wavesFront"]} />
        <Waves
          className={styles["wavesDeep"]}
          over={tide.scheduled.map((task) => ({
            id: task.id,
            left: leftOf(task.start ?? 0),
            width: widthOf(task.duration) * progressOf(task),
          }))}
        />
        <div className={styles["now"]} style={{ left: leftOf(tide.now) }} aria-hidden="true">
          <span>{clockText(tide.now)}</span>
        </div>
      </div>
    </section>
  )
}

/** The row of actions for the selected task. It always has its place, so nothing below it moves. */
function ActionRow({
  tide,
  carrying,
  edit,
}: {
  readonly tide: Tide
  readonly carrying: Carrying
  readonly edit: (editing: Editing) => void
}) {
  const task = tide.selectedTask
  if (carrying.carry?.by === "keys")
    return (
      <div className={styles["actions"]}>
        <PlacementBar carrying={carrying} styles={styles} />
      </div>
    )
  if (task === null)
    return (
      <div className={styles["actions"]}>
        <p className={styles["hint"]}>Select a task to start, move or change it.</p>
      </div>
    )
  const actions = actionsFor(task, {
    tide,
    carrying,
    edit,
    placeName: "Set afloat",
    shelveName: "Back to the shelf",
  })
  return (
    <div className={styles["actions"]}>
      <p className={styles["actionsTitle"]}>
        {task.title}
        <span>
          {task.start === null
            ? `${lengthText(task.duration)}, on the shelf`
            : spanText(task.start, task.duration)}
        </span>
      </p>
      <div className={styles["actionButtons"]}>
        {ACTION_ORDER.map((key) => {
          const action = actions.find((candidate) => candidate.key === key)
          if (action === undefined) return null
          const pausing = action.label === "Pause focus"
          return (
            <Button
              key={key}
              className={styles["action"]}
              focusableWhenDisabled
              disabled={action.disabled}
              onClick={action.run}
            >
              {pausing ? <IconPlayerPause size={18} aria-hidden="true" /> : ACTION_ICON[key]}
              {action.label}
            </Button>
          )
        })}
      </div>
    </div>
  )
}

/** The focus card: the task, its span, the timer and the band that fills as time goes by. */
function FocusCard({ tide }: { readonly tide: Tide }) {
  const { subject, running, open } = tide
  const progress = subject === null ? 0 : progressOf(subject)
  const left = subject === null ? 0 : secondsLeft(subject)
  return (
    <section aria-labelledby="focus-title" className={styles["card"]}>
      <div className={styles["cardHead"]}>
        <h2 id="focus-title" className={styles["cardTitle"]}>
          {subject === null ? "Nothing to focus on yet" : subject.title}
        </h2>
        <p className={styles["cardSpan"]}>
          {subject === null
            ? "Select a task on the river or the shelf."
            : `${subject.start === null ? "On the shelf" : spanText(subject.start, subject.duration)}, ${CATEGORY_NAME[subject.category].toLowerCase()}`}
        </p>
      </div>
      <p
        className={styles["timer"]}
        role="timer"
        aria-label={subject === null ? "Time left" : `Time left on ${subject.title}`}
      >
        {timerText(left)}
      </p>
      <div
        className={styles["tank"]}
        data-running={running || undefined}
        style={{ "--level": progress } as CSSProperties}
        aria-hidden="true"
      >
        <span className={styles["tankWater"]}>
          <svg className={styles["tankEdge"]} width="16" height="100%">
            <defs>
              <pattern id="tank-edge" width="16" height="48" patternUnits="userSpaceOnUse">
                <path d="M8 0 Q16 12 8 24 T8 48 H0 V0 Z" />
              </pattern>
            </defs>
            <rect
              className={styles["rise"]}
              y="-48"
              width="16"
              height="200"
              fill="url(#tank-edge)"
            />
          </svg>
        </span>
      </div>
      <p className={styles["tankText"]}>
        {subject === null
          ? "The band fills while a task runs."
          : `${Math.floor(subject.focused / 60)} of ${subject.duration} min focused`}
      </p>
      <div className={styles["cardButtons"]}>
        {subject !== null && left === 0 && !subject.done ? (
          <Button className={styles["primary"]} onClick={tide.extend}>
            <IconPlus size={20} aria-hidden="true" />
            Add 15 min
          </Button>
        ) : (
          <Button
            className={styles["primary"]}
            focusableWhenDisabled
            disabled={subject === null || subject.done}
            onClick={() => {
              if (running) tide.pause()
              else if (subject !== null) tide.start(subject.id)
            }}
          >
            {running ? (
              <IconPlayerPause size={20} aria-hidden="true" />
            ) : (
              <IconPlayerPlay size={20} aria-hidden="true" />
            )}
            {running ? "Pause" : open ? "Resume" : "Start focus"}
          </Button>
        )}
        <Button
          className={styles["secondary"]}
          focusableWhenDisabled
          disabled={!open}
          onClick={tide.stop}
        >
          <IconPlayerStop size={20} aria-hidden="true" />
          Stop
        </Button>
      </div>
    </section>
  )
}

const SWELL = { width: 700, height: 260, top: 24 }

/** A smooth line through `points` that never rises above or dips below them. */
const smooth = (points: ReadonlyArray<readonly [number, number]>) =>
  points
    .map(([x, y], index) => {
      const before = points[index - 1]
      if (before === undefined) return `M${x} ${y}`
      const middle = (before[0] + x) / 2
      return `C${middle} ${before[1]} ${middle} ${y} ${x} ${y}`
    })
    .join(" ")

/** The week as one swell of focused time, over a line of what was planned. */
function WeekSheet({
  tide,
  open,
  onClose,
}: {
  readonly tide: Tide
  readonly open: boolean
  readonly onClose: () => void
}) {
  const days = tide.week.map((day) => ({ ...day, totals: totalsOf(day.tasks) }))
  const all = totalsOf(tide.week.flatMap((day) => day.tasks))
  const highest = Math.max(...days.map((day) => day.totals.planned))
  const column = SWELL.width / days.length
  const at = (minutes: number) =>
    SWELL.top + (1 - minutes / highest) * (SWELL.height - SWELL.top - 24)
  const line = (minutes: ReadonlyArray<number>) => {
    const points = minutes.map((value, index) => [(index + 0.5) * column, at(value)] as const)
    const first = points[0]?.[1] ?? 0
    const last = points.at(-1)?.[1] ?? 0
    return smooth([[0, first], ...points, [SWELL.width, last]])
  }
  const focused = line(days.map((day) => day.totals.focused))
  const planned = line(days.map((day) => day.totals.planned))
  const best = days.toSorted((one, other) => other.totals.focused - one.totals.focused)[0]
  return (
    <Dialog.Root open={open} onOpenChange={(next) => next || onClose()}>
      <Dialog.Portal className={theme}>
        <Dialog.Backdrop className={styles["backdrop"]} />
        <Dialog.Popup className={styles["sheet"]}>
          <div className={styles["sheetHead"]}>
            <Dialog.Title className={styles["sheetTitle"]}>The past week</Dialog.Title>
            <Dialog.Close className={styles["iconButton"]} aria-label="Close the week">
              <IconX size={22} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Description className={styles["sheetText"]}>
            {lengthText(all.focused)} focused of {lengthText(all.planned)} planned, with {all.done}{" "}
            of {all.count} tasks done. {best?.name} was the high tide.
          </Dialog.Description>

          <div className={styles["swell"]}>
            <svg
              viewBox={`0 0 ${SWELL.width} ${SWELL.height}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path className={styles["swellWater"]} d={`${focused} V${SWELL.height} H0 Z`} />
              <path className={styles["swellPlan"]} d={planned} />
              <path className={styles["swellLine"]} d={focused} />
            </svg>
          </div>
          <table className={styles["days"]}>
            <caption className={styles["key"]}>
              <span data-key="focused">Focused</span>
              <span data-key="planned">Planned</span>
            </caption>
            <thead>
              <tr>
                <th scope="col">
                  <span className="visually-hidden">Figure</span>
                </th>
                {days.map(({ id, name, short, date }) => (
                  <th key={id} scope="col">
                    <abbr title={name}>{short}</abbr>
                    <span>{date}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Focused</th>
                {days.map(({ id, totals }) => (
                  <td key={id} className={styles["strong"]}>
                    {figureText(totals.focused)}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row">Planned</th>
                {days.map(({ id, totals }) => (
                  <td key={id}>{figureText(totals.planned)}</td>
                ))}
              </tr>
              <tr>
                <th scope="row">Done</th>
                {days.map(({ id, totals }) => (
                  <td key={id}>
                    {totals.done}/{totals.count}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** Vision 2, Tide coming in: the day as a river, with its tasks afloat along the hours. */
export function River() {
  const tide = useTide()
  const [editing, setEditing] = useState<Editing | null>(null)
  const [week, setWeek] = useState(false)
  const scroller = useRef<HTMLElement>(null)
  const lane = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)

  const carrying = useCarry({
    tasks: tide.tasks,
    clock: tide.clock,
    match: "near",
    hold: "middle",
    locate: (x, y) => {
      const box = scroller.current?.getBoundingClientRect()
      const track = lane.current?.getBoundingClientRect()
      if (!box || !track || y < box.top - 20 || y > box.bottom + 10) return null
      return DAY_START + ((x - track.left - BANK) / HOUR) * 60
    },
    waitingRef: shelf,
    scrollerRef: scroller,
    place: tide.place,
    shelve: tide.shelve,
    onLift: (by) => {
      if (by === "keys") scroller.current?.scrollIntoView({ block: "nearest" })
    },
    landing: { duration: 700, easing: "cubic-bezier(0.22, 0.8, 0.3, 1)" },
  })
  const { carry } = carrying

  const drift = (left: number) => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    scroller.current?.scrollTo({ left, behavior: still ? "instant" : "smooth" })
  }
  const nowLeft = () => leftOf(tide.now) - (scroller.current?.clientWidth ?? 0) * 0.3

  useLayoutEffect(() => {
    scroller.current?.scrollTo({ left: nowLeft(), behavior: "instant" })
    // Only on opening: afterwards the reader moves the river.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])

  const placed = carry?.by === "keys" ? carry.spot?.start : undefined
  useLayoutEffect(() => {
    const element = scroller.current
    if (placed === undefined || element === null) return
    const left = leftOf(placed)
    if (left < element.scrollLeft + 20 || left > element.scrollLeft + element.clientWidth - 200)
      element.scrollTo({ left: left - element.clientWidth * 0.35, behavior: "instant" })
  }, [placed])

  const { totals } = tide
  return (
    <div className={`${theme} ${styles["page"]}`}>
      <header className={styles["header"]}>
        <div>
          <h1 className={styles["date"]}>
            {TODAY.weekday}, {TODAY.date} {TODAY.month}
          </h1>
          <div className={styles["plan"]}>
            <span className={styles["planLine"]} aria-hidden="true">
              <span style={{ width: `${(totals.focused / Math.max(1, totals.planned)) * 100}%` }} />
            </span>
            {lengthText(totals.focused)} of {lengthText(totals.planned)} focused
          </div>
        </div>
        <div className={styles["headerButtons"]}>
          <Button className={styles["secondary"]} onClick={() => setWeek(true)}>
            See the week
          </Button>
          <Button
            className={styles["primary"]}
            onClick={() => setEditing({ task: null, draft: blankDraft() })}
          >
            <IconPlus size={20} aria-hidden="true" />
            Add task
          </Button>
        </div>
      </header>

      <main>
        <div className={styles["bandHead"]}>
          <NoticeLine
            tide={tide}
            className={styles["notice"]}
            buttonClassName={styles["linkButton"]}
            idle={<span>The tide is at {clockText(tide.now)}.</span>}
          />
          <div className={styles["moves"]}>
            <Button
              className={styles["move"]}
              onClick={() => drift((scroller.current?.scrollLeft ?? 0) - HOUR * 3)}
            >
              <IconChevronLeft size={18} aria-hidden="true" />
              Earlier
            </Button>
            <Button className={styles["move"]} onClick={() => drift(nowLeft())}>
              Now
            </Button>
            <Button
              className={styles["move"]}
              onClick={() => drift((scroller.current?.scrollLeft ?? 0) + HOUR * 3)}
            >
              Later
              <IconChevronRight size={18} aria-hidden="true" />
            </Button>
          </div>
        </div>

        <RiverBand tide={tide} carrying={carrying} scroller={scroller} lane={lane} />
        <ActionRow tide={tide} carrying={carrying} edit={setEditing} />

        <div className={styles["bank"]}>
          <section
            ref={shelf}
            aria-labelledby="shelf-title"
            className={styles["shelf"]}
            data-over={carry?.overWaiting || undefined}
          >
            <h2 id="shelf-title" className={styles["cardTitle"]}>
              On the shelf
            </h2>
            <p className={styles["cardSpan"]}>
              {tide.waiting.length === 0
                ? "Empty. Drag a task here to take it off the river."
                : "Drag a task onto the river to set it afloat."}
            </p>
            <ul className={styles["chips"]}>
              {tide.waiting.map((task) => (
                <li key={task.id}>
                  <button
                    type="button"
                    data-task={task.id}
                    data-lands={task.id}
                    data-category={task.category}
                    data-done={task.done || undefined}
                    data-held={carry?.task.id === task.id || undefined}
                    className={styles["chip"]}
                    aria-pressed={tide.selected === task.id}
                    onPointerDown={(event) => carrying.press(event, task)}
                    onClick={() => tide.select(task.id)}
                  >
                    <Mark category={task.category} />
                    {task.title}
                    <span>{lengthText(task.duration)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <FastClock tide={tide} styles={styles} />
          </section>
          <FocusCard tide={tide} />
        </div>
      </main>

      {carry?.by === "pointer" ? (
        <div
          ref={carrying.ghostRef}
          className={styles["ghost"]}
          data-category={carry.task.category}
          aria-hidden="true"
        >
          <Mark category={carry.task.category} />
          {carry.task.title}
        </div>
      ) : null}

      <WeekSheet tide={tide} open={week} onClose={() => setWeek(false)} />
      <TaskDialog
        editing={editing}
        tide={tide}
        mark={(category) => <Mark category={category} />}
        styles={styles}
        theme={theme}
        waitingName="Not yet, leave it on the shelf"
        onClose={() => setEditing(null)}
      />
    </div>
  )
}
