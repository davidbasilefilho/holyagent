"use client"

import {
  IconBottle,
  IconCalendarPlus,
  IconCheck,
  IconClock,
  IconPlus,
  IconRipple,
  IconStack2,
  IconStack3,
} from "@tabler/icons-react"
import { type CSSProperties, useLayoutEffect, useRef, useState } from "react"

import { CATEGORY_ICONS, FocusControls, PlacingBar } from "../../tide/controls"
import { type CategoryId, categoryLabel, type Task } from "../../tide/data"
import { boxAt, reducedMotion, type TaskDrag, useTaskDrag } from "../../tide/drag"
import { type Placing, usePlacing } from "../../tide/placing"
import { cx, Hidden, Shell, Spoken, Tip } from "../../tide/shell"
import { progressOf, remainingOf, type Tide, useTide } from "../../tide/store"
import { TaskDialog, useTaskDialog } from "../../tide/task-dialog"
import { TaskPopover } from "../../tide/task-popover"
import {
  clock,
  countdown,
  dateParts,
  DAY_LENGTH,
  DAY_START,
  dayShare,
  HOURS,
  hoursOf,
  length,
  span,
  STEP,
  weekOf,
} from "../../tide/time"
import { useView } from "../../tide/view"
import { Jar } from "./jar"

import styles from "./pebbles.module.css"

const VIEWS = ["stream", "pile", "jar", "week"] as const
/** The order the views lie in, from left to right. */
const PLACES = ["pile", "stream", "jar", "week"] as const

const SPRING = "cubic-bezier(0.34, 1.45, 0.64, 1)"

/** A longer task is a bigger pebble. */
const sizeOf = (minutes: number) => Math.round(16 + 6.2 * Math.sqrt(minutes))

/** Every pebble is a little different, but always the same for the same task. */
const SHAPES = [
  "58% 42% 52% 48% / 55% 56% 44% 45%",
  "46% 54% 44% 56% / 58% 48% 52% 42%",
  "52% 48% 60% 40% / 46% 56% 44% 54%",
  "44% 56% 50% 50% / 52% 44% 56% 48%",
] as const
const shapeOf = (key: string) =>
  SHAPES[(key.length * 3 + key.charCodeAt(key.length - 1)) % SHAPES.length]

function Pebble({
  task,
  size = sizeOf(task.minutes),
}: {
  readonly task: Task
  readonly size?: number
}) {
  const Icon = task.done ? IconCheck : CATEGORY_ICONS[task.category]
  return (
    <span
      className={styles["pebble"]}
      data-category={task.category}
      data-done={task.done || undefined}
      style={{ width: size, height: size * 0.86, borderRadius: shapeOf(task.id) }}
      aria-hidden="true"
    >
      <i style={{ transform: `translateY(${(1 - progressOf(task)) * 100}%)` }} />
      <Icon size={size < 46 ? 18 : 24} />
    </span>
  )
}

export function Pebbles() {
  return (
    <Shell skin={styles}>
      <Planner />
    </Shell>
  )
}

function Planner() {
  const tide = useTide()
  const dialog = useTaskDialog()
  const [view, show] = useView(VIEWS, "stream")
  const [openId, setOpenId] = useState<string | null>(null)
  const placing = usePlacing(tide, {
    onBegin: () => {
      setOpenId(null)
      show("stream")
    },
  })
  const trayRef = useRef<HTMLElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const streamRef = useRef<HTMLDivElement>(null)
  const drag = useTaskDrag({
    tide,
    onLift: () => show("stream"),
    reach: 45,
    settle: { duration: 560, easing: SPRING },
    scroller: () => scrollRef.current,
    locate: (x, y) => {
      if (boxAt(trayRef.current, x, y)) return { zone: "list" }
      const stream = streamRef.current?.getBoundingClientRect()
      if (!boxAt(scrollRef.current, x, y) || stream === undefined) return undefined
      return { zone: "day", minute: DAY_START + ((y - stream.top) / stream.height) * DAY_LENGTH }
    },
  })
  const open = (task: Task) => {
    tide.select(task.id)
    setOpenId((current) => (current === task.id ? null : task.id))
  }
  const date = dateParts(tide.now)
  const running = tide.phase === "running" ? tide.focusTask : undefined
  const tabs = [
    { id: "pile", label: "Pile", Icon: IconStack2 },
    { id: "stream", label: "Stream", Icon: IconRipple },
    { id: "jar", label: running ? countdown(remainingOf(running)) : "Jar", Icon: IconBottle },
    { id: "week", label: "Week", Icon: IconStack3 },
  ] as const

  return (
    <div className={cx(styles["theme"], styles["root"])}>
      <header className={styles["header"]}>
        <h1>
          {date.weekday}
          <span>
            {date.day} {date.month}
          </span>
        </h1>
        <p>
          {tide.totals.done} of {tide.totals.count} pebbles done today
        </p>
        <button id="add-task" type="button" className={styles["add"]} onClick={dialog.add}>
          <IconPlus size={22} aria-hidden="true" />
          Add task
        </button>
      </header>
      <main className={styles["main"]} style={{ "--place": PLACES.indexOf(view) } as CSSProperties}>
        <section
          className={styles["tray"]}
          aria-labelledby="tray-title"
          ref={trayRef}
          data-on={view === "pile" || undefined}
          data-over={drag.target?.zone === "list" || undefined}
        >
          <Tray tide={tide} drag={drag} placing={placing} openId={openId} open={open} />
        </section>
        <section
          className={styles["streamPanel"]}
          aria-labelledby="stream-title"
          data-on={view === "stream" || undefined}
        >
          <Stream
            tide={tide}
            drag={drag}
            placing={placing}
            openId={openId}
            open={open}
            scrollRef={scrollRef}
            streamRef={streamRef}
          />
        </section>
        <section
          className={styles["jarPanel"]}
          aria-labelledby="jar-title"
          data-on={view === "jar" || undefined}
        >
          <Focus tide={tide} />
        </section>
        <section
          className={styles["weekPanel"]}
          aria-labelledby="week-title"
          data-on={view === "week" || undefined}
        >
          <Week tide={tide} />
        </section>
      </main>
      <nav className={styles["nav"]} aria-label="Views">
        {tabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={id === view ? "page" : undefined}
            onClick={() => {
              setOpenId(null)
              show(id)
            }}
          >
            <Icon size={24} aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>
      <TaskPopover
        tide={tide}
        placing={placing}
        edit={dialog.edit}
        id={drag.held === null ? openId : null}
        close={() => setOpenId(null)}
        list="pile"
        skin={styles}
        side="right"
        onFocusStart={() => show("jar")}
      />
      <PlacingBar placing={placing} skin={styles} />
      {drag.held && (
        <div ref={drag.ghostRef} className={styles["ghost"]}>
          <Pebble task={drag.held.task} />
          <span className={styles["card"]}>{drag.held.task.title}</span>
        </div>
      )}
      <TaskDialog
        tide={tide}
        dialog={dialog}
        skin={styles}
        mark={(category) => <Dot of={category} />}
      />
      <Spoken>{tide.spoken}</Spoken>
    </div>
  )
}

const Dot = ({ of }: { readonly of: CategoryId }) => {
  const Icon = CATEGORY_ICONS[of]
  return (
    <span className={styles["dot"]} data-category={of} aria-hidden="true">
      <Icon size={16} />
    </span>
  )
}

/** Lets the pebbles of the tray roll to their new places when one leaves or joins. */
const useRolling = (ids: string) => {
  const listRef = useRef<HTMLUListElement>(null)
  const tops = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const items = [...(listRef.current?.children ?? [])].filter(
      (item): item is HTMLElement => item instanceof HTMLElement,
    )
    const before = tops.current
    tops.current = new Map(items.map((item) => [item.dataset["id"] ?? "", item.offsetTop]))
    if (reducedMotion()) return
    for (const item of items) {
      const from = before.get(item.dataset["id"] ?? "")
      const shift = from === undefined ? 0 : from - item.offsetTop
      if (shift === 0) continue
      item.animate([{ transform: `translateY(${shift}px)` }, { transform: "none" }], {
        duration: 520,
        easing: SPRING,
      })
    }
  }, [ids])
  return listRef
}

interface PartProps {
  readonly tide: Tide
  readonly drag: TaskDrag
  readonly placing: Placing
  readonly openId: string | null
  readonly open: (task: Task) => void
}

function Tray({ tide, drag, placing, openId, open }: PartProps) {
  const listRef = useRolling(tide.waiting.map((task) => task.id).join(" "))
  return (
    <>
      <h2 id="tray-title">Pile</h2>
      <ul ref={listRef}>
        {tide.waiting.map((task) => (
          <li key={task.id} data-id={task.id} data-held={drag.isHeld(task.id) || undefined}>
            <button
              id={`task-${task.id}`}
              type="button"
              className={styles["trayItem"]}
              aria-haspopup="dialog"
              aria-expanded={openId === task.id}
              onPointerDown={drag.pick(task)}
              onClick={() => open(task)}
            >
              <span className={styles["seat"]}>
                <Pebble task={task} />
              </span>
              <span className={styles["trayText"]}>
                {task.title}
                <small>
                  <Hidden>{categoryLabel(task.category)}, </Hidden>
                  {length(task.minutes)}
                  {task.done && ", done"}
                </small>
              </span>
            </button>
            <Tip label="Schedule" skin={styles} side="bottom">
              <button
                type="button"
                className={styles["icon"]}
                aria-label={`Schedule ${task.title}`}
                onClick={() => placing.begin(task)}
              >
                <IconCalendarPlus size={20} aria-hidden="true" />
              </button>
            </Tip>
          </li>
        ))}
      </ul>
      {tide.waiting.length === 0 && (
        <p className={styles["empty"]}>The pile is empty. Every pebble is in the stream.</p>
      )}
    </>
  )
}

// The stream winds down the panel in soft curves. These are pixels.
const HOUR = 96
const LENGTH = (DAY_LENGTH / 60) * HOUR
const BED = { center: 108, swing: 17, wave: 460, width: 104 }

const bankAt = (y: number) => BED.center + BED.swing * Math.sin((y / BED.wave) * Math.PI * 2)
const yOf = (minute: number) => dayShare(minute) * LENGTH

const COURSE = Array.from({ length: Math.ceil((LENGTH + 80) / 12) + 1 }, (_, index) => {
  const y = index * 12 - 40
  return `${index === 0 ? "M" : "L"}${bankAt(y).toFixed(1)} ${y}`
}).join(" ")

function Stream({
  tide,
  drag,
  placing,
  openId,
  open,
  scrollRef,
  streamRef,
}: PartProps & {
  readonly scrollRef: React.RefObject<HTMLDivElement | null>
  readonly streamRef: React.RefObject<HTMLDivElement | null>
}) {
  const toNow = (behavior: ScrollBehavior) => {
    const scroller = scrollRef.current
    scroller?.scrollTo({ top: yOf(tide.minute) - scroller.clientHeight / 3, behavior })
  }
  // The stream opens at the present moment.
  const opened = useRef(false)
  useLayoutEffect(() => {
    if (opened.current) return
    opened.current = true
    toNow("instant")
  })
  const target =
    drag.held && drag.target?.zone === "day"
      ? { ...drag.target, minutes: drag.held.task.minutes }
      : undefined
  const { active } = placing
  const landing = (start: number, minutes: number) => ({
    top: yOf(start),
    height: (minutes / 60) * HOUR,
    left: bankAt(yOf(start)) - 58,
  })

  return (
    <>
      <div className={styles["streamHead"]}>
        <h2 id="stream-title">Today</h2>
        <button
          type="button"
          className={styles["soft"]}
          onClick={() => toNow(reducedMotion() ? "instant" : "smooth")}
        >
          <IconClock size={20} aria-hidden="true" />
          Now
        </button>
      </div>
      <div className={styles["scroll"]} ref={scrollRef}>
        <div className={styles["stream"]} ref={streamRef} style={{ height: LENGTH }}>
          <svg width={200} height={LENGTH} aria-hidden="true">
            <path className={styles["bank"]} d={COURSE} strokeWidth={BED.width + 6} />
            <path className={styles["bed"]} d={COURSE} strokeWidth={BED.width} />
            {[-30, 4, 34].map((offset, index) => (
              <path
                key={offset}
                className={styles["current"]}
                d={COURSE}
                style={{
                  transform: `translateX(${offset}px)`,
                  animationDelay: `${index * -4}s`,
                }}
              />
            ))}
          </svg>
          {HOURS.map((hour) => (
            <span
              key={hour}
              className={styles["hour"]}
              style={{ top: yOf(hour), left: bankAt(yOf(hour)) - BED.width / 2 - 34 }}
              aria-hidden="true"
            >
              {hour / 60}
            </span>
          ))}
          {tide.minute >= DAY_START && (
            <div
              className={styles["now"]}
              style={{ top: yOf(tide.minute), width: bankAt(yOf(tide.minute)) + 60 }}
            >
              <span>
                <Hidden>Now </Hidden>
                {clock(tide.minute)}
              </span>
            </div>
          )}
          <ol>
            {tide.scheduled.map((task, index) => {
              const start = task.start ?? 0
              const size = sizeOf(task.minutes)
              const top = yOf(start)
              // Short tasks can follow closely, so their pebbles take turns at the two banks.
              const aside = task.minutes > 30 ? 0 : index % 2 === 0 ? -20 : 20
              const height = (task.minutes / 60) * HOUR
              return (
                <li
                  key={task.id}
                  style={{ top, height, left: bankAt(top + size / 2) - 58 }}
                  data-held={drag.isHeld(task.id) || undefined}
                >
                  <button
                    id={`task-${task.id}`}
                    type="button"
                    className={styles["resting"]}
                    data-size={
                      task.minutes === STEP ? "line" : task.minutes >= 45 ? "tall" : undefined
                    }
                    aria-haspopup="dialog"
                    aria-expanded={openId === task.id}
                    onPointerDown={drag.pick(task)}
                    onClick={() => open(task)}
                  >
                    <span
                      className={styles["spot"]}
                      style={{
                        transform: `translateX(${aside}px)`,
                        animationDelay: `${index * 45}ms`,
                      }}
                    >
                      <Pebble task={task} />
                    </span>
                    <span
                      className={styles["card"]}
                      data-running={tide.isTimed(task.id) || undefined}
                    >
                      <span>{task.title}</span>
                      <small>
                        <Hidden>
                          , {categoryLabel(task.category)}, {task.done && "done, "}
                        </Hidden>
                        {span(start, task.minutes)}
                      </small>
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
          {target && (
            <div
              className={styles["outline"]}
              data-clash={target.clash !== undefined || undefined}
              style={landing(target.start, target.minutes)}
            >
              {target.clash ? `Overlaps ${target.clash.title}` : span(target.start, target.minutes)}
            </div>
          )}
          {active && (
            <>
              <div
                className={styles["catcher"]}
                aria-hidden="true"
                onClick={(event) => {
                  const box = event.currentTarget.getBoundingClientRect()
                  placing.moveTo(DAY_START + ((event.clientY - box.top) / box.height) * DAY_LENGTH)
                }}
              />
              <div
                {...placing.sliderProps}
                ref={placing.sliderRef}
                className={styles["outline"]}
                style={landing(active.start, active.task.minutes)}
              >
                {span(active.start, active.task.minutes)}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  )
}

const STATUS = {
  idle: "Next in the jar",
  running: "The jar is filling",
  paused: "The jar rests",
  finished: "The jar is full",
} as const

function Focus({ tide }: { readonly tide: Tide }) {
  const { focusTask: task, phase } = tide
  return (
    <>
      <h2 id="jar-title">Jar</h2>
      {task === undefined ? (
        <p className={styles["empty"]}>Every pebble is done. Add a task to fill the jar again.</p>
      ) : (
        <>
          <Jar task={task} on={phase !== "idle"} />
          <p className={styles["status"]}>{STATUS[phase]}</p>
          <p className={styles["subject"]}>{task.title}</p>
          <p className={styles["numerals"]} role="timer" aria-label="Time left">
            {countdown(remainingOf(task))}
          </p>
          <p className={styles["status"]}>
            {length(task.focused / 60)} of {length(task.minutes)} done
          </p>
          <FocusControls tide={tide} skin={styles} iconSize={22} />
        </>
      )}
    </>
  )
}

function Week({ tide }: { readonly tide: Tide }) {
  const week = weekOf(tide.now, tide.tasks)
  return (
    <>
      <h2 id="week-title">Last seven days</h2>
      <p className={styles["weekSum"]}>
        <strong>{length(week.focused)}</strong> focused, of {length(week.planned)} planned
      </p>
      <ol className={styles["stacks"]} aria-hidden="true">
        {week.days.map((day) => (
          <li key={day.key}>
            <div>
              {day.tasks.map((task, index) => {
                const size = Math.round(12 + task.minutes / 7)
                return (
                  <i
                    key={`${task.title} ${task.start ?? ""}`}
                    data-category={task.category}
                    data-done={task.done || undefined}
                    style={{
                      height: `calc(${size}px * var(--scale))`,
                      width: `${70 + Math.min(30, task.minutes / 3)}%`,
                      borderRadius: shapeOf(task.title),
                      animationDelay: `${day.key * 50 + index * 40}ms`,
                    }}
                  />
                )
              })}
            </div>
            <span data-today={day.today || undefined}>{day.weekday.slice(0, 2)}</span>
          </li>
        ))}
      </ol>
      <p className={styles["key"]} aria-hidden="true">
        <span>
          <i data-done data-category="home" /> done
        </span>
        <span>
          <i /> only planned
        </span>
      </p>
      <table className={styles["table"]}>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Focused</th>
            <th scope="col">Planned</th>
            <th scope="col">Done</th>
          </tr>
        </thead>
        <tbody>
          {week.days.map((day) => (
            <tr key={day.key}>
              <th scope="row">{day.today ? "Today" : day.weekday}</th>
              <td>{hoursOf(day.focused)}</td>
              <td>{hoursOf(day.planned)}</td>
              <td>
                {day.done} of {day.count}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
