"use client"

import { Button } from "@base-ui/react/button"
import { Checkbox } from "@base-ui/react/checkbox"
import { Dialog } from "@base-ui/react/dialog"
import { Popover } from "@base-ui/react/popover"
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconFeather,
  IconHeart,
  IconHome,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRipple,
  IconShoppingBag,
  IconUsers,
  IconX,
  type TablerIcon,
} from "@tabler/icons-react"
import {
  type CSSProperties,
  type ReactElement,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import type { CategoryId, Task } from "../../tide/data"
import { type Landing, useLanding, useMedia, useShuffle } from "../../tide/motion"
import { Notices } from "../../tide/notices"
import { PlacingBar, PlacingHandle, useTaskDrag } from "../../tide/placing"
import { Stage, usePortalRoot } from "../../tide/stage"
import { TaskDialog } from "../../tide/task-dialog"
import { actionsOf } from "../../tide/task-menu"
import {
  categoryName,
  clock,
  dayAndMonth,
  length,
  reading,
  remainingReading,
  shortWeekday,
  span,
  weekday,
} from "../../tide/time"
import type { useDrag } from "../../tide/use-drag"
import { type Tide, useTide } from "../../tide/use-tide"
import { reviewOf } from "../../tide/week"

import styles from "./river.module.css"

type Drag = ReturnType<typeof useDrag>

const PLACES = { schedule: "Set afloat", waiting: "Back to the shelf" }
const LANDING: Landing = { duration: 620, easing: "cubic-bezier(0.22, 0.8, 0.3, 1)" }

const ICONS: Readonly<Record<CategoryId, TablerIcon>> = {
  making: IconFeather,
  people: IconUsers,
  errands: IconShoppingBag,
  home: IconHome,
  health: IconHeart,
}

const Kind = ({
  category,
  size = 18,
}: {
  readonly category: CategoryId
  readonly size?: number
}) => {
  const Icon = ICONS[category]
  return <Icon size={size} stroke={1.8} aria-hidden="true" />
}

/** The row of actions of a task, opening at the task itself. */
const Actions = ({
  task,
  tide,
  children,
}: {
  readonly task: Task
  readonly tide: Tide
  readonly children: ReactElement
}) => {
  const root = usePortalRoot()
  const [open, setOpen] = useState(false)
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) tide.select(task.id)
      }}
    >
      <Popover.Trigger
        render={children}
        onContextMenu={(event) => {
          event.preventDefault()
          setOpen(true)
          tide.select(task.id)
        }}
      />
      <Popover.Portal container={root}>
        <Popover.Positioner sideOffset={10} collisionPadding={12} style={{ zIndex: 30 }}>
          <Popover.Popup className={styles["actions"]}>
            <Popover.Title className={styles["actionsTitle"]}>
              {task.title}
              <span>
                {categoryName(task.category)},{" "}
                {task.start === null ? length(task.minutes) : span(task.start, task.minutes)}
              </span>
            </Popover.Title>
            <div className={styles["actionRow"]}>
              {actionsOf(task, tide, PLACES).map(({ key, label, icon: Icon, run }) => (
                <Popover.Close key={key} className={styles["action"]} onClick={run}>
                  <Icon size={18} stroke={1.8} aria-hidden="true" />
                  {label}
                </Popover.Close>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

const Block = ({
  task,
  flag,
  tide,
  drag,
}: {
  readonly task: Task & { readonly start: number }
  /** The row the title of a short task floats in, above the blocks; null when it fits inside. */
  readonly flag: number | null
  readonly tide: Tide
  readonly drag: Drag
}) => {
  const item = useRef<HTMLLIElement>(null)
  useLanding(task.id, task.start, item, LANDING)
  const lifted = drag.draggedId === task.id || tide.placement?.id === task.id
  return (
    <li
      ref={item}
      className={styles["block"]}
      data-task={task.id}
      data-category={task.category}
      data-short={flag === null ? undefined : ""}
      data-lifted={lifted || undefined}
      data-done={task.done || undefined}
      data-selected={tide.selected?.id === task.id || undefined}
      data-running={(tide.running && tide.timer?.taskId === task.id) || undefined}
      style={
        {
          "--from": task.start - tide.dayStart,
          "--long": task.minutes,
          "--share": tide.shareOf(task),
          "--flag": flag ?? 0,
        } as CSSProperties
      }
      onPointerDown={drag.press(task.id, true)}
    >
      <Actions task={task} tide={tide}>
        <button type="button" className={styles["blockMain"]} data-focus="">
          <span className={styles["soak"]} aria-hidden="true" />
          <span className={styles["blockIcon"]}>
            {task.done && flag !== null ? (
              <IconCheck size={18} aria-hidden="true" />
            ) : (
              <Kind category={task.category} />
            )}
          </span>
          <span className={styles["blockTitle"]}>{task.title}</span>
          <span className={styles["blockTime"]}>{span(task.start, task.minutes)}</span>
        </button>
      </Actions>
      {flag === null ? (
        <Checkbox.Root
          className={styles["check"]}
          checked={task.done}
          onCheckedChange={() => tide.toggleDone(task.id)}
          aria-label={`${task.title} is done`}
          data-no-drag=""
        >
          <span>
            <Checkbox.Indicator render={<IconCheck size={14} stroke={3} aria-hidden="true" />} />
          </span>
        </Checkbox.Root>
      ) : null}
    </li>
  )
}

const Preview = ({ tide }: { readonly tide: Tide }) => {
  const { placement, placing, blocker } = tide
  if (placement === null || placing === null) return null
  const style = {
    "--from": placement.start - tide.dayStart,
    "--long": placing.minutes,
  } as CSSProperties
  const words = (
    <span className={styles["previewWords"]}>
      <span>{clock(placement.start)}</span>
      {blocker === null ? "Free here" : `Taken by ${blocker.title}`}
    </span>
  )
  return placement.via === "keys" ? (
    <PlacingHandle tide={tide} orientation="horizontal" className={styles["preview"]} style={style}>
      {words}
    </PlacingHandle>
  ) : (
    <div className={styles["preview"]} style={style} aria-hidden="true">
      {words}
    </div>
  )
}

const LETTER = 7.6

/** Finds each short task a row above the blocks where its title runs into no other title. */
const flagsOf = (scheduled: Tide["scheduled"], pixels: number) => {
  const ends = [-1, -1]
  const flags = new Map<string, number>()
  for (const task of scheduled) {
    if (task.minutes >= 30) continue
    const from = task.start * pixels
    const row = (ends[0] ?? -1) <= from ? 0 : 1
    ends[row] = from + task.title.length * LETTER + 34
    flags.set(task.id, row)
  }
  return flags
}

const Waves = ({ side }: { readonly side: "top" | "bottom" }) => (
  <div className={styles["waves"]} data-side={side} aria-hidden="true">
    <span />
    <span />
  </div>
)

const River = ({
  tide,
  drag,
  zone,
  lane,
  pixels,
}: {
  readonly tide: Tide
  readonly drag: Drag
  readonly zone: RefObject<HTMLDivElement | null>
  readonly lane: RefObject<HTMLDivElement | null>
  /** How wide a minute is drawn. */
  readonly pixels: number
}) => {
  const { dayStart, dayEnd, minute } = tide
  const hours = Array.from(
    { length: (dayEnd - dayStart) / 60 + 1 },
    (_, hour) => dayStart + hour * 60,
  )
  const flags = flagsOf(tide.scheduled, pixels)

  const showNow = (behavior: ScrollBehavior) => {
    const scroller = zone.current
    if (!scroller) return
    const at = (minute - dayStart) * pixels
    scroller.scrollTo({ left: at - scroller.clientWidth * 0.34, behavior })
  }
  const move = (hoursAway: number) =>
    zone.current?.scrollBy({ left: hoursAway * 60 * pixels, behavior: "smooth" })
  const open = useRef(showNow)
  useLayoutEffect(() => open.current("instant"), [])

  return (
    <section className={styles["band"]} aria-labelledby="river-title">
      <div className={styles["bandHead"]}>
        <h2 id="river-title" className="visually-hidden">
          The day
        </h2>
        <p className={styles["share"]}>
          {length(tide.focusedOfPlan)} of {length(tide.plannedToday)} focused
        </p>
        <div className={styles["drift"]}>
          <Button className={styles["pill"]} onClick={() => move(-2)}>
            <IconChevronLeft size={18} aria-hidden="true" />
            Earlier
          </Button>
          <Button className={styles["pill"]} onClick={() => showNow("smooth")}>
            Now
          </Button>
          <Button className={styles["pill"]} onClick={() => move(2)}>
            Later
            <IconChevronRight size={18} aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div className={styles["river"]} data-target={drag.zone === "day" || undefined}>
        <Waves side="top" />
        <div ref={zone} className={styles["scroller"]} data-timeline="">
          <div
            ref={lane}
            className={styles["lane"]}
            style={{ "--day": dayEnd - dayStart, "--now": minute - dayStart } as CSSProperties}
          >
            {tide.sessions.map((session) => (
              <span
                key={`${session.taskId}-${session.from}`}
                className={styles["deep"]}
                aria-hidden="true"
                style={
                  {
                    "--from": session.from - dayStart,
                    "--long": session.to - session.from,
                  } as CSSProperties
                }
              />
            ))}
            <ol className={styles["hours"]} aria-hidden="true">
              {hours.map((hour) => (
                <li key={hour} style={{ "--from": hour - dayStart } as CSSProperties}>
                  <span data-near={Math.abs(hour - minute) < 18 || undefined}>{clock(hour)}</span>
                </li>
              ))}
            </ol>
            <div className={styles["now"]} aria-hidden="true">
              <span>Now {clock(minute)}</span>
            </div>
            <ol className={styles["blocks"]} aria-label="Afloat today">
              {tide.scheduled.map((task) => (
                <Block
                  key={task.id}
                  task={task}
                  flag={flags.get(task.id) ?? null}
                  tide={tide}
                  drag={drag}
                />
              ))}
            </ol>
            {tide.placement?.via === "keys" ? (
              <button
                type="button"
                tabIndex={-1}
                className={styles["catch"]}
                aria-label="Move the task to where you press"
                onClick={(event) => {
                  const box = event.currentTarget.getBoundingClientRect()
                  tide.movePlacement(dayStart + (event.clientX - box.left) / pixels)
                }}
              />
            ) : null}
            <Preview tide={tide} />
          </div>
        </div>
        <Waves side="bottom" />
        {tide.placement?.via === "keys" ? (
          <PlacingBar
            tide={tide}
            place="Set afloat"
            className={styles["placing"]}
            step={styles["round"]}
            plain={styles["pill"]}
            primary={styles["primary"]}
          />
        ) : null}
      </div>
    </section>
  )
}

const Chip = ({
  task,
  tide,
  drag,
}: {
  readonly task: Task
  readonly tide: Tide
  readonly drag: Drag
}) => {
  const chip = useRef<HTMLLIElement>(null)
  useLanding(task.id, task.start, chip, LANDING)
  return (
    <li
      ref={chip}
      className={styles["chip"]}
      data-task={task.id}
      data-category={task.category}
      data-done={task.done || undefined}
      data-selected={tide.selected?.id === task.id || undefined}
      data-lifted={drag.draggedId === task.id || undefined}
      onPointerDown={drag.press(task.id, false)}
    >
      <Actions task={task} tide={tide}>
        <button type="button" data-focus="">
          {task.done ? (
            <IconCheck size={18} aria-hidden="true" />
          ) : (
            <Kind category={task.category} />
          )}
          <span className={styles["chipTitle"]}>{task.title}</span>
          <span className={styles["chipTime"]}>{length(task.minutes)}</span>
        </button>
      </Actions>
    </li>
  )
}

const Shelf = ({
  tide,
  drag,
  zone,
}: {
  readonly tide: Tide
  readonly drag: Drag
  readonly zone: RefObject<HTMLElement | null>
}) => {
  const list = useRef<HTMLUListElement>(null)
  useShuffle(list, tide.waiting.map((task) => task.id).join(), LANDING)
  return (
    <section
      ref={zone}
      className={styles["shelf"]}
      aria-labelledby="shelf-title"
      data-target={drag.zone === "waiting" || undefined}
    >
      <h2 id="shelf-title" tabIndex={-1} data-rescue="">
        On the shelf
      </h2>
      {tide.waiting.length === 0 ? (
        <p className={styles["quiet"]}>
          Everything is afloat. Add a task, or bring one back from the river.
        </p>
      ) : (
        <ul ref={list}>
          {tide.waiting.map((task) => (
            <Chip key={task.id} task={task} tide={tide} drag={drag} />
          ))}
        </ul>
      )}
    </section>
  )
}

const FocusCard = ({
  tide,
  drag,
  zone,
}: {
  readonly tide: Tide
  readonly drag: Drag
  readonly zone: RefObject<HTMLElement | null>
}) => {
  const task = tide.focusTarget
  return (
    <section
      ref={zone}
      className={styles["focus"]}
      aria-labelledby="focus-title"
      data-target={drag.zone === "focus" || undefined}
      data-running={tide.running || undefined}
    >
      {task === null ? (
        <>
          <h2 id="focus-title">Focus</h2>
          <p className={styles["quiet"]}>Choose a task on the river or the shelf to focus on it.</p>
        </>
      ) : (
        <>
          <header>
            <h2 id="focus-title">{task.title}</h2>
            <p className={styles["quiet"]}>
              <Kind category={task.category} />
              {categoryName(task.category)},{" "}
              {task.start === null
                ? `${length(task.minutes)}, on the shelf`
                : span(task.start, task.minutes)}
            </p>
          </header>
          <div
            className={styles["basin"]}
            style={{ "--share": tide.shareOf(task) } as CSSProperties}
          >
            <span className={styles["water"]} aria-hidden="true">
              <span />
            </span>
            <p className={styles["timer"]} role="timer">
              {remainingReading(tide.remainingOf(task))}
            </p>
            <p className={styles["left"]}>
              {tide.remainingOf(task) >= 0 ? "left" : "over the plan"}
              <span>{reading(tide.focusedOf(task))} focused</span>
            </p>
          </div>
          <div className={styles["controls"]}>
            {tide.running ? (
              <Button className={styles["primary"]} onClick={tide.pause}>
                <IconPlayerPauseFilled size={18} aria-hidden="true" />
                Pause
              </Button>
            ) : (
              <Button
                className={styles["primary"]}
                disabled={task.done}
                focusableWhenDisabled
                onClick={() => tide.start(task.id)}
              >
                <IconPlayerPlayFilled size={18} aria-hidden="true" />
                {tide.paused ? "Resume" : "Start focus"}
              </Button>
            )}
            <Button
              className={styles["pill"]}
              disabled={tide.timer === null}
              focusableWhenDisabled
              onClick={tide.stop}
            >
              <IconPlayerStopFilled size={18} aria-hidden="true" />
              Stop
            </Button>
            <Button className={styles["pill"]} onClick={() => tide.toggleDone(task.id)}>
              <IconCheck size={18} aria-hidden="true" />
              {task.done ? "Open again" : "Done"}
            </Button>
          </div>
        </>
      )}
    </section>
  )
}

/** A smooth line through points spread evenly from 0 to 100, with heights from 0 to 1. */
const swell = (heights: ReadonlyArray<number>) => {
  const step = 100 / heights.length
  const points = heights.map((height, index) => ({
    x: step * (index + 0.5),
    y: 100 - height * 100,
  }))
  const first = points[0]
  const last = points.at(-1)
  if (first === undefined || last === undefined) return ""
  let path = `M0 ${first.y} L${first.x} ${first.y}`
  let before = first
  for (const point of points.slice(1)) {
    const middle = (before.x + point.x) / 2
    path += ` C${middle} ${before.y} ${middle} ${point.y} ${point.x} ${point.y}`
    before = point
  }
  return `${path} L100 ${last.y}`
}

const WeekSheet = ({ tide }: { readonly tide: Tide }) => {
  const root = usePortalRoot()
  const review = reviewOf(tide)
  const top = Math.max(...review.days.map((day) => Math.max(day.planned, day.focused))) * 1.12
  const focused = swell(review.days.map((day) => day.focused / top))
  const planned = swell(review.days.map((day) => day.planned / top))
  return (
    <Dialog.Root>
      <Dialog.Trigger className={styles["pill"]}>
        <IconRipple size={18} aria-hidden="true" />
        The week
      </Dialog.Trigger>
      <Dialog.Portal container={root}>
        <Dialog.Backdrop className={styles["mist"]} />
        <Dialog.Popup className={styles["sheet"]}>
          <header>
            <Dialog.Title>The week</Dialog.Title>
            <Dialog.Close className={styles["round"]} aria-label="Close the week">
              <IconX size={20} aria-hidden="true" />
            </Dialog.Close>
          </header>
          <Dialog.Description className={styles["summary"]}>
            {length(review.focused)} focused of {length(review.planned)} planned. {review.done} of{" "}
            {review.total} tasks are done, and {weekday(review.best.date)} held the most focus.
          </Dialog.Description>
          <figure className={styles["swell"]} aria-label="Focused and planned time of each day">
            <div className={styles["sea"]} aria-hidden="true">
              <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                <path className={styles["area"]} d={`${focused} V100 H0 Z`} />
                <path className={styles["crest"]} d={focused} />
                <path className={styles["plan"]} d={planned} />
              </svg>
              {review.days.map((day, index) => (
                <span
                  key={day.key}
                  className={styles["buoy"]}
                  style={
                    {
                      "--x": (index + 0.5) / review.days.length,
                      "--y": day.focused / top,
                    } as CSSProperties
                  }
                />
              ))}
            </div>
            <figcaption aria-hidden="true">
              <span className={styles["keyFocused"]}>Focused</span>
              <span className={styles["keyPlanned"]}>Planned</span>
            </figcaption>
          </figure>
          <ol className={styles["days"]}>
            {review.days.map((day) => (
              <li key={day.key} data-today={day.isToday || undefined}>
                <strong>
                  <span aria-hidden="true">{shortWeekday(day.date)}</span>
                  <span className="visually-hidden">{weekday(day.date)}</span>
                </strong>
                <span>
                  {length(day.focused)}
                  <small>of {length(day.planned)}</small>
                </span>
                <small>
                  {day.done} of {day.tasks.length} done
                </small>
              </li>
            ))}
          </ol>
          <h3>Where the focus went</h3>
          <ul className={styles["kinds"]}>
            {review.categories.map(({ id, name, focused: minutes }) => (
              <li key={id} data-category={id}>
                <span className={styles["kindIcon"]}>
                  <Kind category={id} />
                </span>
                {name}
                <span>{length(minutes)}</span>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const Page = () => {
  const tide = useTide()
  const narrow = useMedia("(max-width: 43.6875em)")
  const pixels = narrow ? 3.4 : 4
  const river = useRef<HTMLDivElement>(null)
  const lane = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)
  const focus = useRef<HTMLElement>(null)
  const drag = useTaskDrag(
    tide,
    { day: river, waiting: shelf, focus },
    {
      startAt: ({ x, offsetX, fromDay }) => {
        const left = lane.current?.getBoundingClientRect().left ?? 0
        return tide.dayStart + (x - (fromDay ? offsetX : 24) - left) / pixels
      },
    },
  )
  const dragged = tide.byId(drag.draggedId)
  const share = tide.plannedToday === 0 ? 0 : tide.focusedOfPlan / tide.plannedToday

  return (
    <main className={styles["page"]} style={{ "--px": `${pixels}px` } as CSSProperties}>
      <header className={styles["top"]}>
        <h1>
          {weekday(tide.today)}
          <span>{dayAndMonth(tide.today)}</span>
        </h1>
        <div className={styles["tools"]}>
          <WeekSheet tide={tide} />
          <Button className={styles["primary"]} onClick={tide.openNew}>
            <IconPlus size={18} aria-hidden="true" />
            Add task
          </Button>
        </div>
        <div
          className={styles["line"]}
          style={{ "--share": share } as CSSProperties}
          aria-hidden="true"
        >
          <span />
        </div>
      </header>
      <River tide={tide} drag={drag} zone={river} lane={lane} pixels={pixels} />
      <div className={styles["bank"]}>
        <Shelf tide={tide} drag={drag} zone={shelf} />
        <FocusCard tide={tide} drag={drag} zone={focus} />
      </div>
      {dragged === null ? null : (
        <div
          ref={drag.attachGhost}
          className={styles["ghost"]}
          data-category={dragged.category}
          aria-hidden="true"
        >
          <Kind category={dragged.category} />
          {dragged.title}
          <span className={styles["chipTime"]}>{length(dragged.minutes)}</span>
        </div>
      )}
      <TaskDialog tide={tide} mark={(category) => <Kind category={category} />} />
      <Notices tide={tide} />
    </main>
  )
}

/** Vision 2, Tide Coming In: the day as a river, with its tasks afloat on the hours. */
export const TideComingIn = ({ fonts }: { readonly fonts: string }) => (
  <Stage className={`${styles["root"] ?? ""} ${fonts}`} name="Tide Coming In">
    <Page />
  </Stage>
)
