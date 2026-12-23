"use client"

import { Popover } from "@base-ui/react/popover"
import {
  IconArrowBackUp,
  IconArrowsMove,
  IconBulb,
  IconCheck,
  IconHeart,
  IconMailOpened,
  IconMug,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconSpeakerphone,
  IconTrash,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react"

import { type Category, CATEGORY_NAME, DAY_START, type Task } from "../../tide/data"
import { TaskEditor, useEditor } from "../../tide/editor"
import { NoticeBar, PlaceBar, SpeedToggle } from "../../tide/parts"
import {
  focusMovedOn,
  focusTask,
  type Placing,
  PlaceSlider,
  placementText,
  prefersStill,
  usePlacing,
} from "../../tide/placing"
import { remaining, type Scheduled, share, type Tide, useTide } from "../../tide/store"
import {
  bestDay,
  clock,
  countdown,
  dateParts,
  HOURS,
  lastWeek,
  length,
  type PastDay,
  useToday,
  weekTotals,
} from "../../tide/time"
import { Jar } from "./jar"

import styles from "./pebbles.module.css"

const VIEWS = ["pile", "stream", "jar", "week"] as const
type View = (typeof VIEWS)[number]

const ICONS = {
  deep: IconBulb,
  meeting: IconSpeakerphone,
  admin: IconMailOpened,
  health: IconHeart,
  home: IconMug,
} as const

/** A drop that overshoots a little and settles. */
const SPRING =
  "linear(0, 0.32 10%, 0.86 24%, 1.07 36%, 1.09 42%, 1.02 56%, 0.985 68%, 1.004 84%, 1)"

/** How wide a pebble is: its area grows with the length of its task. */
const sizeOf = (minutes: number) => Math.min(122, Math.round(6 + 9.2 * Math.sqrt(minutes)))

/** Every pebble has its own outline, the same each time it is drawn. */
const outlineOf = (id: string) => {
  const seed = Array.from(id).reduce((total, letter) => total + letter.charCodeAt(0), 0)
  const at = (index: number) => 42 + ((seed * (index + 3) * 7) % 17)
  return `${at(1)}% ${100 - at(1)}% ${at(2)}% ${100 - at(2)}% / ${at(3)}% ${at(4)}% ${100 - at(4)}% ${100 - at(3)}%`
}

function Pebble({
  task,
  settles = true,
}: {
  readonly task: Pick<Task, "id" | "duration" | "category" | "done">
  readonly settles?: boolean
}) {
  const Icon = task.done ? IconCheck : ICONS[task.category]
  const size = sizeOf(task.duration)
  return (
    <span
      className={styles.pebble}
      data-category={task.category}
      data-block={settles ? task.id : undefined}
      data-drag-box=""
      style={{ width: size, height: Math.round(size * 0.88), borderRadius: outlineOf(task.id) }}
    >
      <Icon aria-hidden="true" size={Math.round(14 + size / 7)} stroke={2} />
    </span>
  )
}

function Mark({ category }: { readonly category: Category }) {
  const Icon = ICONS[category]
  return (
    <span className={styles.mark} data-category={category}>
      <Icon aria-hidden="true" size={16} stroke={2} />
    </span>
  )
}

// The stream. Its drawing is a fixed width in pixels, so a pebble's place needs no measuring.
const HOUR = 88
const LENGTH = 18 * HOUR
const BANK = 54
const bend = (y: number) => 134 + 30 * Math.sin((y / LENGTH) * Math.PI * 9 + 0.6)
const yOf = (minute: number) => ((minute - DAY_START) / 60) * HOUR

const course = (shift = 0) =>
  Array.from({ length: LENGTH / 22 + 3 }, (_, index) => {
    const y = (index - 1) * 22
    return `${index === 0 ? "M" : "L"}${(bend(y) + shift).toFixed(1)} ${y}`
  }).join("")

const taskPopover = Popover.createHandle<string>()

/** Slides what is left in a list to its new place when something leaves it or joins it. */
const useShift = (order: string) => {
  const list = useRef<HTMLUListElement>(null)
  const places = useRef(new Map<Element, readonly [number, number]>())
  useLayoutEffect(() => {
    if (list.current === null) return
    const next = new Map<Element, readonly [number, number]>()
    for (const item of list.current.children) {
      if (!(item instanceof HTMLElement)) continue
      const place = [item.offsetLeft, item.offsetTop] as const
      const before = places.current.get(item)
      next.set(item, place)
      if (before !== undefined && !prefersStill() && String(before) !== String(place))
        item.animate(
          [
            { transform: `translate(${before[0] - place[0]}px, ${before[1] - place[1]}px)` },
            { transform: "none" },
          ],
          { duration: 620, easing: SPRING },
        )
    }
    places.current = next
  }, [order])
  return list
}

/** Vision 5, Pebbles and Jar: tasks are pebbles, the day is a stream and focus fills a jar. */
export function Pebbles({ builtOn, fonts }: { readonly builtOn: string; readonly fonts: string }) {
  const tide = useTide("pile")
  const editor = useEditor()
  const today = useToday(builtOn)
  const [view, setView] = useState<View>("stream")
  const pile = useRef<HTMLElement>(null)
  const pileTab = useRef<HTMLButtonElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const water = useRef<HTMLDivElement>(null)
  const theme = `${styles.theme} ${fonts}`

  const within = (element: HTMLElement | null, x: number, y: number) => {
    const box = element?.getBoundingClientRect()
    return (
      box !== undefined &&
      box.width > 0 &&
      x >= box.left &&
      x <= box.right &&
      y >= box.top &&
      y <= box.bottom
    )
  }

  const placing = usePlacing({
    tide,
    hang: "middle",
    hold: 110,
    minuteAt: (x, y) => {
      const box = water.current?.getBoundingClientRect()
      if (box === undefined || !within(scroller.current, x, y)) return null
      return DAY_START + ((y - box.top) / HOUR) * 60
    },
    overTray: (x, y) => within(pile.current, x, y) || within(pileTab.current, x, y),
    scrollers: () => [scroller.current],
    onBegin: () => setView("stream"),
    settle: { duration: 640, easing: SPRING },
  })
  const { placement } = placing

  const toNow = (smooth: boolean) =>
    scroller.current?.scrollTo({
      top: yOf(tide.now) - scroller.current.clientHeight * 0.34,
      behavior: smooth && !prefersStill() ? "smooth" : "auto",
    })
  useEffect(() => {
    toNow(false)
    // oxlint-disable-next-line react/exhaustive-deps -- only as the page opens
  }, [])

  const list = useShift(tide.waiting.map((task) => task.id).join())
  const date = dateParts(today)

  return (
    <main className={`${theme} ${styles.root}`}>
      <header className={styles.header}>
        <h1>
          {date.weekday} {date.day} {date.month}
        </h1>
        <SpeedToggle tide={tide} className={styles.plain} />
        <button type="button" className={styles.plum} onClick={editor.add}>
          <IconPlus aria-hidden="true" size={20} stroke={2.5} /> Add task
        </button>
      </header>

      <div className={styles.views} data-view={view}>
        <section
          ref={pile}
          className={styles.pile}
          aria-labelledby="pile-title"
          data-shown={view === "pile" ? "" : undefined}
          data-over={placement?.overTray === true ? "" : undefined}
        >
          <h2 id="pile-title">Pile</h2>
          <p>
            {tide.waiting.length === 0
              ? "The pile is empty. Add a task, or drag a pebble back here."
              : "Drag a pebble into the stream, or press it for more."}
          </p>
          <ul ref={list}>
            {tide.waiting.map((task) => (
              <li key={task.id} data-lifted={placement?.taskId === task.id ? "" : undefined}>
                <Popover.Trigger
                  handle={taskPopover}
                  payload={task.id}
                  id={`task-${task.id}`}
                  className={styles.stone}
                  onClick={() => tide.select(task.id)}
                  {...placing.handle(task)}
                >
                  <Pebble task={task} />
                  <span className={styles.tag}>
                    <strong>{task.title}</strong>
                    <small>{length(task.duration)}</small>
                  </span>
                </Popover.Trigger>
              </li>
            ))}
          </ul>
        </section>

        <section
          className={styles.stream}
          aria-labelledby="stream-title"
          data-shown={view === "stream" ? "" : undefined}
        >
          <div className={styles.streamHead}>
            <h2 id="stream-title">Today&rsquo;s stream</h2>
            <button type="button" className={styles.plain} onClick={() => toNow(true)}>
              Now {clock(tide.now)}
            </button>
          </div>
          <div ref={scroller} className={styles.scroller}>
            <div ref={water} className={styles.water} style={{ height: LENGTH }}>
              <Course now={tide.now} />
              <ol aria-label="Scheduled tasks">
                <Stones tide={tide} placing={placing} />
              </ol>
              <Preview placing={placing} />
            </div>
          </div>
          <PlaceBar placing={placing} className={styles.placeBar} />
        </section>

        <JarPanel tide={tide} shown={view === "jar"} />
        <WeekPanel days={lastWeek(today)} shown={view === "week"} />
      </div>

      <nav className={styles.tabs} aria-label="Views">
        {VIEWS.map((name) => (
          <button
            key={name}
            ref={name === "pile" ? pileTab : undefined}
            type="button"
            aria-current={view === name ? "page" : undefined}
            onClick={() => setView(name)}
          >
            {{ pile: "Pile", stream: "Stream", jar: "Jar", week: "Week" }[name]}
            {name === "jar" && tide.active !== null ? (
              <span>{countdown(remaining(tide.active))}</span>
            ) : null}
          </button>
        ))}
      </nav>

      {placing.dragging && placement !== null ? (
        <div ref={placing.ghostRef} className={styles.ghost} aria-hidden="true">
          <Pebble task={placement.task} settles={false} />
        </div>
      ) : null}
      <TaskPopover tide={tide} placing={placing} onEdit={editor.edit} theme={theme} />
      <TaskEditor
        tide={tide}
        editor={editor}
        className={`${theme} ${styles.dialog}`}
        backdropClassName={styles.veil}
        mark={Mark}
        onAdded={() => setView("pile")}
      />
      <NoticeBar tide={tide} className={styles.notice} />
    </main>
  )
}

interface Shared {
  readonly tide: Tide
  readonly placing: Placing
}

/** The water of the day, its hours along the left bank and the present moment across it. */
function Course({ now }: { readonly now: number }) {
  const y = yOf(now)
  return (
    <div aria-hidden="true">
      <svg className={styles.course} width="230" height={LENGTH} viewBox={`0 0 230 ${LENGTH}`}>
        <path className={styles.bank} d={course()} strokeWidth={BANK * 2 + 6} />
        <path className={styles.bed} d={course()} strokeWidth={BANK * 2} />
        <path className={styles.current} d={course(-26)} />
        <path className={styles.current} d={course(4)} />
        <path className={styles.current} d={course(32)} />
      </svg>
      {HOURS.map((hour) => {
        const at = yOf(hour * 60)
        return (
          <span
            key={hour}
            className={styles.hour}
            data-hidden={Math.abs(hour * 60 - now) < 16 ? "" : undefined}
            style={{ transform: `translate(${bend(at) - BANK - 42}px, ${at}px)` }}
          >
            {hour}
          </span>
        )
      })}
      <span className={styles.now} style={{ transform: `translateY(${y}px)` }}>
        <span style={{ marginLeft: Math.max(0, bend(y) - BANK - 62) }}>{clock(now)}</span>
      </span>
    </div>
  )
}

/** Lays the name cards along the right bank, each a little lower when the one above needs room. */
const cardsOf = (tasks: ReadonlyArray<Scheduled>) => {
  let free = 0
  return tasks.map((task) => {
    const height = task.title.length > 16 ? 66 : 48
    const y = Math.max(free, yOf(task.start + task.duration / 2) - height / 2)
    free = y + height + 4
    return y
  })
}

/** How far a pebble lies off the middle: a habit of its own, or beside a neighbour that is close. */
const sidesOf = (tasks: ReadonlyArray<Scheduled>) => {
  const sides: Array<number> = []
  tasks.forEach((task, index) => {
    const before = tasks[index - 1]
    const own = task.id.length % 2 === 0 ? 13 : -13
    const gap =
      before === undefined
        ? Number.POSITIVE_INFINITY
        : yOf(task.start + task.duration / 2) - yOf(before.start + before.duration / 2)
    const reach =
      before === undefined ? 0 : (sizeOf(before.duration) + sizeOf(task.duration)) * 0.44
    sides.push(gap < reach ? ((sides[index - 1] ?? 0) > 0 ? -30 : 30) : own)
  })
  return sides
}

function Stones({ tide, placing }: Shared) {
  const cards = cardsOf(tide.scheduled)
  const sides = sidesOf(tide.scheduled)
  return tide.scheduled.map((task, index) => {
    const y = yOf(task.start + task.duration / 2)
    const x = bend(y) + (sides[index] ?? 0)
    const size = sizeOf(task.duration)
    const card = cards[index] ?? y
    return (
      <li key={task.id} data-lifted={placing.placement?.taskId === task.id ? "" : undefined}>
        <Popover.Trigger
          handle={taskPopover}
          payload={task.id}
          id={`task-${task.id}`}
          className={styles.stone}
          style={{ top: y - size * 0.44, left: x - size / 2, height: Math.round(size * 0.88) }}
          data-done={task.done ? "" : undefined}
          data-selected={tide.selectedId === task.id ? "" : undefined}
          onClick={() => tide.select(task.id)}
          {...placing.handle(task)}
        >
          <Pebble task={task} />
          <span
            className={styles.tag}
            style={{ top: card - (y - size * 0.44), left: bend(y) + BANK + 14 - (x - size / 2) }}
          >
            <strong>{task.title}</strong>
            <small>
              {clock(task.start)} to {clock(task.start + task.duration)}
              {task.done ? <span className="tide-hidden">, done</span> : null}
            </small>
          </span>
        </Popover.Trigger>
      </li>
    )
  })
}

function Preview({ placing }: { readonly placing: Placing }) {
  const { placement } = placing
  if (placement === null || placement.start === null) return null
  const { task } = placement
  const y = yOf(placement.start + task.duration / 2)
  const size = sizeOf(task.duration)
  const style: CSSProperties = {
    top: y - size * 0.44,
    left: bend(y) - size / 2,
    width: size,
    height: Math.round(size * 0.88),
    borderRadius: outlineOf(task.id),
  }
  const text = <span>{placementText(placement)}</span>
  return placement.mode === "keys" ? (
    <PlaceSlider placing={placing} placement={placement} className={styles.preview} style={style}>
      {text}
    </PlaceSlider>
  ) : (
    <div
      className={styles.preview}
      style={style}
      data-conflict={placement.conflict === undefined ? undefined : ""}
      aria-hidden="true"
    >
      {text}
    </div>
  )
}

/** What a pebble offers when it is pressed, beside the pebble itself. */
function TaskPopover({
  tide,
  placing,
  onEdit,
  theme,
}: Shared & { readonly onEdit: (task: Task) => void; readonly theme: string }) {
  // An action that moves the keyboard elsewhere must not have it taken back as the popover shuts.
  const leaves = useRef(false)
  const act = (action: () => void, moves = false) => {
    leaves.current = moves
    taskPopover.close()
    action()
  }
  return (
    <Popover.Root handle={taskPopover}>
      {({ payload }) => {
        const task = tide.tasks.find((candidate) => candidate.id === payload)
        const live = tide.running && tide.active?.id === task?.id
        return (
          <Popover.Portal>
            <Popover.Positioner
              className={styles.positioner}
              side="bottom"
              align="start"
              sideOffset={10}
              collisionPadding={12}
            >
              <Popover.Popup
                className={`${theme} ${styles.popover}`}
                data-popup=""
                finalFocus={() => {
                  const stay = !leaves.current && !focusMovedOn()
                  leaves.current = false
                  return stay
                }}
              >
                {task === undefined ? null : (
                  <>
                    <Popover.Title>{task.title}</Popover.Title>
                    <Popover.Description>
                      <Mark category={task.category} /> {CATEGORY_NAME[task.category]},{" "}
                      {length(task.duration)}
                    </Popover.Description>
                    <div>
                      <button
                        type="button"
                        data-main=""
                        disabled={task.done}
                        onClick={() => act(() => (live ? tide.pause() : tide.start(task.id)))}
                      >
                        {live ? (
                          <IconPlayerPauseFilled aria-hidden="true" size={18} />
                        ) : (
                          <IconPlayerPlayFilled aria-hidden="true" size={18} />
                        )}
                        {live ? "Pause focus" : "Start focus"}
                      </button>
                      <button type="button" onClick={() => act(() => tide.toggleDone(task.id))}>
                        <IconCheck aria-hidden="true" size={18} stroke={2.5} />
                        {task.done ? "Reopen" : "Done"}
                      </button>
                      <button
                        type="button"
                        disabled={task.done}
                        onClick={() => act(() => placing.begin(task), true)}
                      >
                        <IconArrowsMove aria-hidden="true" size={18} stroke={2.5} />
                        {task.start === null ? "Set down" : "Move"}
                      </button>
                      <button type="button" onClick={() => act(() => tide.extend(task.id))}>
                        <IconPlus aria-hidden="true" size={18} stroke={2.5} /> 15 min
                      </button>
                      <button
                        type="button"
                        disabled={task.start === null}
                        onClick={() =>
                          act(() => {
                            tide.unplace(task.id)
                            focusTask(task.id)
                          }, true)
                        }
                      >
                        <IconArrowBackUp aria-hidden="true" size={18} stroke={2.5} /> To pile
                      </button>
                      <button type="button" onClick={() => act(() => onEdit(task), true)}>
                        <IconPencil aria-hidden="true" size={18} stroke={2.5} /> Edit
                      </button>
                      <button type="button" onClick={() => act(() => tide.remove(task.id), true)}>
                        <IconTrash aria-hidden="true" size={18} stroke={2.5} /> Remove
                      </button>
                    </div>
                  </>
                )}
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        )
      }}
    </Popover.Root>
  )
}

const STATUS = {
  idle: "Ready to fill",
  running: "Filling up",
  paused: "Paused",
  finished: "The jar is full",
} as const

function JarPanel({ tide, shown }: { readonly tide: Tide; readonly shown: boolean }) {
  const { focus: task, timer } = tide
  return (
    <section
      className={styles.jar}
      aria-labelledby="jar-title"
      data-shown={shown ? "" : undefined}
      data-status={timer.status}
    >
      <h2 id="jar-title">Jar</h2>
      <Jar
        id={task?.id ?? "none"}
        category={task?.category ?? "home"}
        pebbles={task === null ? 0 : Math.round(task.duration / 15)}
        filled={task === null ? 0 : task.focused / 15}
        level={task === null ? 0 : share(task)}
        running={tide.running}
      />
      <div className={styles.label}>
        <h3>{task === null ? "Nothing in the jar" : task.title}</h3>
        <p
          className={styles.numerals}
          role="timer"
          aria-label={task === null ? "No task" : `${countdown(remaining(task))} left`}
        >
          {task === null ? "00:00" : countdown(remaining(task))}
        </p>
        <p>
          {task === null
            ? "Press a pebble to choose it."
            : task.done
              ? "Done, well settled"
              : `${STATUS[timer.status]}, ${length(Math.floor(task.focused))} of ${length(task.duration)}`}
        </p>
      </div>
      {task === null ? null : (
        <div className={styles.controls}>
          {timer.status === "running" ? (
            <button type="button" className={styles.plum} onClick={tide.pause}>
              <IconPlayerPauseFilled aria-hidden="true" size={18} /> Pause
            </button>
          ) : timer.status === "finished" ? (
            <button type="button" className={styles.plum} onClick={() => tide.toggleDone(task.id)}>
              <IconCheck aria-hidden="true" size={20} stroke={2.5} /> Done
            </button>
          ) : (
            <button
              type="button"
              className={styles.plum}
              disabled={task.done || remaining(task) === 0}
              onClick={() => tide.start(task.id)}
            >
              <IconPlayerPlayFilled aria-hidden="true" size={18} />
              {timer.status === "paused" ? "Resume" : "Start"}
            </button>
          )}
          <button
            type="button"
            className={styles.white}
            disabled={tide.active === null}
            onClick={tide.stop}
          >
            <IconPlayerStopFilled aria-hidden="true" size={18} /> Stop
          </button>
        </div>
      )}
      <p className={styles.today}>
        Today: {length(Math.floor(tide.totals.focused))} focused of {length(tide.totals.planned)},{" "}
        {tide.totals.done} of {tide.totals.count} tasks done
      </p>
    </section>
  )
}

function WeekPanel({
  days,
  shown,
}: {
  readonly days: ReadonlyArray<PastDay>
  readonly shown: boolean
}) {
  const [chosen, setChosen] = useState(3)
  const day = days[chosen]
  const totals = weekTotals(days)
  const best = bestDay(days)
  return (
    <section
      className={styles.week}
      aria-labelledby="week-title"
      data-shown={shown ? "" : undefined}
    >
      <h2 id="week-title">Last week</h2>
      <p>
        {length(totals.focused)} focused of {length(totals.planned)} planned, {totals.done} of{" "}
        {totals.tasks} tasks done.{best === undefined ? "" : ` Biggest day: ${best.weekday}.`}
      </p>
      <div className={styles.stacks}>
        {days.map((past, index) => (
          <button
            key={past.iso}
            type="button"
            aria-pressed={index === chosen}
            onClick={() => setChosen(index)}
          >
            <span className={styles.stack} aria-hidden="true">
              {past.tasks
                .toSorted((a, b) => Number(b.done) - Number(a.done) || b.planned - a.planned)
                .map((task, order) => {
                  const Icon = ICONS[task.category]
                  return (
                    <i
                      key={task.title}
                      data-category={task.category}
                      data-missed={task.done ? undefined : ""}
                      style={{
                        height: 15 + task.planned / 8,
                        width: `${68 + task.planned / 3.75}%`,
                        borderRadius: outlineOf(task.title),
                        "--order": index + order,
                      }}
                    >
                      <Icon size={12} stroke={2.25} />
                    </i>
                  )
                })}
            </span>
            <strong>{past.short}</strong>
            <small>
              {Math.floor(past.focused / 60)}:{String(past.focused % 60).padStart(2, "0")}
              <span className="tide-hidden"> hours focused</span>
            </small>
          </button>
        ))}
      </div>
      {day === undefined ? null : (
        <div className={styles.past} aria-live="polite">
          <h3>
            {day.weekday} {day.date}
          </h3>
          <p>
            {length(day.focused)} focused of {length(day.planned)}, {day.done} of {day.tasks.length}{" "}
            done
          </p>
          <ul>
            {day.tasks.map((task) => (
              <li key={task.title}>
                <Mark category={task.category} />
                <span>{task.title}</span>
                <small>{task.done ? `${task.focused} min` : "Not done"}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
