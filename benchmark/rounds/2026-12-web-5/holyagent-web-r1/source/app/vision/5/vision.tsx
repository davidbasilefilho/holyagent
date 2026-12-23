"use client"

import { Button } from "@base-ui/react/button"
import { Popover } from "@base-ui/react/popover"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCalendarWeek,
  IconCheck,
  IconFriends,
  IconHome,
  IconMail,
  IconPencil,
  IconPlayerStop,
  IconPlus,
  IconRipple,
  IconRun,
  IconStack2,
  IconBottle,
  type TablerIcon,
} from "@tabler/icons-react"
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react"

import {
  CATEGORY_NAME,
  type Category,
  DAY_END,
  DAY_START,
  STEP,
  type Task,
  weekTotals,
} from "../../tide/data"
import { type Drag, previewLabel, useDrag } from "../../tide/drag"
import { scrollSmoothly, useLanding, useMedia, useShift } from "../../tide/flight"
import { Shell, useContainer, usePlacingInView } from "../../tide/parts"
import { actionsFor, focusControl, usePlanner } from "../../tide/planner"
import { clock, countdown, duration, span } from "../../tide/time"

import s from "./vision.module.css"

const PX = 2
const LENGTH = (DAY_END - DAY_START) * PX
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 }, (_, index) => 6 + index)
const DROP = { duration: 620, easing: "cubic-bezier(0.34, 1.5, 0.64, 1)" }

const top = (minute: number) => (minute - DAY_START) * PX

/** The middle of the stream at a height, as a share of its width: it winds in soft curves. */
const middle = (y: number) => 0.5 + 0.13 * Math.sin((y / 660) * Math.PI * 2 + 0.6)

const STREAM = Array.from({ length: LENGTH / 12 + 1 }, (_, index) => index * 12)
  .map((y, index) => `${index === 0 ? "M" : "L"}${(middle(y) * 100).toFixed(2)},${y}`)
  .join(" ")

/** How big a pebble is: longer tasks make bigger pebbles, never taller than their time. */
const sizeOf = (minutes: number) => {
  const width = Math.min(116, 38 + minutes * 0.62)
  return { width, height: Math.min(width * 0.8, Math.max(28, minutes * PX - 4)) }
}

/** No two pebbles are quite the same shape. */
const SHAPES = [
  "54% 46% 48% 52% / 58% 54% 46% 42%",
  "46% 54% 56% 44% / 50% 60% 40% 50%",
  "58% 42% 44% 56% / 48% 46% 54% 52%",
  "50% 50% 42% 58% / 60% 48% 52% 40%",
] as const

const shapeOf = (key: string) =>
  SHAPES[(key.length * 7 + key.charCodeAt(key.length - 1)) % SHAPES.length]

type Side = "left" | "right"

/** The bank with more room beside the stream at a height: where a pebble's card goes. */
const roomy = (y: number): Side => (middle(y) > 0.5 ? "left" : "right")

const other = (side: Side): Side => (side === "left" ? "right" : "left")

/** The bank for a mark of the hour: the near one, unless a pebble's card is in the way there. */
const bankOf = (y: number, tasks: ReadonlyArray<Task>): Side => {
  const near = other(roomy(y))
  const covered = tasks.some((task) => {
    const at = top(task.start ?? 0) + sizeOf(task.minutes).height / 2
    return roomy(at) === near && Math.abs(at - y) < 44
  })
  return covered ? other(near) : near
}

const ICONS: Readonly<Record<Category, TablerIcon>> = {
  deep: IconPencil,
  people: IconFriends,
  admin: IconMail,
  body: IconRun,
  home: IconHome,
}

function Mark({ category }: { readonly category: Category }) {
  const Icon = ICONS[category]
  return (
    <span className={s.mark} data-category={category}>
      <Icon size={16} stroke={2.25} aria-hidden="true" />
    </span>
  )
}

const markOf = (category: Category) => <Mark category={category} />

function Pebble({ task }: { readonly task: Task }) {
  const Icon = task.done ? IconCheck : ICONS[task.category]
  const size = sizeOf(task.minutes)
  return (
    <span
      className={s.pebble}
      data-category={task.category}
      data-done={task.done ? "" : undefined}
      style={{ ...size, borderRadius: shapeOf(task.id) }}
    >
      <Icon size={Math.min(26, size.height * 0.55)} stroke={2.25} aria-hidden="true" />
    </span>
  )
}

type Pane = "pile" | "stream" | "jar" | "week"

const PANES: ReadonlyArray<readonly [Pane, string, TablerIcon]> = [
  ["pile", "Pile", IconStack2],
  ["stream", "Stream", IconRipple],
  ["jar", "Jar", IconBottle],
  ["week", "Week", IconCalendarWeek],
]

/** Vision 5, Pebbles and jar: the day is a stream to set pebbles in, and focus fills a jar. */
export function PebbleVision() {
  return (
    <Shell
      className={s.root ?? ""}
      words={{ waiting: "the pile", day: "the stream", place: "Drop in the stream" }}
      mark={markOf}
    >
      <Page />
    </Shell>
  )
}

function Page() {
  const planner = usePlanner()
  const narrow = useMedia("(max-width: 719px)")
  const [pane, setPane] = useState<Pane>("stream")
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const pile = useRef<HTMLElement>(null)

  const drag = useDrag({
    scroller,
    onStart: () => setPane("stream"),
    locate: ({ x, y }, task, grab) => {
      const view = scroller.current?.getBoundingClientRect()
      const water = track.current?.getBoundingClientRect()
      if (
        view !== undefined &&
        water !== undefined &&
        x > view.left &&
        x < view.right &&
        y > view.top - 20 &&
        y < view.bottom + 20
      ) {
        const held = Math.min(grab.y, sizeOf(task.minutes).height)
        return DAY_START + (y - held - water.top) / PX
      }
      const tray = pile.current?.getBoundingClientRect()
      return tray !== undefined && x > tray.left && x < tray.right ? "waiting" : null
    },
  })

  // Setting a pebble down happens in the stream, so a phone turns to it.
  const placingId = planner.placing?.task.id
  const [shownFor, setShownFor] = useState<string | undefined>(undefined)
  if (placingId !== shownFor) {
    setShownFor(placingId)
    if (placingId !== undefined) setPane("stream")
  }

  const index = PANES.findIndex(([key]) => key === pane)
  const away = (key: Pane) => narrow && key !== pane

  return (
    <>
      <header className={s.header}>
        <h1>
          {planner.today.toLocaleDateString("en-GB", {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
        </h1>
        <p>
          {planner.totals.done} of {planner.totals.tasks} pebbles done,{" "}
          {duration(planner.totals.focused)} focused of {duration(planner.totals.planned)}
        </p>
        <Button className={s.add} onClick={() => planner.openEditor(null)}>
          <IconPlus size={22} stroke={2.5} aria-hidden="true" />
          Add task
        </Button>
      </header>

      <main className={s.window}>
        <div className={s.panes} style={{ "--pane": index } as CSSProperties}>
          <Pile drag={drag} pile={pile} away={away("pile")} />
          <Stream drag={drag} scroller={scroller} track={track} away={away("stream")} />
          <Jar away={away("jar")} />
          <LastWeek away={away("week")} />
        </div>
      </main>

      <ToggleGroup
        className={s.nav}
        aria-label="Views"
        value={[pane]}
        onValueChange={(value: ReadonlyArray<string>) => {
          const next = PANES.find(([key]) => key === value[0])
          if (next !== undefined) setPane(next[0])
        }}
      >
        {PANES.map(([key, label, Icon]) => (
          <Toggle key={key} value={key}>
            <Icon size={24} stroke={2} aria-hidden="true" />
            {key === "jar" && planner.running ? `${label} ${countdown(planner.left)}` : label}
          </Toggle>
        ))}
      </ToggleGroup>

      {drag.dragged === null ? null : (
        <div className={s.ghost} ref={drag.ghostRef} aria-hidden="true">
          <Pebble task={drag.dragged} />
        </div>
      )}
    </>
  )
}

/** A pebble's button: pressing it shows what can be done with the task, right beside it. */
function PebbleButton({ task, children }: { readonly task: Task; readonly children: ReactNode }) {
  const planner = usePlanner()
  const container = useContainer()
  const [open, setOpen] = useState(false)
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) planner.select(task.id)
      }}
    >
      <Popover.Trigger className={s.pebbleButton} data-task={task.id}>
        {children}
      </Popover.Trigger>
      <Popover.Portal container={container}>
        <Popover.Positioner className={s.positioner} sideOffset={10} collisionPadding={12}>
          <Popover.Popup className={s.popup}>
            <Popover.Title className={s.popupTitle}>{task.title}</Popover.Title>
            <Popover.Description>
              {CATEGORY_NAME[task.category]},{" "}
              {task.start === null ? duration(task.minutes) : span(task.start, task.minutes)}
            </Popover.Description>
            <ul>
              {actionsFor(planner, task).map(({ key, label, icon: Icon, run }) => (
                <li key={key}>
                  <Button
                    onClick={() => {
                      setOpen(false)
                      run()
                    }}
                  >
                    <Icon size={20} stroke={2.25} aria-hidden="true" />
                    {label}
                  </Button>
                </li>
              ))}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

function PilePebble({
  task,
  drag,
  order,
}: {
  readonly task: Task
  readonly drag: Drag
  readonly order: string
}) {
  const ref = useLanding<HTMLLIElement>(task.id, null, DROP)
  useShift(ref, order, DROP)
  return (
    <li ref={ref} data-held={drag.dragged?.id === task.id ? "" : undefined} {...drag.handle(task)}>
      <PebbleButton task={task}>
        <Pebble task={task} />
        <span className={s.label}>
          <strong>{task.title}</strong>
          <span className="sr-only">, {CATEGORY_NAME[task.category]}, </span>
          <span>{task.done ? "Done" : duration(task.minutes)}</span>
        </span>
      </PebbleButton>
    </li>
  )
}

function Pile({
  drag,
  pile,
  away,
}: {
  readonly drag: Drag
  readonly pile: RefObject<HTMLElement | null>
  readonly away: boolean
}) {
  const { waiting } = usePlanner()
  const order = waiting.map((task) => task.id).join()
  return (
    <section
      className={s.pile}
      ref={pile}
      inert={away}
      aria-labelledby="pile-title"
      data-over={drag.overWaiting ? "" : undefined}
    >
      <h2 id="pile-title">The pile</h2>
      {waiting.length === 0 ? (
        <p>No pebbles left. Add a task, or lift one out of the stream.</p>
      ) : (
        <ul>
          {waiting.map((task) => (
            <PilePebble key={task.id} task={task} drag={drag} order={order} />
          ))}
        </ul>
      )}
    </section>
  )
}

function StreamPebble({ task, drag }: { readonly task: Task; readonly drag: Drag }) {
  const planner = usePlanner()
  const start = task.start ?? 0
  const ref = useLanding<HTMLLIElement>(task.id, start, DROP)
  const size = sizeOf(task.minutes)
  const y = top(start)
  const x = middle(y + size.height / 2)
  const inFocus = planner.focusTask?.id === task.id
  return (
    <li
      ref={ref}
      className={s.set}
      style={{ ...size, top: y + 2, left: `calc(${(x * 100).toFixed(2)}% - ${size.width / 2}px)` }}
      data-side={roomy(y + size.height / 2)}
      data-small={task.minutes < 30 ? "" : undefined}
      data-selected={planner.selected?.id === task.id ? "" : undefined}
      data-held={drag.dragged?.id === task.id ? "" : undefined}
      {...drag.handle(task)}
    >
      <PebbleButton task={task}>
        <Pebble task={task} />
        <span className={s.label} style={{ "--room": x > 0.5 ? x : 1 - x } as CSSProperties}>
          <strong>{task.title}</strong>
          <span className="sr-only">, {CATEGORY_NAME[task.category]}, </span>
          <span>
            {inFocus
              ? planner.left < 0
                ? `${countdown(-planner.left)} over`
                : `${countdown(planner.left)} left`
              : `${clock(start)}, ${duration(task.minutes)}`}
          </span>
          {task.done ? <span className="sr-only">, done</span> : null}
        </span>
      </PebbleButton>
    </li>
  )
}

function Stream({
  drag,
  scroller,
  track,
  away,
}: {
  readonly drag: Drag
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly track: RefObject<HTMLDivElement | null>
  readonly away: boolean
}) {
  const planner = usePlanner()
  const { now } = planner
  const { preview } = drag

  const [openAt] = useState(now)
  useEffect(() => {
    scroller.current?.scrollTo({ top: top(openAt) - 170 })
  }, [scroller, openAt])

  usePlacingInView((start) => {
    const view = scroller.current
    if (view === null) return
    const at = top(start)
    if (at < view.scrollTop + 30 || at > view.scrollTop + view.clientHeight - 280)
      scrollSmoothly(view, { top: at - 150 })
  })

  const size = preview === null ? null : sizeOf(preview.task.minutes)
  const at = preview === null ? 0 : top(preview.start)

  return (
    <section className={s.stream} inert={away} aria-labelledby="stream-title">
      <div className={s.streamHead}>
        <h2 id="stream-title">The stream</h2>
        <Button
          className={s.soft}
          onClick={() => scrollSmoothly(scroller.current, { top: top(now) - 170 })}
        >
          Go to now
        </Button>
      </div>
      <div className={s.scroller} ref={scroller}>
        <div className={s.track} ref={track} style={{ height: LENGTH }}>
          <svg viewBox={`0 0 100 ${LENGTH}`} preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <clipPath id="flowed">
                <rect x="-50" y="0" width="200" height={top(now)} />
              </clipPath>
            </defs>
            <path className={s.bank} d={STREAM} />
            <path className={s.water} d={STREAM} />
            <path className={s.flowed} d={STREAM} clipPath="url(#flowed)" />
            <path className={s.ripples} d={STREAM} />
          </svg>
          <div aria-hidden="true">
            {HOURS.map((hour) => {
              const y = top(hour * 60)
              const x = middle(y)
              return (
                <span
                  key={hour}
                  className={s.hour}
                  data-side={bankOf(y, planner.scheduled)}
                  style={{ top: y, left: `${x * 100}%` }}
                >
                  {clock(hour * 60)}
                </span>
              )
            })}
          </div>
          <div
            className={s.now}
            style={{ top: top(now), left: `${middle(top(now)) * 100}%` }}
            data-side={bankOf(top(now), planner.scheduled)}
          >
            <span>
              <span className="sr-only">Now </span>
              {clock(now)}
            </span>
          </div>
          <ul>
            {planner.scheduled.map((task) => (
              <StreamPebble key={task.id} task={task} drag={drag} />
            ))}
          </ul>
          {preview === null || size === null ? null : (
            <div
              className={s.preview}
              data-conflict={preview.conflict === null ? undefined : ""}
              style={{
                ...size,
                top: at + 2,
                left: `calc(${middle(at + size.height / 2) * 100}% - ${size.width / 2}px)`,
                borderRadius: shapeOf(preview.task.id),
              }}
              aria-hidden="true"
            >
              <span>{previewLabel(preview)}</span>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

/** Where the pebbles of a jar rest, row by row from the bottom, in the jar's own units. */
const restOf = (index: number, count: number) => {
  const wide = count > 10 ? 4 : 3
  const pair = wide * 2 - 1
  const row = Math.floor(index / pair) * 2 + (index % pair >= wide ? 1 : 0)
  const inRow = index % pair >= wide ? (index % pair) - wide : index % pair
  const size = count > 10 ? 38 : 50
  const across = row % 2 === 0 ? wide : wide - 1
  return {
    size,
    x: 110 + (inRow - (across - 1) / 2) * size,
    y: 262 - size * 0.42 - row * size * 0.74,
  }
}

const JAR =
  "M62 34 V50 C62 62 24 66 24 96 V246 C24 264 36 276 54 276 H166 C184 276 196 264 196 246 V96 C196 66 158 62 158 50 V34 Z"

function Jar({ away }: { readonly away: boolean }) {
  const planner = usePlanner()
  const { subject, focusTask, running, left } = planner
  const control = focusControl(planner)
  const count = subject === null ? 0 : subject.minutes / STEP
  const share = subject === null ? 0 : Math.min(1, planner.focusedOn(subject.id) / subject.minutes)
  const settled = Math.floor(share * count + 0.001)
  const surface = 272 - share * 196
  return (
    <section className={s.jar} inert={away} aria-labelledby="jar-title">
      <h2 id="jar-title">{subject?.title ?? "An empty jar"}</h2>
      <p>
        {subject === null
          ? "Press a pebble to choose what goes in."
          : `${settled} of ${count} pebbles in, ${CATEGORY_NAME[subject.category].toLowerCase()}`}
      </p>
      <svg
        className={s.glass}
        viewBox="0 0 220 290"
        aria-hidden="true"
        data-running={running ? "" : undefined}
      >
        <defs>
          <clipPath id="glass">
            <path d={JAR} />
          </clipPath>
        </defs>
        <path className={s.glassBack} d={JAR} />
        <g clipPath="url(#glass)">
          <g className={s.level} style={{ transform: `translateY(${surface}px)` }}>
            <path
              className={s.jarWater}
              d="M-220 0 C-185 -7 -145 -7 -110 0 S-35 7 0 0 S75 -7 110 0 S185 7 220 0 S295 -7 330 0 S405 7 440 0 V300 H-220 Z"
            />
          </g>
          {subject === null
            ? null
            : Array.from({ length: count }, (_, index) => {
                const { size, x, y } = restOf(index, count)
                const shape = { cx: x, cy: y, rx: size * 0.48, ry: size * 0.37 }
                return index < settled ? (
                  <ellipse
                    key={`${subject.id}-${index}-in`}
                    className={s.settled}
                    data-category={subject.category}
                    {...shape}
                  />
                ) : (
                  <ellipse key={`${subject.id}-${index}`} className={s.toCome} {...shape} />
                )
              })}
        </g>
        <path className={s.glassLine} d={JAR} />
        <rect className={s.lid} x="52" y="12" width="116" height="24" rx="9" />
        <path className={s.shine} d="M42 104 V200" />
      </svg>
      <p className={s.timer} role="timer" aria-label="Time left">
        {subject === null ? "00:00" : countdown(left)}
      </p>
      <p className={s.state}>
        {running
          ? left < 0
            ? "Past the plan"
            : "Filling up"
          : focusTask === null
            ? "Ready when you are"
            : "Paused"}
      </p>
      <div className={s.controls}>
        <Button className={s.start} disabled={control.disabled} onClick={control.run}>
          <control.icon size={22} stroke={2.25} aria-hidden="true" />
          {control.label}
        </Button>
        <Button className={s.stop} disabled={focusTask === null} onClick={planner.stop}>
          <IconPlayerStop size={22} stroke={2.25} aria-hidden="true" />
          Stop
        </Button>
      </div>
    </section>
  )
}

function LastWeek({ away }: { readonly away: boolean }) {
  const { week } = usePlanner()
  const totals = weekTotals(week)
  return (
    <section className={s.week} inert={away} aria-labelledby="week-title">
      <h2 id="week-title">Last week</h2>
      <p>
        {totals.done} of {totals.tasks} pebbles, {duration(totals.focused)} focused
      </p>
      <ol className={s.stacks} aria-hidden="true">
        {week.map((day, dayIndex) => (
          <li key={day.key}>
            {day.tasks
              .toSorted((a, b) => Number(a.done) - Number(b.done) || a.planned - b.planned)
              .map((task, index) => (
                <i
                  key={task.title}
                  data-category={task.category}
                  data-planned={task.done ? undefined : ""}
                  style={{
                    width: `${Math.min(100, 58 + task.planned * 0.35)}%`,
                    height: 12 + task.planned * 0.14,
                    borderRadius: shapeOf(task.title),
                    animationDelay: `${dayIndex * 50 + (day.tasks.length - index) * 60}ms`,
                  }}
                />
              ))}
            <span>{day.short.slice(0, 2)}</span>
          </li>
        ))}
      </ol>
      <p className={s.key} aria-hidden="true">
        <i /> planned, not finished
      </p>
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
          {week.map((day) => (
            <tr key={day.key}>
              <th scope="row">{day.short}</th>
              <td>{duration(day.focused)}</td>
              <td>{duration(day.planned)}</td>
              <td>
                {day.done}/{day.tasks.length}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
