"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconBolt,
  IconCircleCheckFilled,
  IconClipboardList,
  IconClockHour3,
  IconListDetails,
  IconMinus,
  IconMoon,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRun,
  IconSmartHome,
  IconTargetArrow,
  IconUser,
  IconX,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import { type ReactNode, useRef, useState } from "react"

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
  clashWith,
  DAY_END,
  DAY_START,
  fits,
  type ScheduledTask,
  snap,
  type Task,
} from "../../lib/model"
import { PlaceSlider, type Placing, usePlacing } from "../../lib/placing"
import { focusSoon, focusTask, type Planner, usePlanner } from "../../lib/planner"
import { type Editing, TaskDialog } from "../../lib/task-dialog"
import { Announcer, Hidden, IconButton, useView, VisionRoot } from "../../lib/ui"
import { type Week, weekOf } from "../../lib/week"
import { angleOf, arc, EDGE, RING, shortest, slotArc, timeAt } from "./dial"

import styles from "./vision.module.css"

const outfit = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--outfit",
  fallback: ["Century Gothic", "sans-serif"],
})

const SETTLE = { duration: 520, easing: "cubic-bezier(0.45, 0, 0.2, 1)" }
const HOURS = Array.from({ length: 19 }, (_, index) => DAY_START + index * 60)

const ICONS: Readonly<Record<CategoryId, typeof IconBolt>> = {
  deep: IconBolt,
  admin: IconClipboardList,
  people: IconUser,
  health: IconRun,
  home: IconSmartHome,
}

const Mark = ({
  category,
  size = 18,
}: {
  readonly category: CategoryId
  readonly size?: number
}) => {
  const Icon = ICONS[category]
  return (
    <span className={styles.mark} data-category={category}>
      <Icon aria-hidden="true" size={size} stroke={1.8} />
    </span>
  )
}

export const Vision = () => (
  <VisionRoot className={`${styles.root} ${outfit.variable}`}>
    {(now) => <Nocturne now={now} />}
  </VisionRoot>
)

const Nocturne = ({ now }: { readonly now: number }) => {
  const planner = usePlanner(now)
  const placing = usePlacing(planner, { allowTaken: true })
  const [view, setView] = useView(["day", "week"], "day")
  const [list, setList] = useState<"waiting" | "agenda">("waiting")
  const [editing, setEditing] = useState<Editing | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [turn, setTurn] = useState(0)
  const dial = useRef<HTMLDivElement>(null)
  const waiting = useRef<HTMLElement>(null)

  const picked = planner.tasks.find((task) => task.id === chosen)

  // The ring turns the short way, to the picked task or back to its rest.
  const goal =
    picked === undefined
      ? 0
      : picked.start === null
        ? turn
        : angleOf(picked.start + picked.minutes / 2)
  const way = shortest(turn, goal)
  if (Math.abs(way) > 0.01) setTurn(turn + way)

  const { dragging, ghostRef, lift } = useDrag({
    settle: SETTLE,
    grip: () => ({ x: 28, y: 24 }),
    resolve: (id, { x, y }) => {
      const task = planner.find(id)
      const face = dial.current?.getBoundingClientRect()
      const box = waiting.current?.getBoundingClientRect()
      if (task === undefined || face === undefined) return null
      const right = x - (face.left + face.width / 2)
      const down = y - (face.top + face.height / 2)
      const reach = (Math.hypot(right, down) / face.width) * EDGE * 2
      if (reach > 130 && reach < EDGE + 30) {
        const angle = (Math.atan2(right, -down) * 180) / Math.PI + turn
        const wanted = snap(timeAt(angle) - task.minutes / 2)
        const start = Math.min(DAY_END - task.minutes, Math.max(DAY_START, wanted))
        return { kind: "slot", start, valid: fits(planner.tasks, id, start, task.minutes) }
      }
      const isList =
        box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
      return isList ? { kind: "list" } : null
    },
    onDrop: (id, target) => {
      if (target.kind === "list") planner.unschedule(id)
      else if (target.valid) planner.schedule(id, target.start)
      else planner.refuse(id, target.start)
    },
  })

  const pick = (id: string) => setChosen(chosen === id ? null : id)
  const held = dragging === null ? undefined : planner.find(dragging.id)
  const spot =
    placing.current !== null
      ? { task: placing.current.task, start: placing.current.start }
      : held !== undefined && dragging?.target?.kind === "slot"
        ? { task: held, start: dragging.target.start }
        : null
  const clash =
    spot === null
      ? undefined
      : clashWith(planner.tasks, spot.task.id, spot.start, spot.task.minutes)
  const date = new Date(now)
  const onEdit = (task: Task) => setEditing({ kind: "edit", task })

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.date}>
          {view === "day"
            ? date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })
            : "The past seven days"}
        </h1>
        <ToggleGroup
          className={styles.switch}
          aria-label="View"
          value={[view]}
          onValueChange={([next]) => {
            if (next === "day" || next === "week") changeView(() => setView(next))
          }}
        >
          <Toggle value="day">
            <IconClockHour3 aria-hidden="true" size={18} stroke={1.7} />
            Day
          </Toggle>
          <Toggle value="week">
            <IconMoon aria-hidden="true" size={18} stroke={1.7} />
            Week
          </Toggle>
        </ToggleGroup>
        <button
          type="button"
          className={styles.add}
          data-add=""
          onClick={() => setEditing({ kind: "new" })}
        >
          <IconPlus aria-hidden="true" size={18} stroke={2} />
          Add task
        </button>
      </header>

      {view === "week" ? (
        <WeekView week={weekOf(now, planner.tasks)} />
      ) : (
        <div className={styles.day} data-list={list}>
          <section className={styles.stage} aria-label="Clock of the day">
            <div
              ref={dial}
              className={styles.dial}
              data-placing={placing.current === null ? undefined : ""}
              onPointerUp={(event) => {
                const task = placing.current?.task
                if (task === undefined || event.button !== 0) return
                const face = event.currentTarget.getBoundingClientRect()
                const right = event.clientX - (face.left + face.width / 2)
                const down = event.clientY - (face.top + face.height / 2)
                if ((Math.hypot(right, down) / face.width) * EDGE * 2 < 210) return
                const angle = (Math.atan2(right, -down) * 180) / Math.PI + turn
                const start = Math.min(
                  DAY_END - task.minutes,
                  Math.max(DAY_START, snap(timeAt(angle) - task.minutes / 2)),
                )
                if (fits(planner.tasks, task.id, start, task.minutes)) placing.put(start)
                else planner.refuse(task.id, start)
              }}
            >
              <Ring
                planner={planner}
                turn={turn}
                chosen={chosen}
                heldId={dragging?.id ?? null}
                spot={spot === null ? null : { ...spot, isTaken: clash !== undefined }}
                onPick={pick}
                lift={lift}
              />
              <Readout
                planner={planner}
                placing={placing}
                picked={picked}
                spot={spot === null ? null : { ...spot, clash }}
              />
            </div>
          </section>

          <ToggleGroup
            className={`${styles.switch} ${styles.lists}`}
            aria-label="List"
            value={[list]}
            onValueChange={([next]) => {
              if (next === "waiting" || next === "agenda") setList(next)
            }}
          >
            <Toggle value="waiting">
              <IconListDetails aria-hidden="true" size={18} stroke={1.7} />
              Unscheduled {planner.waiting.length}
            </Toggle>
            <Toggle value="agenda" data-home="">
              <IconClockHour3 aria-hidden="true" size={18} stroke={1.7} />
              Agenda {planner.scheduled.length}
            </Toggle>
          </ToggleGroup>

          <section
            ref={waiting}
            className={styles.waiting}
            aria-labelledby="waiting-title"
            data-over={dragging?.target?.kind === "list" ? "" : undefined}
          >
            <h2 id="waiting-title">Unscheduled</h2>
            <Waiting
              planner={planner}
              placing={placing}
              chosen={chosen}
              heldId={dragging?.id ?? null}
              onPick={pick}
              lift={lift}
            />
          </section>

          <section className={styles.agenda} aria-labelledby="agenda-title">
            <h2 id="agenda-title">Agenda</h2>
            <ol className={styles.items}>
              {planner.scheduled.map((task) => (
                <li key={task.id} data-done={task.done ? "" : undefined}>
                  <button
                    type="button"
                    className={styles.item}
                    data-task={task.id}
                    aria-pressed={chosen === task.id}
                    onClick={() => pick(task.id)}
                  >
                    <Mark category={task.category} />
                    <span className={styles.name}>{task.title}</span>
                    <span className={styles.time}>
                      <Hidden>, </Hidden>
                      {clockTime(task.start)}
                      <Hidden>
                        , {spokenDuration(task.minutes)}, {categoryName(task.category)}
                      </Hidden>
                    </span>
                    {task.done && (
                      <span className={styles.done}>
                        <IconCircleCheckFilled aria-hidden="true" size={18} />
                        <Hidden>, done</Hidden>
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ol>
          </section>

          <Details
            task={picked ?? planner.active ?? planner.upNext}
            isPicked={picked !== undefined}
            planner={planner}
            placing={placing}
            onEdit={onEdit}
            onClose={() => {
              setChosen(null)
              if (picked !== undefined) focusTask(picked.id)
            }}
          />
        </div>
      )}

      {dragging !== null && held !== undefined && (
        <div ref={ghostRef} className={styles.ghost} aria-hidden="true">
          <Mark category={held.category} />
          <span>{held.title}</span>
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

/** Something drawn upright at an angle of the ring, however the ring is turned. */
const Upright = ({
  angle,
  radius,
  turn,
  className,
  children,
}: {
  readonly angle: number
  readonly radius: number
  readonly turn: number
  readonly className?: string | undefined
  readonly children: ReactNode
}) => (
  <g className={className} transform={`rotate(${angle}) translate(0 ${-radius})`}>
    <g className={styles.turning} style={{ transform: `rotate(${turn - angle}deg)` }}>
      {children}
    </g>
  </g>
)

/**
 * The ring for the eye and the pointer. The agenda beside it holds the same tasks for the keyboard
 * and a screen reader, so the drawing itself stays out of their way.
 */
const Ring = ({
  planner,
  turn,
  chosen,
  heldId,
  spot,
  onPick,
  lift,
}: {
  readonly planner: Planner
  readonly turn: number
  readonly chosen: string | null
  readonly heldId: string | null
  readonly spot: { readonly task: Task; readonly start: number; readonly isTaken: boolean } | null
  readonly onPick: (id: string) => void
  readonly lift: ReturnType<typeof useDrag>["lift"]
}) => {
  const { minute, running, active, scheduled } = planner
  return (
    <svg
      className={styles.ring}
      viewBox={`${-EDGE} ${-EDGE} ${EDGE * 2} ${EDGE * 2}`}
      aria-hidden="true"
    >
      <g className={styles.turning} style={{ transform: `rotate(${-turn}deg)` }}>
        <path className={styles.track} d={arc(RING.radius, angleOf(DAY_START), angleOf(DAY_END))} />
        {HOURS.map((at, index) => (
          <g key={at}>
            <line
              className={styles.hour}
              transform={`rotate(${angleOf(at)})`}
              y1={-RING.radius - 30}
              y2={-RING.radius - 36}
            />
            <Upright
              angle={angleOf(at)}
              radius={RING.radius + 54}
              turn={turn}
              className={index % 3 === 0 ? styles.third : styles.label}
            >
              <text>{at / 60}</text>
            </Upright>
          </g>
        ))}
        {scheduled.map((task, index) => (
          <Arc
            key={`${task.id}-${task.start}-${task.minutes}`}
            task={task}
            order={index}
            turn={turn}
            isPicked={chosen === task.id}
            isActive={active?.id === task.id}
            isHeld={heldId === task.id}
            onPick={() => onPick(task.id)}
            onPointerDown={lift(task.id, "slot")}
          />
        ))}
        {spot !== null && (
          <path
            className={styles.spot}
            data-category={spot.task.category}
            data-taken={spot.isTaken ? "" : undefined}
            d={slotArc(RING.radius, spot.start, spot.task.minutes)}
          />
        )}
        {minute >= DAY_START && (
          <g
            className={styles.hand}
            data-running={running ? "" : undefined}
            style={{ transform: `rotate(${angleOf(minute)}deg)` }}
          >
            <line className={styles.tick} y1={-RING.radius - 34} y2={-RING.radius + 34} />
            <line className={styles.pointer} y1={-RING.radius + 34} y2={-RING.radius + 62} />
            <circle className={styles.tip} cy={-RING.radius - 34} r={7} />
          </g>
        )}
      </g>
    </svg>
  )
}

const Arc = ({
  task,
  order,
  turn,
  isPicked,
  isActive,
  isHeld,
  onPick,
  onPointerDown,
}: {
  readonly task: ScheduledTask
  readonly order: number
  readonly turn: number
  readonly isPicked: boolean
  readonly isActive: boolean
  readonly isHeld: boolean
  readonly onPick: () => void
  readonly onPointerDown: ReturnType<ReturnType<typeof useDrag>["lift"]>
}) => {
  const Icon = task.done ? IconCircleCheckFilled : ICONS[task.category]
  const progress = progressOf(task)
  return (
    <g
      className={styles.arc}
      data-category={task.category}
      data-done={task.done ? "" : undefined}
      data-picked={isPicked ? "" : undefined}
      data-active={isActive ? "" : undefined}
      data-held={isHeld ? "" : undefined}
      onClick={onPick}
      onPointerDown={onPointerDown}
    >
      <path
        className={styles.body}
        style={{ animationDelay: `${order * 60}ms` }}
        pathLength={1}
        d={slotArc(RING.radius, task.start, task.minutes)}
      />
      {progress > 0 && (
        <path
          className={styles.progress}
          d={slotArc(RING.radius - 38, task.start, Math.max(1.5, task.minutes * progress))}
        />
      )}
      <Upright angle={angleOf(task.start + task.minutes / 2)} radius={RING.radius} turn={turn}>
        <Icon x={-11} y={-11} width={22} height={22} stroke={task.done ? 0 : 2} />
      </Upright>
    </g>
  )
}

/** The middle of the ring: one readout that says what is happening. */
const Readout = ({
  planner,
  placing,
  picked,
  spot,
}: {
  readonly planner: Planner
  readonly placing: Placing
  readonly picked: Task | undefined
  readonly spot: {
    readonly task: Task
    readonly start: number
    readonly clash: Task | undefined
  } | null
}) => {
  const { active, running, minute, upNext } = planner
  if (spot !== null) {
    const words = (
      <>
        <span className={styles.caption}>{spot.clash === undefined ? "Lands at" : "Taken"}</span>
        <span className={styles.numeral}>{clockTime(spot.start)}</span>
        <span className={styles.about}>
          {spot.clash === undefined
            ? `Until ${clockTime(spot.start + spot.task.minutes)}`
            : `${spot.clash.title} is there`}
        </span>
      </>
    )
    return (
      <div className={styles.readout}>
        {placing.current === null ? (
          <div className={styles.words}>{words}</div>
        ) : (
          <>
            <PlaceSlider placing={placing} className={styles.words}>
              {words}
            </PlaceSlider>
            <div className={styles.controls}>
              <IconButton label="Earlier" onClick={() => placing.move(-1)}>
                <IconMinus aria-hidden="true" size={20} stroke={1.8} />
              </IconButton>
              <button
                type="button"
                className={styles.main}
                disabled={spot.clash !== undefined}
                onClick={placing.confirm}
              >
                Place
              </button>
              <IconButton label="Later" onClick={() => placing.move(1)}>
                <IconPlus aria-hidden="true" size={20} stroke={1.8} />
              </IconButton>
            </div>
            <button type="button" className={styles.cancel} onClick={placing.cancel}>
              Cancel
            </button>
          </>
        )}
      </div>
    )
  }

  const focus = active ?? (picked?.done ? undefined : picked)
  const next = focus ?? upNext
  const seconds = focus === undefined ? 0 : remainingSeconds(focus)
  const caption =
    active !== null
      ? running
        ? seconds < 0
          ? "Over the plan"
          : "Time left"
        : "Paused"
      : focus === undefined
        ? "Now"
        : "To focus"
  return (
    <div className={styles.readout}>
      <div className={styles.words}>
        <span className={styles.caption}>{caption}</span>
        {focus === undefined ? (
          <span className={styles.numeral}>{clockTime(minute)}</span>
        ) : (
          <span
            className={styles.numeral}
            role="timer"
            aria-label={`${spokenDuration(Math.abs(seconds) / 60)} ${seconds < 0 ? "over" : "left"}`}
          >
            {countdown(seconds)}
          </span>
        )}
        <span className={styles.about}>{next === null ? "All done for today" : next.title}</span>
      </div>
      {next !== null && (
        <div className={styles.controls}>
          {running ? (
            <button type="button" className={styles.main} data-start="" onClick={planner.pause}>
              <IconPlayerPause aria-hidden="true" size={18} stroke={1.8} />
              Pause
            </button>
          ) : (
            <button
              type="button"
              className={styles.main}
              data-start=""
              onClick={() => planner.start(next.id)}
            >
              <IconPlayerPlay aria-hidden="true" size={18} stroke={1.8} />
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
              <IconPlayerStop aria-hidden="true" size={18} stroke={1.8} />
              Stop
            </button>
          )}
        </div>
      )}
    </div>
  )
}

const Waiting = ({
  planner,
  placing,
  chosen,
  heldId,
  onPick,
  lift,
}: {
  readonly planner: Planner
  readonly placing: Placing
  readonly chosen: string | null
  readonly heldId: string | null
  readonly onPick: (id: string) => void
  readonly lift: ReturnType<typeof useDrag>["lift"]
}) => {
  const list = useShift(SETTLE)
  if (planner.waiting.length === 0)
    return <p className={styles.empty}>Every task has its hour. Drag one here to free it.</p>
  return (
    <ul ref={list} className={styles.items}>
      {planner.waiting.map((task) => (
        <li
          key={task.id}
          data-settle={task.id}
          data-held={heldId === task.id ? "" : undefined}
          data-done={task.done ? "" : undefined}
        >
          <button
            type="button"
            className={`${styles.item} ${styles.movable}`}
            data-task={task.id}
            aria-pressed={chosen === task.id}
            onClick={() => onPick(task.id)}
            onPointerDown={lift(task.id, "list")}
          >
            <Mark category={task.category} />
            <span className={styles.name}>{task.title}</span>
            <span className={styles.time}>
              <Hidden>, </Hidden>
              {duration(task.minutes)}
              <Hidden>, {categoryName(task.category)}</Hidden>
            </span>
          </button>
          <IconButton
            label={`Place ${task.title} on the ring`}
            className={styles.place}
            disabled={task.done}
            onClick={() => placing.begin(task.id)}
          >
            <IconTargetArrow aria-hidden="true" size={20} stroke={1.6} />
          </IconButton>
        </li>
      ))}
    </ul>
  )
}

const Details = ({
  task,
  isPicked,
  planner,
  placing,
  onEdit,
  onClose,
}: {
  readonly onClose: () => void
  readonly task: Task | null
  readonly isPicked: boolean
  readonly planner: Planner
  readonly placing: Placing
  readonly onEdit: (task: Task) => void
}) => {
  if (task === null)
    return (
      <section className={styles.details} aria-labelledby="details-title">
        <h2 id="details-title">Nothing left</h2>
        <p className={styles.empty}>Add a task to set another arc on the ring.</p>
      </section>
    )
  const heading = isPicked ? "Selected" : planner.active === null ? "Up next" : "In focus"
  const actions = actionsFor({ task, planner, placing, place: "Place", back: "Take off", onEdit })
  return (
    <section
      className={styles.details}
      aria-labelledby="details-title"
      data-picked={isPicked ? "" : undefined}
    >
      <h2 id="details-title">{heading}</h2>
      {isPicked && (
        <IconButton label="Close selection" className={styles.close} onClick={onClose}>
          <IconX aria-hidden="true" size={18} stroke={1.8} />
        </IconButton>
      )}
      <h3 className={styles.title}>{task.title}</h3>
      <p className={styles.facts}>
        {task.start === null ? "Not on the ring" : timeSpan(task.start, task.minutes)}
        <span>
          {duration(Math.floor(task.focused / 60))} of {duration(task.minutes)} focused
        </span>
      </p>
      <div className={styles.actions}>
        {actions.map(({ key, label, icon: Icon, run }) => (
          <button key={key} type="button" onClick={run}>
            <Icon aria-hidden="true" size={18} stroke={1.7} />
            {label}
          </button>
        ))}
      </div>
    </section>
  )
}

const WeekView = ({ week }: { readonly week: Week }) => (
  <Tabs.Root className={styles.week} defaultValue={week.days.at(-1)?.key ?? ""}>
    <Tabs.List className={styles.rings} aria-label="Days of the week" activateOnFocus>
      {week.days.map((day, index) => (
        <Tabs.Tab key={day.key} value={day.key} className={styles.moon}>
          <svg viewBox="-60 -60 120 120" aria-hidden="true">
            <circle className={styles.moonTrack} r={50} />
            <circle
              className={styles.moonFill}
              r={50}
              pathLength={1}
              transform="rotate(-90)"
              style={{ strokeDasharray: `${day.share} 1`, animationDelay: `${index * 80}ms` }}
            />
          </svg>
          <span className={styles.moonShare}>
            {Math.round(day.share * 100)}
            <span>%</span>
          </span>
          <span className={styles.moonDay}>{day.isToday ? "Today" : day.short}</span>
        </Tabs.Tab>
      ))}
    </Tabs.List>
    {week.days.map((day) => (
      <Tabs.Panel key={day.key} value={day.key} className={styles.panel}>
        <div className={styles.summary}>
          <h2>{day.isToday ? "Today so far" : day.long}</h2>
          <dl>
            <div>
              <dt>Focused</dt>
              <dd>{duration(day.focused)}</dd>
            </div>
            <div>
              <dt>Planned</dt>
              <dd>{duration(day.planned)}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {day.done} of {day.tasks.length}
              </dd>
            </div>
          </dl>
        </div>
        <ul className={styles.past}>
          {day.tasks
            .toSorted((a, b) => a.start - b.start)
            .map((task) => (
              <li key={`${task.start}-${task.title}`} data-category={task.category}>
                <Mark category={task.category} />
                <span className={styles.name}>{task.title}</span>
                <span className={styles.time}>
                  {duration(task.focused)} of {duration(task.minutes)}
                </span>
                <span className={styles.meter} aria-hidden="true">
                  <span
                    style={{ transform: `scaleX(${Math.min(1, task.focused / task.minutes)})` }}
                  />
                </span>
                <span className={styles.done}>
                  {task.done ? (
                    <>
                      <IconCircleCheckFilled aria-hidden="true" size={18} />
                      <Hidden>Done</Hidden>
                    </>
                  ) : (
                    <Hidden>Not finished</Hidden>
                  )}
                </span>
              </li>
            ))}
        </ul>
      </Tabs.Panel>
    ))}
    <section className={styles.whole} aria-labelledby="whole-title">
      <h2 id="whole-title">The whole week</h2>
      <p>
        {duration(week.focused)} focused of {duration(week.planned)} planned, and {week.done} of{" "}
        {week.total} tasks done.
      </p>
      <ul>
        {week.categories.map(({ id, name, focused }) => (
          <li key={id}>
            <Mark category={id} />
            <span>{name}</span>
            <span className={styles.time}>{duration(focused)}</span>
          </li>
        ))}
      </ul>
    </section>
  </Tabs.Root>
)
