"use client"

import { Popover } from "@base-ui/react/popover"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconBrain,
  IconBucketDroplet,
  IconCalendarWeek,
  IconCheck,
  IconCurrentLocation,
  IconHeart,
  IconHomeHeart,
  IconMail,
  IconMessageCircle,
  IconMinus,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRipple,
  IconStack2,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import { type ReactNode, useEffect, useRef, useState } from "react"

import { actionsFor, changeView } from "../../lib/actions"
import { useDrag, useShift } from "../../lib/drag"
import {
  clockTime,
  countdown,
  duration,
  progressOf,
  remainingSeconds,
  spokenDuration,
  timeSpan,
} from "../../lib/format"
import {
  type CategoryId,
  categoryName,
  DAY_START,
  landing,
  type ScheduledTask,
  STEP,
  type Task,
} from "../../lib/model"
import { PlaceSlider, type Placing, usePlacing } from "../../lib/placing"
import { focusSoon, type Planner, usePlanner } from "../../lib/planner"
import { type Editing, TaskDialog } from "../../lib/task-dialog"
import {
  Announcer,
  Hidden,
  IconButton,
  useMedia,
  usePortal,
  useView,
  VisionRoot,
} from "../../lib/ui"
import { type Week, weekOf } from "../../lib/week"
import {
  DAY,
  HALF,
  JAR,
  middle,
  pebbleSize,
  pileHeight,
  pileUp,
  reach,
  RIVER,
  roomySide,
  roundOf,
} from "./shapes"

import styles from "./vision.module.css"

const fredoka = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--fredoka",
  fallback: ["Trebuchet MS", "sans-serif"],
})

const SPRING = { duration: 520, easing: "cubic-bezier(0.34, 1.45, 0.64, 1)" }
const HOURS = Array.from({ length: DAY / 60 + 1 }, (_, index) => DAY_START + index * 60)
const VIEWS = ["pile", "stream", "jar", "week"] as const
type View = (typeof VIEWS)[number]

const ICONS: Readonly<Record<CategoryId, typeof IconBrain>> = {
  deep: IconBrain,
  admin: IconMail,
  people: IconMessageCircle,
  health: IconHeart,
  home: IconHomeHeart,
}

const depth = (minutes: number) => `${((minutes - DAY_START) / DAY) * 100}%`

export const Vision = () => (
  <VisionRoot className={`${styles.root} ${fredoka.variable}`}>
    {(now) => <Pebbles now={now} />}
  </VisionRoot>
)

/** A pebble as large as its task is long. */
const Pebble = ({
  task,
  settle,
  children,
}: {
  readonly task: Task
  /** The task whose dropped pebble slides into this place. */
  readonly settle?: string
  readonly children?: ReactNode
}) => {
  const Icon = ICONS[task.category]
  return (
    <span
      className={styles.pebble}
      data-category={task.category}
      data-settle={settle}
      style={{ ...pebbleSize(task.minutes), borderRadius: roundOf(task.title) }}
    >
      {children ?? <Icon aria-hidden="true" size={18} stroke={2} />}
    </span>
  )
}

const Mark = ({ category }: { readonly category: CategoryId }) => {
  const Icon = ICONS[category]
  return (
    <span className={styles.mark} data-category={category}>
      <Icon aria-hidden="true" size={16} stroke={2.2} />
    </span>
  )
}

const Pebbles = ({ now }: { readonly now: number }) => {
  const planner = usePlanner(now)
  const [view, setView] = useView<View>(VIEWS, "stream")
  const inStream = usePlacing(planner)
  const placing: Placing = {
    ...inStream,
    begin: (id) => {
      setView("stream")
      inStream.begin(id)
    },
  }
  const [editing, setEditing] = useState<Editing | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const isNarrow = useMedia("(max-width: 719px)")
  const isWide = useMedia("(min-width: 1240px)")
  const scroller = useRef<HTMLDivElement>(null)
  const water = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLElement>(null)

  const { dragging, ghostRef, lift } = useDrag({
    settle: SPRING,
    scroller: () => scroller.current,
    onLift: (_, from) => {
      if (isNarrow && from === "list") setView("stream")
    },
    // Only the pebble is carried, held by its middle.
    grip: (id) => {
      const { width, height } = pebbleSize(planner.find(id)?.minutes ?? STEP)
      return { x: width / 2, y: height / 2 }
    },
    resolve: (id, { x, y }, grab) => {
      const task = planner.find(id)
      const day = water.current?.getBoundingClientRect()
      const frame = scroller.current?.getBoundingClientRect()
      const pile = tray.current?.getBoundingClientRect()
      if (task === undefined || day === undefined || frame === undefined) return null
      if (x >= frame.left && x <= frame.right && y >= frame.top - 24 && y <= frame.bottom + 24) {
        const wanted = DAY_START + ((y - grab.y - day.top) / day.height) * DAY
        return { kind: "slot", ...landing(planner.tasks, task, wanted) }
      }
      const isPile =
        pile !== undefined && x >= pile.left && x <= pile.right && y >= pile.top && y <= pile.bottom
      return isPile ? { kind: "list" } : null
    },
    onDrop: (id, target) => {
      if (target.kind === "list") planner.unschedule(id)
      else if (target.valid) planner.schedule(id, target.start)
      else planner.refuse(id, target.start)
    },
  })

  const showNow = (behavior: ScrollBehavior) => {
    const day = water.current
    const frame = scroller.current
    if (day === null || frame === null) return
    const at = (Math.max(DAY_START, planner.minute) - DAY_START) / DAY
    const isStill = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    frame.scrollTo({
      top: at * day.offsetHeight - frame.clientHeight * 0.25,
      behavior: isStill ? "instant" : behavior,
    })
  }
  const first = useRef(showNow)
  const isShown = isWide || view === "stream" || (!isNarrow && view !== "week")
  useEffect(() => {
    if (isShown) first.current("instant")
  }, [isShown])

  const go = (next: View) =>
    changeView(
      () => {
        if (next !== "stream") inStream.cancel()
        setView(next)
      },
      VIEWS.indexOf(next) >= VIEWS.indexOf(view) ? "forward" : "back",
    )

  const held = dragging === null ? undefined : planner.find(dragging.id)
  const picked = planner.tasks.find((task) => task.id === chosen && !task.done)
  // The card that the present passes, so that its hour stands on the other bank.
  const beside = planner.scheduled.find(
    ({ start }) => planner.minute > start - 10 && planner.minute < start + 50,
  )
  const date = new Date(now)
  const shared: Shared = {
    planner,
    placing,
    onEdit: (task) => setEditing({ kind: "edit", task }),
    onChoose: setChosen,
    heldId: dragging?.id ?? null,
    lift,
  }

  return (
    <main className={styles.page} data-view={view}>
      <header className={styles.header}>
        <h1 className={styles.date}>
          {date.toLocaleDateString("en-GB", { weekday: "long" })}
          <span>{date.toLocaleDateString("en-GB", { day: "numeric", month: "long" })}</span>
        </h1>
        <p className={styles.totals}>
          <span>
            <b>{duration(Math.floor(planner.totals.focused))}</b> focused
          </span>
          <span>
            <b>{duration(planner.totals.planned)}</b> planned
          </span>
          <span>
            <b>
              {planner.totals.done} of {planner.totals.count}
            </b>{" "}
            done
          </span>
        </p>
        <button
          type="button"
          className={styles.add}
          data-add=""
          onClick={() => setEditing({ kind: "new" })}
        >
          <IconPlus aria-hidden="true" size={20} stroke={2.6} />
          Add task
        </button>
      </header>

      <div className={styles.views}>
        <section
          ref={tray}
          className={styles.tray}
          aria-labelledby="tray-title"
          data-over={dragging?.target?.kind === "list" ? "" : undefined}
        >
          <h2 id="tray-title">Pebble pile</h2>
          <Pile {...shared} />
        </section>

        <section className={styles.stream} aria-labelledby="stream-title">
          <div className={styles.streamHead}>
            <h2 id="stream-title">Today’s stream</h2>
            <button type="button" className={styles.now} onClick={() => showNow("smooth")}>
              <IconCurrentLocation aria-hidden="true" size={18} stroke={2.2} />
              Now
            </button>
          </div>
          <div ref={scroller} className={styles.scroller}>
            <div
              ref={water}
              className={styles.water}
              data-placing={placing.current === null ? undefined : ""}
              onPointerUp={(event) => {
                const task = placing.current?.task
                if (task === undefined || event.button !== 0) return
                const day = event.currentTarget.getBoundingClientRect()
                const wanted = DAY_START + ((event.clientY - 14 - day.top) / day.height) * DAY
                const { start, valid } = landing(planner.tasks, task, wanted)
                if (valid) placing.put(start)
                else planner.refuse(task.id, start)
              }}
            >
              <svg
                className={styles.river}
                viewBox={`0 0 100 ${DAY}`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path className={styles.bed} d={RIVER} />
                {planner.scheduled.map((task) => (
                  <g key={task.id} data-category={task.category}>
                    <path
                      className={styles.stretch}
                      d={reach(task.start, task.start + task.minutes, HALF)}
                    />
                    {task.focused > 0 && (
                      <path
                        className={styles.wet}
                        d={reach(
                          task.start,
                          task.start + Math.max(1, task.minutes * progressOf(task)),
                          HALF,
                        )}
                      />
                    )}
                  </g>
                ))}
              </svg>
              <div aria-hidden="true">
                {HOURS.map((hour) => {
                  const side = roomySide(hour) === "left" ? "right" : "left"
                  const bank = side === "right" ? middle(hour) + HALF : 100 - middle(hour) + HALF
                  return (
                    <span
                      key={hour}
                      className={styles.hour}
                      style={{
                        top: depth(hour),
                        [side === "right" ? "left" : "right"]: `calc(${bank}% + 10px)`,
                      }}
                    >
                      {clockTime(hour)}
                    </span>
                  )
                })}
              </div>
              {planner.minute >= DAY_START && (
                <div
                  className={styles.present}
                  data-running={planner.running ? "" : undefined}
                  style={{ top: depth(planner.minute) }}
                >
                  <span
                    style={{
                      [roomySide(beside?.start ?? planner.minute) === "left" ? "right" : "left"]: 0,
                    }}
                  >
                    <Hidden>Now </Hidden>
                    {clockTime(planner.minute)}
                  </span>
                </div>
              )}
              <ol className={styles.pebbles}>
                {planner.scheduled.map((task) => (
                  <StreamPebble key={task.id} task={task} {...shared} />
                ))}
              </ol>
              {dragging?.target?.kind === "slot" && held !== undefined && (
                <div
                  className={styles.spot}
                  data-clash={dragging.target.valid ? undefined : ""}
                  style={{
                    top: depth(dragging.target.start),
                    left: `${middle(dragging.target.start)}%`,
                  }}
                >
                  <span
                    style={{ ...pebbleSize(held.minutes), borderRadius: roundOf(held.title) }}
                  />
                  <span>
                    {dragging.target.valid ? clockTime(dragging.target.start) : "No room"}
                  </span>
                </div>
              )}
              {placing.current !== null && (
                <PlaceSlider
                  placing={placing}
                  className={styles.spot}
                  style={{
                    top: depth(placing.current.start),
                    left: `${middle(placing.current.start)}%`,
                  }}
                >
                  <span
                    style={{
                      ...pebbleSize(placing.current.task.minutes),
                      borderRadius: roundOf(placing.current.task.title),
                    }}
                  />
                  <span>{clockTime(placing.current.start)}</span>
                </PlaceSlider>
              )}
            </div>
          </div>
          {placing.current !== null && <PlacingBar placing={placing} />}
        </section>

        <Jar
          key={planner.active?.id ?? "idle"}
          planner={planner}
          task={planner.active ?? picked ?? planner.upNext}
        />
        <WeekPanel week={weekOf(now, planner.tasks)} />
      </div>

      <ToggleGroup
        className={styles.bar}
        aria-label="View"
        value={[view]}
        onValueChange={([next]) => {
          const found = VIEWS.find((candidate) => candidate === next)
          if (found !== undefined) go(found)
        }}
      >
        <Toggle value="pile" data-narrow="">
          <IconStack2 aria-hidden="true" size={24} stroke={2} />
          Pile
        </Toggle>
        <Toggle value="stream" data-home="">
          <IconRipple aria-hidden="true" size={24} stroke={2} />
          Stream
        </Toggle>
        <Toggle value="jar" data-narrow="">
          <IconBucketDroplet aria-hidden="true" size={24} stroke={2} />
          {planner.active === null ? "Jar" : `Jar ${countdown(remainingSeconds(planner.active))}`}
        </Toggle>
        <Toggle value="week">
          <IconCalendarWeek aria-hidden="true" size={24} stroke={2} />
          Week
        </Toggle>
      </ToggleGroup>

      {dragging !== null && held !== undefined && (
        <div ref={ghostRef} className={styles.ghost} aria-hidden="true">
          <Pebble task={held} />
        </div>
      )}
      <TaskDialog
        planner={planner}
        editing={editing}
        onClose={() => setEditing(null)}
        mark={(category) => <Mark category={category} />}
      />
      <Announcer message={planner.message} />
    </main>
  )
}

interface Shared {
  readonly planner: Planner
  readonly placing: Placing
  readonly onEdit: (task: Task) => void
  readonly onChoose: (id: string) => void
  readonly heldId: string | null
  readonly lift: ReturnType<typeof useDrag>["lift"]
}

const Pile = (props: Shared) => {
  const { planner, placing, heldId, lift } = props
  const list = useShift(SPRING)
  if (planner.waiting.length === 0)
    return <p className={styles.empty}>The tray is empty. Drag a pebble here to let it wait.</p>
  return (
    <ul ref={list} className={styles.pile}>
      {planner.waiting.map((task) => (
        <li
          key={task.id}
          data-settle={task.id}
          data-held={heldId === task.id ? "" : undefined}
          data-done={task.done ? "" : undefined}
        >
          <TaskMenu {...props} task={task}>
            <Popover.Trigger
              className={styles.stone}
              data-task={task.id}
              onPointerDown={lift(task.id, "list")}
            >
              <span className={styles.seat}>
                <Pebble task={task} />
              </span>
              <span className={styles.card}>
                <span className={styles.name}>{task.title}</span>
                <span className={styles.meta}>
                  {duration(task.minutes)}
                  <Hidden>, {categoryName(task.category)}</Hidden>
                </span>
              </span>
            </Popover.Trigger>
          </TaskMenu>
          <IconButton
            label={`Set ${task.title} in the stream`}
            className={styles.set}
            disabled={task.done}
            onClick={() => placing.begin(task.id)}
          >
            <IconRipple aria-hidden="true" size={20} stroke={2} />
          </IconButton>
        </li>
      ))}
    </ul>
  )
}

const StreamPebble = ({ task, ...props }: Shared & { readonly task: ScheduledTask }) => {
  const { planner, heldId, lift } = props
  const size = pebbleSize(task.minutes)
  const at = middle(task.start + Math.min(20, task.minutes / 2))
  const side = roomySide(task.start)
  const isActive = planner.active?.id === task.id
  return (
    <li
      className={styles.resting}
      data-side={side}
      data-held={heldId === task.id ? "" : undefined}
      data-done={task.done ? "" : undefined}
      data-size={task.minutes <= STEP ? "line" : task.minutes <= STEP * 2 ? "small" : undefined}
      style={{
        top: depth(task.start),
        [side === "right" ? "left" : "right"]:
          `calc(${side === "right" ? at : 100 - at}% - ${size.width / 2}px)`,
      }}
    >
      <TaskMenu {...props} task={task}>
        <Popover.Trigger
          className={styles.stone}
          data-task={task.id}
          onPointerDown={lift(task.id, "slot")}
        >
          <Pebble task={task} settle={task.id}>
            {task.done ? <IconCheck aria-hidden="true" size={18} stroke={3.2} /> : undefined}
          </Pebble>
          <span className={styles.card} data-active={isActive ? "" : undefined}>
            <span className={styles.name}>{task.title}</span>
            <span className={styles.meta}>
              <Hidden>, </Hidden>
              {isActive
                ? `${countdown(remainingSeconds(task))} left`
                : task.minutes <= STEP
                  ? clockTime(task.start)
                  : timeSpan(task.start, task.minutes)}
              <Hidden>
                , {categoryName(task.category)}
                {task.done ? ", done" : ""}
              </Hidden>
            </span>
          </span>
        </Popover.Trigger>
      </TaskMenu>
    </li>
  )
}

const TaskMenu = ({
  task,
  planner,
  placing,
  onEdit,
  onChoose,
  children,
}: Shared & { readonly task: Task; readonly children: ReactNode }) => {
  const host = usePortal()
  const [open, setOpen] = useState(false)
  const leaves = useRef(false)
  const actions = actionsFor({
    task,
    planner,
    placing,
    place: "Set in stream",
    back: "To the pile",
    onEdit,
  })
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        leaves.current = false
        if (next) onChoose(task.id)
        setOpen(next)
      }}
    >
      {children}
      <Popover.Portal container={host}>
        <Popover.Positioner className={styles.over} sideOffset={10} collisionPadding={12}>
          <Popover.Popup className={styles.bubble} finalFocus={() => !leaves.current}>
            <Popover.Title className={styles.bubbleTitle}>{task.title}</Popover.Title>
            <div className={styles.bubbleActions}>
              {actions.map(({ key, label, icon: Icon, run }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    leaves.current = key !== "done" && !(key === "start" && task.start !== null)
                    setOpen(false)
                    run()
                  }}
                >
                  <span>
                    <Icon aria-hidden="true" size={22} stroke={2} />
                  </span>
                  {label}
                </button>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

const PlacingBar = ({ placing }: { readonly placing: Placing }) => {
  if (placing.current === null) return null
  const { task, start } = placing.current
  return (
    <fieldset className={styles.placing} aria-label={`Set ${task.title} in the stream`}>
      <span className={styles.placingText}>
        <b>{task.title}</b>
        <span>{timeSpan(start, task.minutes)}</span>
      </span>
      <IconButton label="Earlier" onClick={() => placing.move(-1)}>
        <IconMinus aria-hidden="true" size={20} stroke={2.4} />
      </IconButton>
      <IconButton label="Later" onClick={() => placing.move(1)}>
        <IconPlus aria-hidden="true" size={20} stroke={2.4} />
      </IconButton>
      <button type="button" onClick={placing.cancel}>
        Cancel
      </button>
      <button type="button" className={styles.main} onClick={placing.confirm}>
        Drop
      </button>
    </fieldset>
  )
}

const GLASS =
  "M46 34 V44 C46 54 18 58 18 82 V274 C18 292 30 300 46 300 H154 C170 300 182 292 182 274 V82 C182 58 154 54 154 44 V34 Z"

/** The focus timer: the task's pebbles lie in the jar and the water rises around them. */
const Jar = ({ planner, task }: { readonly planner: Planner; readonly task: Task | null }) => {
  const { active, running } = planner
  if (task === null)
    return (
      <section className={styles.jar} aria-labelledby="jar-title">
        <h2 id="jar-title">Focus jar</h2>
        <p className={styles.empty}>Every pebble is done. Add a task to fill the jar again.</p>
      </section>
    )
  const count = Math.round(task.minutes / STEP)
  const pebbles = pileUp(count)
  const progress = progressOf(task)
  const seconds = remainingSeconds(task)
  const level = pileHeight(pebbles) * progress
  const covered = Math.min(count, Math.floor(task.focused / 60 / STEP))
  return (
    <section className={styles.jar} aria-labelledby="jar-title">
      <h2 id="jar-title">Focus jar</h2>
      <svg
        className={styles.glass}
        viewBox="0 0 200 308"
        preserveAspectRatio="xMidYMax"
        aria-hidden="true"
      >
        <clipPath id="jar-inside">
          <path d={GLASS} />
        </clipPath>
        <path className={styles.inside} d={GLASS} />
        <g clipPath="url(#jar-inside)">
          <g data-category={task.category}>
            {pebbles.map(({ x, y, rx, ry, tilt }, index) => (
              <ellipse
                key={index}
                className={active === null ? styles.promised : styles.dropped}
                style={{ animationDelay: `${index * 70}ms` }}
                cx={x}
                cy={y}
                rx={rx}
                ry={ry}
                transform={`rotate(${tilt} ${x} ${y})`}
              />
            ))}
          </g>
          <g
            className={styles.level}
            style={{ transform: `translateY(${JAR.bottom + 8 - level}px)` }}
          >
            <path
              className={styles.slosh}
              data-running={running ? "" : undefined}
              d="M-200 0 q25 -7 50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 t50 0 V320 H-200 Z"
            />
          </g>
        </g>
        <path className={styles.rim} d={GLASS} />
        <rect className={styles.lid} x="38" y="16" width="124" height="20" rx="10" />
        <path className={styles.shine} d="M34 96 V200" />
      </svg>
      <p
        className={styles.numerals}
        role="timer"
        aria-label={`${spokenDuration(Math.abs(seconds) / 60)} ${seconds < 0 ? "over" : "left"} on ${task.title}`}
      >
        {countdown(seconds)}
      </p>
      <p className={styles.subject}>
        <span>{task.title}</span>
        <span>
          {active !== null && !running
            ? "Paused"
            : `${covered} of ${count} ${count === 1 ? "pebble" : "pebbles"} under water`}
        </span>
      </p>
      <div className={styles.run}>
        {running ? (
          <button type="button" className={styles.main} data-start="" onClick={planner.pause}>
            <IconPlayerPauseFilled aria-hidden="true" size={20} />
            Pause
          </button>
        ) : (
          <button
            type="button"
            className={styles.main}
            data-start=""
            onClick={() => {
              planner.start(task.id)
              focusSoon("[data-start]")
            }}
          >
            <IconPlayerPlayFilled aria-hidden="true" size={20} />
            {active === null ? "Start focus" : "Resume"}
          </button>
        )}
        {active !== null && (
          <button
            type="button"
            onClick={() => {
              planner.stop()
              focusSoon("[data-start]")
            }}
          >
            <IconPlayerStopFilled aria-hidden="true" size={20} />
            Stop
          </button>
        )}
      </div>
    </section>
  )
}

const WeekPanel = ({ week }: { readonly week: Week }) => {
  const [open, setOpen] = useState(week.days.at(-1)?.key ?? "")
  const day = week.days.find(({ key }) => key === open) ?? week.days[0]
  return (
    <section className={styles.week} aria-labelledby="week-title">
      <h2 id="week-title">Last seven days</h2>
      <ToggleGroup
        className={styles.stacks}
        aria-label="Day"
        value={[open]}
        onValueChange={([next]) => {
          if (next !== undefined) setOpen(next)
        }}
      >
        {week.days.map((each) => (
          <Toggle
            key={each.key}
            value={each.key}
            className={styles.stack}
            aria-label={`${each.isToday ? "Today" : each.short}, ${each.done} of ${each.tasks.length} done, ${spokenDuration(each.focused)} focused of ${spokenDuration(each.planned)} planned`}
          >
            <span className={styles.column} aria-hidden="true">
              {each.tasks
                .toSorted((a, b) => Number(a.done) - Number(b.done) || a.minutes - b.minutes)
                .map((task) => (
                  <span
                    key={`${task.start}-${task.title}`}
                    className={task.done ? styles.small : styles.missing}
                    data-category={task.category}
                    style={{ ...pebbleSize(task.minutes, 10), borderRadius: roundOf(task.title) }}
                  />
                ))}
            </span>
            <span>{each.isToday ? "Today" : each.short}</span>
          </Toggle>
        ))}
      </ToggleGroup>
      {day !== undefined && (
        <div className={styles.dayCard}>
          <h3>{day.isToday ? "Today so far" : day.long}</h3>
          <p>
            <b>{duration(day.focused)}</b> focused of {duration(day.planned)} planned.{" "}
            <b>
              {day.done} of {day.tasks.length}
            </b>{" "}
            tasks done.
          </p>
          <ul>
            {day.tasks
              .toSorted((a, b) => a.start - b.start)
              .map((task) => (
                <li key={`${task.start}-${task.title}`} data-done={task.done ? "" : undefined}>
                  <Mark category={task.category} />
                  <span>
                    {task.title}
                    {!task.done && <Hidden>, not finished</Hidden>}
                  </span>
                  <span>{duration(task.focused)}</span>
                </li>
              ))}
          </ul>
        </div>
      )}
      <div className={styles.dayCard}>
        <h3>All seven days</h3>
        <p>
          <b>{duration(week.focused)}</b> focused of {duration(week.planned)} planned.{" "}
          <b>
            {week.done} of {week.total}
          </b>{" "}
          tasks done.
        </p>
        <ul>
          {week.categories.map(({ id, name, focused }) => (
            <li key={id} data-done="">
              <Mark category={id} />
              <span>{name}</span>
              <span>{duration(focused)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
