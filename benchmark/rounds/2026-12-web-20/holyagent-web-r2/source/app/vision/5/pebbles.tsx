"use client"

import { Button } from "@base-ui/react/button"
import { ScrollArea } from "@base-ui/react/scroll-area"
import { Tabs } from "@base-ui/react/tabs"
import {
  IconCheck,
  IconFish,
  IconHomeHeart,
  IconMail,
  IconPalette,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRipple,
  IconStack2,
  IconMoodSmile,
  type TablerIcon,
  IconBottle,
  IconBasket,
} from "@tabler/icons-react"
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { type CategoryId, STEP, type Task } from "../../tide/data"
import { type Landing, useLanding, useMedia, useShuffle } from "../../tide/motion"
import { Notices } from "../../tide/notices"
import { PlacingBar, PlacingHandle, useTaskDrag } from "../../tide/placing"
import { Stage } from "../../tide/stage"
import { TaskDialog } from "../../tide/task-dialog"
import { TaskMenu } from "../../tide/task-menu"
import {
  categoryName,
  clock,
  dayAndMonth,
  hoursMinutes,
  length,
  remainingReading,
  shortWeekday,
  span,
  weekday,
} from "../../tide/time"
import type { useDrag } from "../../tide/use-drag"
import { type Tide, useTide } from "../../tide/use-tide"
import { reviewOf } from "../../tide/week"

import styles from "./pebbles.module.css"

type Drag = ReturnType<typeof useDrag>
type View = "pile" | "stream" | "jar" | "week"

const PLACES = { schedule: "Set in the stream", waiting: "Back to the pile" }
const SPRING: Landing = { duration: 560, easing: "cubic-bezier(0.3, 1.5, 0.5, 1)" }

const ICONS: Readonly<Record<CategoryId, TablerIcon>> = {
  making: IconPalette,
  people: IconMoodSmile,
  errands: IconMail,
  home: IconHomeHeart,
  health: IconFish,
}

/** How wide a pebble is, in pixels: its area grows with the time its task takes. */
const sizeOf = (minutes: number) => Math.round(9 * Math.sqrt(minutes))

const ROUNDS = [
  "52% 48% 46% 54% / 55% 50% 50% 45%",
  "46% 54% 52% 48% / 48% 56% 44% 52%",
  "55% 45% 50% 50% / 46% 48% 52% 54%",
  "48% 52% 56% 44% / 52% 45% 55% 48%",
]

/** The same pebble keeps the same outline wherever it lies. */
const roundOf = (id: string) => ROUNDS[(id.charCodeAt(id.length - 1) + id.length) % ROUNDS.length]

const Pebble = ({
  task,
  ref,
}: {
  readonly task: Task
  readonly ref?: RefObject<HTMLSpanElement | null>
}) => {
  const Icon = task.done ? IconCheck : ICONS[task.category]
  const size = sizeOf(task.minutes)
  return (
    <span
      ref={ref}
      className={styles["pebble"]}
      data-category={task.category}
      data-done={task.done || undefined}
      style={{ "--size": `${size}px`, borderRadius: roundOf(task.id) } as CSSProperties}
      aria-hidden="true"
    >
      <Icon size={Math.min(32, Math.max(18, size * 0.42))} />
    </span>
  )
}

/** The words of a task on a pale card, so they stay easy to read wherever they lie. */
const Label = ({ title, note }: { readonly title: string; readonly note: string }) => (
  <span className={styles["label"]}>
    <span className={styles["title"]}>{title}</span>
    <span className={styles["note"]}>{note}</span>
  </span>
)

const Resting = ({
  task,
  tide,
  drag,
}: {
  readonly task: Task
  readonly tide: Tide
  readonly drag: Drag
}) => {
  const pebble = useRef<HTMLSpanElement>(null)
  useLanding(task.id, task.start, pebble, SPRING)
  return (
    <li
      className={styles["resting"]}
      data-task={task.id}
      data-chosen={tide.selected?.id === task.id || undefined}
      data-done={task.done || undefined}
      data-lifted={drag.draggedId === task.id || undefined}
      onPointerDown={drag.press(task.id, false)}
    >
      <button
        type="button"
        className={styles["hold"]}
        data-focus=""
        aria-pressed={tide.selected?.id === task.id}
        onClick={() => tide.select(task.id)}
      >
        <Pebble task={task} ref={pebble} />
        <Label
          title={task.title}
          note={`${categoryName(task.category)}, ${length(task.minutes)}`}
        />
      </button>
      <TaskMenu task={task} tide={tide} places={PLACES} className={styles["dots"]} />
    </li>
  )
}

interface ViewProps {
  readonly tide: Tide
  readonly drag: Drag
}

const Pile = ({
  tide,
  drag,
  zone,
}: ViewProps & { readonly zone: RefObject<HTMLElement | null> }) => {
  const list = useRef<HTMLUListElement>(null)
  useShuffle(list, tide.waiting.map((task) => task.id).join(), SPRING)
  return (
    <section
      ref={zone}
      className={styles["pile"]}
      aria-labelledby="pile-title"
      data-target={drag.zone === "waiting" || undefined}
    >
      <h2 id="pile-title" tabIndex={-1} data-rescue="">
        The pile
      </h2>
      {tide.waiting.length === 0 ? (
        <p className={styles["empty"]}>
          The pile is empty. Add a task, or drag a pebble back out of the stream.
        </p>
      ) : (
        <ul ref={list}>
          {tide.waiting.map((task) => (
            <Resting key={task.id} task={task} tide={tide} drag={drag} />
          ))}
        </ul>
      )}
    </section>
  )
}

/** How the stream winds, in hours for one whole bend. */
const BEND = 5

/** The middle of the stream at an hour, in percent of the width. */
const middleAt = (hour: number, swing: number) => 50 + swing * Math.sin((hour / BEND) * 2 * Math.PI)

/** The outline of the stream, in percent across and hours down. */
const streamPath = (hours: number, swing: number, half: number) => {
  const step = 0.5
  const steps = Math.ceil(hours / step)
  const slope = (hour: number) =>
    ((swing * 2 * Math.PI) / BEND) * Math.cos((hour / BEND) * 2 * Math.PI)
  const bank = (side: -1 | 1) =>
    Array.from({ length: steps + 1 }, (_, index) => {
      const hour = Math.min(hours, index * step)
      const wide = half + Math.sin(hour * 1.7 + side) * 1.4
      return { hour, x: middleAt(hour, swing) + side * wide, slope: slope(hour) }
    })
  const draw = (points: ReturnType<typeof bank>) =>
    points
      .slice(1)
      .map((to, index) => {
        const from = points[index] ?? to
        const third = (to.hour - from.hour) / 3
        return `C${(from.x + from.slope * third).toFixed(2)} ${(from.hour + third).toFixed(3)} ${(to.x - to.slope * third).toFixed(2)} ${(to.hour - third).toFixed(3)} ${to.x.toFixed(2)} ${to.hour.toFixed(3)}`
      })
      .join("")
  const left = bank(-1)
  const right = bank(1).toReversed()
  const first = left[0]
  const turn = right[0]
  if (!first || !turn) return ""
  return `M${first.x} ${first.hour}${draw(left)}L${turn.x} ${turn.hour}${draw(right)}Z`
}

const Afloat = ({
  task,
  side,
  tide,
  drag,
  swing,
}: ViewProps & {
  readonly task: Task & { readonly start: number }
  readonly side: "left" | "right"
  readonly swing: number
}) => {
  const pebble = useRef<HTMLSpanElement>(null)
  useLanding(task.id, task.start, pebble, SPRING)
  const centre = task.start + task.minutes / 2 - tide.dayStart
  return (
    <li
      className={styles["afloat"]}
      data-task={task.id}
      data-side={side}
      data-chosen={tide.selected?.id === task.id || undefined}
      data-done={task.done || undefined}
      data-running={(tide.running && tide.timer?.taskId === task.id) || undefined}
      data-lifted={drag.draggedId === task.id || tide.placement?.id === task.id || undefined}
      style={
        {
          "--at": centre,
          "--x": middleAt(centre / 60, swing) + (side === "left" ? 7 : -7),
          "--size": `${sizeOf(task.minutes)}px`,
        } as CSSProperties
      }
      onPointerDown={drag.press(task.id, true)}
    >
      <button
        type="button"
        className={styles["hold"]}
        data-focus=""
        aria-pressed={tide.selected?.id === task.id}
        onClick={() => tide.select(task.id)}
        onContextMenu={() => tide.select(task.id)}
      >
        <Pebble task={task} ref={pebble} />
        <Label title={task.title} note={span(task.start, task.minutes)} />
      </button>
      <TaskMenu task={task} tide={tide} places={PLACES} className={styles["dots"]} />
    </li>
  )
}

const Preview = ({ tide, swing }: { readonly tide: Tide; readonly swing: number }) => {
  const { placement, placing, blocker } = tide
  if (placement === null || placing === null) return null
  const centre = placement.start + placing.minutes / 2 - tide.dayStart
  const style = {
    "--at": centre,
    "--x": middleAt(centre / 60, swing),
    "--size": `${sizeOf(placing.minutes)}px`,
    borderRadius: roundOf(placing.id),
  } as CSSProperties
  const words = (
    <span className={styles["label"]}>
      <span className={styles["title"]}>{span(placement.start, placing.minutes)}</span>
      <span className={styles["note"]}>
        {blocker === null ? "Room for it here" : `${blocker.title} lies here`}
      </span>
    </span>
  )
  return placement.via === "keys" ? (
    <PlacingHandle tide={tide} orientation="vertical" className={styles["preview"]} style={style}>
      {words}
    </PlacingHandle>
  ) : (
    <div className={styles["preview"]} style={style} aria-hidden="true">
      {words}
    </div>
  )
}

const Stream = ({
  tide,
  drag,
  zone,
  lane,
  narrow,
}: ViewProps & {
  readonly zone: RefObject<HTMLDivElement | null>
  readonly lane: RefObject<HTMLDivElement | null>
  readonly narrow: boolean
}) => {
  const { dayStart, dayEnd, minute } = tide
  const total = dayEnd - dayStart
  const hours = total / 60
  const swing = narrow ? 6 : 9
  const path = streamPath(hours, swing, narrow ? 21 : 18)

  const showNow = (behavior: ScrollBehavior) => {
    const scroller = zone.current
    if (!scroller || !lane.current) return
    const top = ((minute - dayStart) / total) * lane.current.offsetHeight
    scroller.scrollTo({ top: top - scroller.clientHeight * 0.4, behavior })
  }
  const open = useRef(showNow)
  useLayoutEffect(() => open.current("instant"), [])

  return (
    <section className={styles["stream"]} aria-labelledby="stream-title">
      <header>
        <h2 id="stream-title">Today’s stream</h2>
        <Button className={styles["soft"]} onClick={() => showNow("smooth")}>
          Now, {clock(minute)}
        </Button>
      </header>
      <div
        ref={zone}
        className={styles["flow"]}
        data-timeline=""
        data-target={drag.zone === "day" || undefined}
      >
        <div
          ref={lane}
          className={styles["lane"]}
          style={{ "--total": total, "--now": minute - dayStart } as CSSProperties}
        >
          <svg
            viewBox={`0 0 100 ${hours}`}
            preserveAspectRatio="none"
            className={styles["water"]}
            aria-hidden="true"
          >
            <clipPath id="banks">
              <path d={path} />
            </clipPath>
            <path className={styles["bed"]} d={path} />
            <g clipPath="url(#banks)">
              {tide.sessions.map((session) => (
                <rect
                  key={`${session.taskId}-${session.from}`}
                  className={styles["deep"]}
                  x="0"
                  width="100"
                  y={(session.from - dayStart) / 60}
                  height={(session.to - session.from) / 60}
                />
              ))}
              {[-9, 0, 9].map((shift, index) => (
                <path
                  key={shift}
                  className={styles["current"]}
                  data-line={index}
                  transform={`translate(${shift} 0)`}
                  d={Array.from({ length: hours * 4 + 1 }, (_, step) => {
                    const x = middleAt(step / 4, swing) + Math.sin(step * 1.3 + index * 2) * 1.2
                    return `${step === 0 ? "M" : "L"}${x.toFixed(2)} ${step / 4}`
                  }).join("")}
                />
              ))}
            </g>
          </svg>
          <ol className={styles["hours"]} aria-hidden="true">
            {Array.from({ length: hours + 1 }, (_, hour) => (
              <li
                key={hour}
                style={{ "--at": hour * 60 } as CSSProperties}
                data-near={Math.abs(dayStart + hour * 60 - minute) < 16 || undefined}
              >
                {clock(dayStart + hour * 60)}
              </li>
            ))}
          </ol>
          <div className={styles["now"]} aria-hidden="true">
            <span>{clock(minute)}</span>
          </div>
          <ol className={styles["pebbles"]} aria-label="Resting in the stream today">
            {tide.scheduled.map((task, index) => (
              <Afloat
                key={task.id}
                task={task}
                side={index % 2 === 0 ? "left" : "right"}
                tide={tide}
                drag={drag}
                swing={swing}
              />
            ))}
          </ol>
          {tide.placement?.via === "keys" ? (
            <button
              type="button"
              tabIndex={-1}
              className={styles["catch"]}
              aria-label="Move the pebble to where you press"
              onClick={(event) => {
                const box = event.currentTarget.getBoundingClientRect()
                const at = dayStart + ((event.clientY - box.top) / box.height) * total
                tide.movePlacement(at - (tide.placing?.minutes ?? 0) / 2)
              }}
            />
          ) : null}
          <Preview tide={tide} swing={swing} />
        </div>
      </div>
      {tide.placement?.via === "keys" ? (
        <PlacingBar
          tide={tide}
          place="Set down"
          className={styles["placing"]}
          step={styles["round"]}
          plain={styles["soft"]}
          primary={styles["strong"]}
        />
      ) : null}
    </section>
  )
}

const JAR = { left: 28, right: 172, floor: 214 }

/** Where the quarter hours of a task lie in the jar: rows from the floor up, each a bit shifted. */
const heapOf = (count: number) => {
  const radius = count <= 4 ? 25 : count <= 8 ? 21 : 16
  const across = Math.floor((JAR.right - JAR.left) / (radius * 2 + 1))
  const spots: Array<{ x: number; y: number }> = []
  let row = 0
  while (spots.length < count) {
    const inRow = Math.min(row % 2 === 0 ? across : across - 1, count - spots.length)
    const width = (inRow - 1) * (radius * 2 + 1)
    for (let index = 0; index < inRow; index += 1)
      spots.push({
        x: 100 - width / 2 + index * (radius * 2 + 1) + ((row * 7 + index * 5) % 5) - 2,
        y: JAR.floor - radius * 0.86 - row * radius * 1.56,
      })
    row += 1
  }
  const top = Math.min(...spots.map((spot) => spot.y)) - radius
  return { radius, spots, top }
}

const Jar = ({ task, tide }: { readonly task: Task; readonly tide: Tide }) => {
  const count = task.minutes / STEP
  const { radius, spots, top } = heapOf(count)
  const share = tide.shareOf(task)
  const through = Math.floor(share * count + 0.001)
  const level = JAR.floor + 2 - share * (JAR.floor + 2 - (top - 8))
  const timed = tide.timer?.taskId === task.id
  return (
    <svg
      viewBox="0 0 200 230"
      className={styles["jarGlass"]}
      data-running={tide.running || undefined}
      aria-hidden="true"
    >
      <clipPath id="inside">
        <path d="M24 60Q24 44 40 40H160Q176 44 176 60V196Q176 218 154 218H46Q24 218 24 196Z" />
      </clipPath>
      <path
        className={styles["glassBack"]}
        d="M24 60Q24 44 40 40H160Q176 44 176 60V196Q176 218 154 218H46Q24 218 24 196Z"
      />
      <g clipPath="url(#inside)">
        <g key={`${task.id}-${timed}`}>
          {spots.map((spot, index) => (
            <g
              key={index}
              className={styles["quarter"]}
              data-category={task.category}
              data-through={index < through || undefined}
              style={{ "--turn": index } as CSSProperties}
            >
              <ellipse
                cx={spot.x}
                cy={spot.y}
                rx={radius}
                ry={radius * 0.84}
                transform={`rotate(${((index * 37) % 24) - 12} ${spot.x} ${spot.y})`}
              />
            </g>
          ))}
        </g>
        <g className={styles["level"]} style={{ transform: `translateY(${level}px)` }}>
          <path
            className={styles["slosh"]}
            d="M-200 0Q-175 -7 -150 0T-100 0T-50 0T0 0T50 0T100 0T150 0T200 0T250 0T300 0T350 0T400 0V240H-200Z"
          />
        </g>
      </g>
      <path
        className={styles["glass"]}
        d="M24 60Q24 44 40 40H160Q176 44 176 60V196Q176 218 154 218H46Q24 218 24 196Z"
      />
      <path className={styles["shine"]} d="M38 70V150" />
      <rect className={styles["rim"]} x="34" y="22" width="132" height="18" rx="9" />
    </svg>
  )
}

const JarPanel = ({
  tide,
  drag,
  zone,
}: ViewProps & { readonly zone: RefObject<HTMLElement | null> }) => {
  const task = tide.focusTarget
  const text = task === null ? "" : remainingReading(tide.remainingOf(task))
  return (
    <section
      ref={zone}
      className={styles["jar"]}
      aria-labelledby="jar-title"
      data-target={drag.zone === "focus" || undefined}
    >
      <h2 id="jar-title">The jar</h2>
      {task === null ? (
        <p className={styles["empty"]}>
          The jar is empty. Choose a pebble, or drop one in to start its focus.
        </p>
      ) : (
        <div className={styles["jarBody"]} data-task={task.id}>
          <Jar task={task} tide={tide} />
          <div className={styles["about"]}>
            <p className={styles["title"]}>{task.title}</p>
            <p className={styles["note"]}>
              {task.start === null
                ? `${length(task.minutes)}, in the pile`
                : span(task.start, task.minutes)}
            </p>
            <p className={styles["digits"]} role="timer" data-long={text.length > 5 || undefined}>
              {text}
            </p>
            <p className={styles["note"]}>
              {tide.remainingOf(task) >= 0 ? "left, " : "over, "}
              {length(Math.floor(tide.focusedOf(task) / 60))} in the jar
            </p>
            <div className={styles["controls"]}>
              {tide.running ? (
                <Button className={styles["strong"]} onClick={tide.pause}>
                  <IconPlayerPauseFilled size={18} aria-hidden="true" />
                  Pause
                </Button>
              ) : (
                <Button
                  className={styles["strong"]}
                  disabled={task.done}
                  focusableWhenDisabled
                  onClick={() => tide.start(task.id)}
                >
                  <IconPlayerPlayFilled size={18} aria-hidden="true" />
                  {tide.paused ? "Resume" : "Start"}
                </Button>
              )}
              <Button
                className={styles["soft"]}
                disabled={tide.timer === null}
                focusableWhenDisabled
                onClick={tide.stop}
              >
                <IconPlayerStopFilled size={18} aria-hidden="true" />
                Stop
              </Button>
            </div>
            <div className={styles["controls"]}>
              <Button className={styles["soft"]} onClick={() => tide.toggleDone(task.id)}>
                <IconCheck size={18} aria-hidden="true" />
                {task.done ? "Open again" : "Done"}
              </Button>
              <TaskMenu
                key={task.id}
                task={task}
                tide={tide}
                places={PLACES}
                className={styles["round"]}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

const Week = ({ tide }: { readonly tide: Tide }) => {
  const review = reviewOf(tide)
  return (
    <section className={styles["week"]} aria-labelledby="week-title">
      <ScrollArea.Root className={styles["area"]}>
        <ScrollArea.Viewport className={styles["review"]}>
          <h2 id="week-title">The past week</h2>
          <p className={styles["sum"]}>
            <strong>{length(review.focused)}</strong> focused of {length(review.planned)} planned
          </p>
          <div className={styles["stacks"]} aria-hidden="true">
            {review.days.map((day) => (
              <div key={day.key} data-today={day.isToday || undefined}>
                <div className={styles["stack"]}>
                  {day.tasks
                    .toSorted((a, b) => Number(b.done) - Number(a.done) || b.minutes - a.minutes)
                    .map((task, index) => (
                      <span
                        key={task.key}
                        data-category={task.category}
                        data-open={!task.done || undefined}
                        style={
                          {
                            "--wide": `${Math.min(100, 46 + task.minutes * 0.4)}%`,
                            "--lean": `${((index * 53) % 9) - 4}deg`,
                            "--turn": index,
                          } as CSSProperties
                        }
                      />
                    ))}
                </div>
                <span>{shortWeekday(day.date).slice(0, 2)}</span>
              </div>
            ))}
          </div>
          <p className={styles["key"]} aria-hidden="true">
            <span /> finished <span data-open="" /> planned, not finished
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
              {review.days.map((day) => (
                <tr key={day.key} data-best={day.key === review.best.key || undefined}>
                  <th scope="row">{day.isToday ? "Today" : weekday(day.date)}</th>
                  <td>{hoursMinutes(day.focused)}</td>
                  <td>{hoursMinutes(day.planned)}</td>
                  <td>
                    {day.done}/{day.tasks.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className={styles["kinds"]} aria-label="Focused time by kind">
            {review.categories.map(({ id, name, focused }) => {
              const Icon = ICONS[id]
              return (
                <li key={id}>
                  <span className={styles["speck"]} data-category={id}>
                    <Icon size={16} aria-hidden="true" />
                  </span>
                  {name}
                  <span>{hoursMinutes(focused)}</span>
                </li>
              )
            })}
          </ul>
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar className={styles["track"]}>
          <ScrollArea.Thumb className={styles["thumb"]} />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>
    </section>
  )
}

const VIEWS = [
  { value: "pile", label: "Pile", icon: IconBasket },
  { value: "stream", label: "Stream", icon: IconRipple },
  { value: "jar", label: "Jar", icon: IconBottle },
  { value: "week", label: "Week", icon: IconStack2 },
] as const

const Page = () => {
  const tide = useTide()
  const narrow = useMedia("(max-width: 47.4375em)")
  const [view, setView] = useState<View>("stream")
  const flow = useRef<HTMLDivElement>(null)
  const lane = useRef<HTMLDivElement>(null)
  const pile = useRef<HTMLElement>(null)
  const jar = useRef<HTMLElement>(null)
  const drag = useTaskDrag(
    tide,
    { day: flow, waiting: pile, focus: jar },
    {
      ghost: "under",
      reach: 45,
      startAt: ({ y }, minutes) => {
        const box = lane.current?.getBoundingClientRect()
        if (!box) return tide.dayStart
        const at = ((y - box.top) / box.height) * (tide.dayEnd - tide.dayStart)
        return tide.dayStart + at - minutes / 2
      },
      onStart: () => setView("stream"),
    },
  )
  if (tide.placement !== null && view !== "stream") setView("stream")
  const dragged = tide.byId(drag.draggedId)

  const parts: Readonly<Record<View, ReactNode>> = {
    pile: <Pile tide={tide} drag={drag} zone={pile} />,
    stream: <Stream tide={tide} drag={drag} zone={flow} lane={lane} narrow={narrow} />,
    jar: <JarPanel tide={tide} drag={drag} zone={jar} />,
    week: <Week tide={tide} />,
  }

  const header = (
    <header className={styles["top"]}>
      <h1>
        {weekday(tide.today)} <span>{dayAndMonth(tide.today)}</span>
      </h1>
      <Button className={styles["strong"]} onClick={tide.openNew}>
        <IconPlus size={20} aria-hidden="true" />
        Add task
      </Button>
    </header>
  )

  return (
    <>
      {narrow ? (
        <Tabs.Root
          className={styles["page"]}
          render={<main />}
          value={view}
          onValueChange={(value: View) => setView(value)}
        >
          {header}
          {VIEWS.map(({ value }) => (
            <Tabs.Panel key={value} value={value} keepMounted className={styles["pane"]}>
              {parts[value]}
            </Tabs.Panel>
          ))}
          {tide.timed !== null && view !== "jar" ? (
            <div className={styles["drip"]}>
              <span className={styles["title"]}>{tide.timed.title}</span>
              <span className={styles["reading"]}>
                {remainingReading(tide.remainingOf(tide.timed))}
              </span>
              <Button
                className={styles["strong"]}
                onClick={() => (tide.running ? tide.pause() : tide.start(tide.timed?.id ?? ""))}
              >
                {tide.running ? "Pause" : "Resume"}
              </Button>
            </div>
          ) : null}
          <Tabs.List className={styles["tabs"]} aria-label="Views">
            {VIEWS.map(({ value, label, icon: Icon }) => (
              <Tabs.Tab key={value} value={value} className={styles["tab"]}>
                <Icon size={22} aria-hidden="true" />
                {label}
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.Root>
      ) : (
        <main className={styles["page"]}>
          {header}
          <div className={styles["ground"]}>
            {parts.pile}
            {parts.stream}
            {parts.jar}
            {parts.week}
          </div>
        </main>
      )}
      {dragged === null ? null : (
        <div ref={drag.attachGhost} className={styles["ghost"]}>
          <Pebble task={dragged} />
        </div>
      )}
      <TaskDialog
        tide={tide}
        mark={(category) => {
          const Icon = ICONS[category]
          return (
            <span className={styles["speck"]} data-category={category}>
              <Icon size={16} />
            </span>
          )
        }}
      />
      <Notices tide={tide} />
    </>
  )
}

/** Vision 5, Pebbles and Jar: tasks as pebbles that rest in a stream and settle in a jar. */
export const Pebbles = ({ fonts }: { readonly fonts: string }) => (
  <Stage className={`${styles["root"] ?? ""} ${fonts}`} name="Tide, Pebbles and Jar">
    <Page />
  </Stage>
)
