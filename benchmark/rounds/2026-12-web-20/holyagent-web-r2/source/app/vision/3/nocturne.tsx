"use client"

import { Button } from "@base-ui/react/button"
import { Checkbox } from "@base-ui/react/checkbox"
import { Tabs } from "@base-ui/react/tabs"
import {
  IconBallpen,
  IconCheck,
  IconClockPlus,
  IconHome2,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconReceipt,
  IconSwimming,
  IconUsersGroup,
  type TablerIcon,
} from "@tabler/icons-react"
import {
  type CSSProperties,
  type PointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react"

import type { CategoryId, Task } from "../../tide/data"
import { type Landing, useLanding, useMedia } from "../../tide/motion"
import { PlacingBar, PlacingHandle, useTaskDrag } from "../../tide/placing"
import { Announcer, Stage, Tip } from "../../tide/stage"
import { TaskDialog } from "../../tide/task-dialog"
import { actionsOf, TaskMenu } from "../../tide/task-menu"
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

import overlay from "../../tide/overlay.module.css"
import styles from "./nocturne.module.css"

type Drag = ReturnType<typeof useDrag>

const PLACES = { schedule: "Set on the ring", waiting: "Take off the ring" }
const LANDING: Landing = { duration: 520, easing: "cubic-bezier(0.65, 0, 0.35, 1)" }

const ICONS: Readonly<Record<CategoryId, TablerIcon>> = {
  making: IconBallpen,
  people: IconUsersGroup,
  errands: IconReceipt,
  home: IconHome2,
  health: IconSwimming,
}

/** The ring leaves a small gap at the top of the night, between its last hour and its first. */
const SWEEP = 348
const RING = { inner: 304, outer: 360 }

const share = (tide: Tide, minute: number) =>
  (minute - tide.dayStart) / (tide.dayEnd - tide.dayStart)

/** The angle of a minute of the day on the ring, before the ring is turned. */
const angleOf = (tide: Tide, minute: number) =>
  (360 - SWEEP) / 2 + Math.min(1, Math.max(0, share(tide, minute))) * SWEEP

const at = (radius: number, degrees: number) => {
  const angle = (degrees * Math.PI) / 180
  return `${(Math.sin(angle) * radius).toFixed(2)} ${(-Math.cos(angle) * radius).toFixed(2)}`
}

/** A piece of a ring with softly rounded corners. */
const sector = (from: number, to: number, inner: number, outer: number, corner = 9) => {
  const wide = to - from
  const degrees = (radius: number) => Math.min(wide / 2, (corner / radius) * (180 / Math.PI))
  const near = degrees(inner)
  const far = degrees(outer)
  const large = wide > 180 ? 1 : 0
  return [
    `M${at(outer, from + far)}`,
    `A${outer} ${outer} 0 ${large} 1 ${at(outer, to - far)}`,
    `Q${at(outer, to)} ${at(outer - corner, to)}`,
    `L${at(inner + corner, to)}`,
    `Q${at(inner, to)} ${at(inner, to - near)}`,
    `A${inner} ${inner} 0 ${large} 0 ${at(inner, from + near)}`,
    `Q${at(inner, from)} ${at(inner + corner, from)}`,
    `L${at(outer - corner, from)}`,
    `Q${at(outer, from)} ${at(outer, from + far)}Z`,
  ].join("")
}

const arcOf = (tide: Tide, start: number, minutes: number) => {
  const from = angleOf(tide, start) + 0.35
  const to = angleOf(tide, start + minutes) - 0.35
  return { from, to, middle: (from + to) / 2 }
}

/** Puts something at a place on the ring and keeps it upright however the ring is turned. */
const upright = (degrees: number, radius: number): CSSProperties => ({
  transform: `rotate(${degrees}deg) translateY(${-radius}px) rotate(calc(-1 * var(--turn) - ${degrees}deg))`,
})

/** The turn that brings a task to the top, by the shorter way round from the turn before. */
const useTurn = (tide: Tide) => {
  const task = tide.selected
  const target = task === null || task.start === null ? null : arcOf(tide, task.start, task.minutes)
  const wanted = target === null ? null : -target.middle
  const [turn, setTurn] = useState(wanted ?? 0)
  const [last, setLast] = useState(wanted)
  if (wanted !== null && wanted !== last && tide.placement === null) {
    const way = ((((wanted - turn) % 360) + 540) % 360) - 180
    setTurn(turn + way)
    setLast(wanted)
  }
  return turn
}

const Ring = ({
  tide,
  drag,
  zone,
  turn,
  narrow,
}: {
  readonly tide: Tide
  readonly drag: Drag
  readonly zone: RefObject<HTMLDivElement | null>
  readonly turn: number
  readonly narrow: boolean
}) => {
  const { dayStart, dayEnd, minute, placement, placing } = tide
  const every = narrow ? 3 : 1
  const hours = Array.from({ length: (dayEnd - dayStart) / 60 }, (_, hour) => dayStart / 60 + hour)
  const preview =
    placement === null || placing === null ? null : arcOf(tide, placement.start, placing.minutes)
  const live = tide.running && tide.timed !== null

  const minuteAt = (event: PointerEvent) => {
    const box = zone.current?.getBoundingClientRect()
    if (!box || tide.placement?.via !== "keys" || placing === null) return
    const x = event.clientX - box.left - box.width / 2
    const y = event.clientY - box.top - box.height / 2
    if (Math.hypot(x, y) < box.width * 0.33) return
    tide.movePlacement(minuteFrom(tide, x, y, turn) - placing.minutes / 2)
  }

  return (
    <svg
      viewBox="-400 -400 800 800"
      className={styles["ring"]}
      style={{ "--turn": `${turn}deg` } as CSSProperties}
      data-target={drag.zone === "day" || undefined}
      aria-hidden="true"
      onPointerDown={minuteAt}
    >
      <mask id="reveal" maskUnits="userSpaceOnUse" x="-400" y="-400" width="800" height="800">
        <circle r="332" className={styles["reveal"]} pathLength="1" transform="rotate(-90)" />
      </mask>
      <g className={styles["wheel"]}>
        <path
          className={styles["track"]}
          d={sector(angleOf(tide, dayStart), angleOf(tide, dayEnd), RING.inner, RING.outer, 14)}
        />
        {hours.map((hour) => {
          const angle = angleOf(tide, hour * 60)
          return (
            <g key={hour}>
              <line
                className={styles["tick"]}
                y1={-RING.inner + 8}
                y2={-RING.inner + 1}
                transform={`rotate(${angle})`}
              />
              {hour % every === 0 ? (
                <text className={styles["hour"]} style={upright(angle, narrow ? 382 : 381)}>
                  {String(hour).padStart(2, "0")}
                </text>
              ) : null}
            </g>
          )
        })}
        <g mask="url(#reveal)">
          {tide.sessions.map((session, index) => {
            const from = angleOf(tide, session.from)
            const to = Math.max(from + 0.5, angleOf(tide, session.to))
            return (
              <path
                key={`${session.taskId}-${session.from}`}
                className={styles["session"]}
                data-category={tide.byId(session.taskId)?.category}
                data-live={(live && index === tide.sessions.length - 1) || undefined}
                d={sector(from, to, 284, 292, 1)}
              />
            )
          })}
          {tide.scheduled.map((task) => {
            const { from, to, middle } = arcOf(tide, task.start, task.minutes)
            const Icon = task.done ? IconCheck : ICONS[task.category]
            const chosen = tide.selected?.id === task.id
            const lifted = drag.draggedId === task.id || placement?.id === task.id
            return (
              <g
                key={task.id}
                className={styles["arc"]}
                data-category={task.category}
                data-done={task.done || undefined}
                data-chosen={chosen || undefined}
                data-lifted={lifted || undefined}
                data-live={(live && tide.timer?.taskId === task.id) || undefined}
                onPointerDown={drag.press(task.id, true)}
                onPointerUp={() => {
                  if (drag.draggedId === null && placement === null) tide.select(task.id)
                }}
              >
                <path d={sector(from, to, RING.inner + 5, RING.outer - 5)} />
                <g className={styles["sign"]} style={upright(middle, 332)}>
                  <Icon x={-13} y={-13} size={26} stroke={2} />
                </g>
              </g>
            )
          })}
        </g>
        {preview === null ? null : (
          <path
            className={styles["preview"]}
            data-taken={placement?.blockedBy === null ? undefined : ""}
            d={sector(preview.from, preview.to, RING.inner - 6, RING.outer + 6, 12)}
          />
        )}
        <g
          className={styles["hand"]}
          style={{ transform: `rotate(${angleOf(tide, minute)}deg)` }}
          data-live={live || undefined}
          data-category={tide.timed?.category}
        >
          <line className={styles["sweep"]} y1="-226" y2="-300" />
          <line className={styles["now"]} y1="-298" y2="-366" />
        </g>
      </g>
    </svg>
  )
}

/** The minute of the day a point lies at, measured from the middle of the ring. */
const minuteFrom = (tide: Tide, x: number, y: number, turn: number) => {
  const pointed = (Math.atan2(x, -y) * 180) / Math.PI
  const angle = (((pointed - turn) % 360) + 360) % 360
  const along = Math.min(1, Math.max(0, (angle - (360 - SWEEP) / 2) / SWEEP))
  return tide.dayStart + along * (tide.dayEnd - tide.dayStart)
}

const Readout = ({
  tide,
  zone,
}: {
  readonly tide: Tide
  readonly zone: RefObject<HTMLDivElement | null>
}) => {
  const { placement, placing, blocker } = tide
  const task = tide.focusTarget
  if (placement !== null && placing !== null) {
    const words = (
      <>
        <span className={styles["what"]}>{placing.title}</span>
        <span className={styles["numeral"]}>{clock(placement.start)}</span>
        <span className={styles["sub"]} data-problem={blocker === null ? undefined : ""}>
          {blocker === null || blocker.start === null
            ? `Free until ${clock(placement.start + placing.minutes)}`
            : `${blocker.title} is there until ${clock(blocker.start + blocker.minutes)}`}
        </span>
      </>
    )
    return (
      <div ref={zone} className={styles["readout"]}>
        {placement.via === "keys" ? (
          <>
            <PlacingHandle tide={tide} orientation="vertical" className={styles["asking"]}>
              {words}
            </PlacingHandle>
            <PlacingBar
              tide={tide}
              place="Set"
              className={styles["placing"]}
              step={styles["round"]}
              plain={styles["soft"]}
              primary={styles["bright"]}
            />
          </>
        ) : (
          <div className={styles["asking"]} aria-hidden="true">
            {words}
          </div>
        )}
      </div>
    )
  }
  if (task === null)
    return (
      <div ref={zone} className={styles["readout"]}>
        <p className={styles["what"]}>It is</p>
        <p className={styles["numeral"]}>{clock(tide.minute)}</p>
        <p className={styles["sub"]}>Choose a task to focus on</p>
      </div>
    )
  const seconds = tide.remainingOf(task)
  const text = remainingReading(seconds)
  return (
    <div ref={zone} className={styles["readout"]} data-category={task.category}>
      <svg viewBox="-230 -230 460 460" className={styles["share"]} aria-hidden="true">
        <circle r="222" />
        <circle
          r="222"
          pathLength="1"
          transform="rotate(-90)"
          strokeDasharray={`${tide.shareOf(task)} 1`}
          data-filled=""
        />
        {tide.running ? (
          <g className={styles["second"]}>
            <circle cy="-222" r="5" />
          </g>
        ) : null}
      </svg>
      <h2 className={styles["what"]}>{task.title}</h2>
      <p className={styles["numeral"]} role="timer" data-long={text.length > 5 || undefined}>
        {text}
      </p>
      <p className={styles["sub"]}>
        {seconds >= 0 ? "left of" : "over the plan of"} {length(task.minutes)}
      </p>
      <div className={styles["controls"]}>
        {tide.running ? (
          <Button className={styles["bright"]} onClick={tide.pause}>
            <IconPlayerPause size={18} aria-hidden="true" />
            Pause
          </Button>
        ) : (
          <Button
            className={styles["bright"]}
            disabled={task.done}
            focusableWhenDisabled
            onClick={() => tide.start(task.id)}
          >
            <IconPlayerPlay size={18} aria-hidden="true" />
            {tide.paused ? "Resume" : "Start"}
            <span className="visually-hidden"> focus</span>
          </Button>
        )}
        <Button
          className={styles["soft"]}
          disabled={tide.timer === null}
          focusableWhenDisabled
          onClick={tide.stop}
        >
          <IconPlayerStop size={18} aria-hidden="true" />
          Stop
        </Button>
      </div>
    </div>
  )
}

const Lamp = ({ task }: { readonly task: Task }) => {
  const Icon = task.done ? IconCheck : ICONS[task.category]
  return (
    <span
      className={styles["lamp"]}
      data-category={task.category}
      data-done={task.done || undefined}
    >
      <Icon size={18} aria-hidden="true" />
    </span>
  )
}

const Done = ({ task, tide }: { readonly task: Task; readonly tide: Tide }) => (
  <Checkbox.Root
    className={styles["done"]}
    checked={task.done}
    onCheckedChange={() => tide.toggleDone(task.id)}
    aria-label={`${task.title} is done`}
    data-no-drag=""
  >
    <span>
      <Checkbox.Indicator render={<IconCheck size={13} stroke={3} aria-hidden="true" />} />
    </span>
  </Checkbox.Root>
)

const WaitingRow = ({
  task,
  tide,
  drag,
}: {
  readonly task: Task
  readonly tide: Tide
  readonly drag: Drag
}) => {
  const row = useRef<HTMLLIElement>(null)
  useLanding(task.id, task.start, row, LANDING)
  return (
    <li
      ref={row}
      className={styles["row"]}
      data-task={task.id}
      data-chosen={tide.selected?.id === task.id || undefined}
      data-done={task.done || undefined}
      data-lifted={drag.draggedId === task.id || undefined}
      onPointerDown={drag.press(task.id, false)}
    >
      <button
        type="button"
        className={styles["rowMain"]}
        data-focus=""
        aria-pressed={tide.selected?.id === task.id}
        onClick={() => tide.select(task.id)}
      >
        <Lamp task={task} />
        <span className={styles["words"]}>
          <span className={styles["name"]}>{task.title}</span>
          <span className={styles["note"]}>
            {categoryName(task.category)}, {length(task.minutes)}
          </span>
        </span>
      </button>
      <Tip label="Set on the ring" className={overlay["tip"]}>
        <Button
          className={styles["tool"]}
          aria-label={`Set ${task.title} on the ring`}
          data-no-drag=""
          onClick={() => tide.beginPlacement(task.id)}
        >
          <IconClockPlus size={18} aria-hidden="true" />
        </Button>
      </Tip>
      <TaskMenu task={task} tide={tide} places={PLACES} className={styles["tool"]} />
    </li>
  )
}

const Waiting = ({
  tide,
  drag,
  zone,
}: {
  readonly tide: Tide
  readonly drag: Drag
  readonly zone: RefObject<HTMLElement | null>
}) => (
  <section
    ref={zone}
    className={styles["side"]}
    aria-labelledby="waiting-title"
    data-target={drag.zone === "waiting" || undefined}
  >
    <h2 id="waiting-title" className={styles["heading"]} tabIndex={-1} data-rescue="">
      Unscheduled <span>{tide.waiting.length}</span>
    </h2>
    {tide.waiting.length === 0 ? (
      <p className={styles["empty"]}>Every task is on the ring. Add one, or take one off.</p>
    ) : (
      <ul className={styles["rows"]}>
        {tide.waiting.map((task) => (
          <WaitingRow key={task.id} task={task} tide={tide} drag={drag} />
        ))}
      </ul>
    )}
  </section>
)

const Agenda = ({ tide }: { readonly tide: Tide }) => (
  <section className={styles["side"]} aria-labelledby="agenda-title">
    <h2 id="agenda-title" className={styles["heading"]}>
      Agenda <span>{tide.scheduled.length}</span>
    </h2>
    {tide.scheduled.length === 0 ? (
      <p className={styles["empty"]}>The ring is empty. Drag a task onto its hour.</p>
    ) : (
      <ol className={styles["agenda"]}>
        {tide.scheduled.map((task) => (
          <li
            key={task.id}
            className={styles["row"]}
            data-task={task.id}
            data-chosen={tide.selected?.id === task.id || undefined}
            data-done={task.done || undefined}
          >
            <button
              type="button"
              className={styles["rowMain"]}
              data-focus=""
              aria-pressed={tide.selected?.id === task.id}
              onClick={() => tide.select(task.id)}
            >
              <span className={styles["hourOf"]}>{clock(task.start)}</span>
              <span className={styles["dot"]} data-category={task.category} aria-hidden="true" />
              <span className={styles["name"]}>{task.title}</span>
            </button>
            <Done task={task} tide={tide} />
          </li>
        ))}
      </ol>
    )}
  </section>
)

const Details = ({ tide }: { readonly tide: Tide }) => {
  const task = tide.selected
  if (task === null) return null
  return (
    <section className={styles["details"]} aria-labelledby="details-title">
      <header>
        <Lamp task={task} />
        <div>
          <h2 id="details-title">{task.title}</h2>
          <p className={styles["note"]}>
            {categoryName(task.category)},{" "}
            {task.start === null ? "unscheduled" : span(task.start, task.minutes)}
          </p>
        </div>
      </header>
      <dl>
        <div>
          <dt>Planned</dt>
          <dd>{length(task.minutes)}</dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>{reading(tide.focusedOf(task))}</dd>
        </div>
      </dl>
      <div className={styles["deeds"]}>
        {actionsOf(task, tide, PLACES).map(({ key, label, icon: Icon, run }) => (
          <Button key={key} className={styles["deed"]} onClick={run}>
            <Icon size={18} aria-hidden="true" />
            {label}
          </Button>
        ))}
      </div>
    </section>
  )
}

/** What happened last, under the ring; a removal can be undone here. */
const Caption = ({ tide }: { readonly tide: Tide }) => {
  const { notice, dismiss } = tide
  useEffect(() => {
    if (notice === null) return undefined
    const handle = window.setTimeout(dismiss, 9000)
    return () => window.clearTimeout(handle)
  }, [notice, dismiss])
  return (
    <div className={styles["caption"]}>
      <p key={notice?.id ?? 0} data-problem={notice?.tone === "problem" || undefined}>
        {notice?.text ??
          `${length(tide.focusedOfPlan)} of ${length(tide.plannedToday)} planned today is focused`}
      </p>
      {notice?.undo ? (
        <Button className={styles["soft"]} onClick={tide.undo}>
          Undo
        </Button>
      ) : null}
      <Announcer text={notice?.text ?? ""} />
    </div>
  )
}

const Week = ({ tide }: { readonly tide: Tide }) => {
  const review = reviewOf(tide)
  const [chosen, setChosen] = useState(review.best.key)
  return (
    <div className={styles["week"]}>
      <p className={styles["total"]}>
        <strong>{length(review.focused)}</strong> focused of {length(review.planned)} planned,{" "}
        {review.done} of {review.total} tasks done
      </p>
      <Tabs.Root value={chosen} onValueChange={(value: string) => setChosen(value)}>
        <Tabs.List className={styles["moons"]} aria-label="The past seven days">
          {review.days.map((day, index) => (
            <Tabs.Tab key={day.key} value={day.key} className={styles["moon"]}>
              <svg viewBox="-60 -60 120 120" aria-hidden="true">
                <circle r="50" />
                <circle
                  r="50"
                  pathLength="1"
                  transform="rotate(-90)"
                  data-filled=""
                  strokeDasharray={`${day.share} 1`}
                  style={{ "--share": day.share, "--row": index } as CSSProperties}
                />
              </svg>
              <span className={styles["percent"]}>{Math.round(day.share * 100)}%</span>
              <span className={styles["dayName"]}>
                {day.isToday ? "Today" : shortWeekday(day.date)}
              </span>
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {review.days.map((day) => (
          <Tabs.Panel key={day.key} value={day.key} className={styles["night"]}>
            <header>
              <h2>
                {weekday(day.date)} <span>{dayAndMonth(day.date)}</span>
              </h2>
              <p className={styles["note"]}>
                {length(day.focused)} focused of {length(day.planned)}, {day.done} of{" "}
                {day.tasks.length} done
              </p>
            </header>
            <ul>
              {day.tasks.map((task) => {
                const Icon = task.done ? IconCheck : ICONS[task.category]
                return (
                  <li key={task.key} data-category={task.category}>
                    <span
                      className={styles["lamp"]}
                      data-category={task.category}
                      data-done={task.done || undefined}
                    >
                      <Icon size={18} aria-hidden="true" />
                    </span>
                    <span className={styles["words"]}>
                      <span className={styles["name"]}>{task.title}</span>
                      <span className={styles["note"]}>
                        {categoryName(task.category)}
                        {task.start === null ? "" : `, ${clock(task.start)}`}
                        {task.done ? "" : ", not done"}
                      </span>
                    </span>
                    <span className={styles["amount"]}>
                      {length(task.focused)}
                      <span className={styles["note"]}>of {length(task.minutes)}</span>
                    </span>
                  </li>
                )
              })}
            </ul>
          </Tabs.Panel>
        ))}
      </Tabs.Root>
      <section aria-labelledby="kinds-title" className={styles["kinds"]}>
        <h2 id="kinds-title" className={styles["heading"]}>
          Where the focus went
        </h2>
        <ul>
          {review.categories.map(({ id, name, focused }) => {
            const Icon = ICONS[id]
            return (
              <li
                key={id}
                data-category={id}
                style={
                  {
                    "--part": focused / Math.max(1, review.categories[0]?.focused ?? 1),
                  } as CSSProperties
                }
              >
                <span className={styles["lamp"]} data-category={id}>
                  <Icon size={18} aria-hidden="true" />
                </span>
                <span>{name}</span>
                <span className={styles["amount"]}>{length(focused)}</span>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}

const Page = () => {
  const tide = useTide()
  const narrow = useMedia("(max-width: 44.9375em)")
  const [view, setView] = useState<"day" | "week">("day")
  const [list, setList] = useState<"waiting" | "agenda">("waiting")
  const ring = useRef<HTMLDivElement>(null)
  const middle = useRef<HTMLDivElement>(null)
  const waiting = useRef<HTMLElement>(null)
  const turn = useTurn(tide)
  const drag = useTaskDrag(
    tide,
    { day: ring, waiting, focus: middle },
    {
      reach: 0,
      scrolls: false,
      startAt: ({ x, y }, minutes) => {
        const box = ring.current?.getBoundingClientRect()
        if (!box) return tide.dayStart
        const minute = minuteFrom(
          tide,
          x - box.left - box.width / 2,
          y - box.top - box.height / 2,
          turn,
        )
        return minute - minutes / 2
      },
    },
  )
  const dragged = tide.byId(drag.draggedId)

  // On a narrow screen the list with the task shows once the placing is over.
  const placed = tide.placement?.via === "keys" ? tide.placement.id : null
  const [before, setBefore] = useState(placed)
  if (placed !== before) {
    setBefore(placed)
    setList(placed === null && tide.byId(before)?.start === null ? "waiting" : "agenda")
  }

  const waitingList = <Waiting tide={tide} drag={drag} zone={waiting} />
  const agenda = (
    <>
      <Agenda tide={tide} />
      <Details tide={tide} />
    </>
  )

  return (
    <Tabs.Root
      className={styles["page"]}
      value={view}
      onValueChange={(value: "day" | "week") => setView(value)}
    >
      <header className={styles["top"]}>
        <h1>
          {weekday(tide.today)} <span>{dayAndMonth(tide.today)}</span>
        </h1>
        <Tabs.List className={styles["views"]} aria-label="View">
          <Tabs.Tab value="day" className={styles["view"]}>
            Day
          </Tabs.Tab>
          <Tabs.Tab value="week" className={styles["view"]}>
            Week
          </Tabs.Tab>
        </Tabs.List>
        <Button className={styles["add"]} onClick={tide.openNew}>
          <IconPlus size={18} aria-hidden="true" />
          Add task
        </Button>
      </header>
      <main className={styles["main"]}>
        <Tabs.Panel value="day" keepMounted className={styles["day"]}>
          {narrow ? null : waitingList}
          <div className={styles["centre"]}>
            <div ref={ring} className={styles["dial"]}>
              <Ring tide={tide} drag={drag} zone={ring} turn={turn} narrow={narrow} />
              <Readout tide={tide} zone={middle} />
            </div>
            <Caption tide={tide} />
          </div>
          {narrow ? (
            <Tabs.Root
              className={styles["lists"]}
              value={list}
              onValueChange={(value: "waiting" | "agenda") => setList(value)}
            >
              <Tabs.List className={styles["views"]} aria-label="Lists">
                <Tabs.Tab value="waiting" className={styles["view"]}>
                  Unscheduled
                </Tabs.Tab>
                <Tabs.Tab value="agenda" className={styles["view"]}>
                  Agenda
                </Tabs.Tab>
              </Tabs.List>
              <Tabs.Panel value="waiting" keepMounted>
                {waitingList}
              </Tabs.Panel>
              <Tabs.Panel value="agenda" keepMounted>
                {agenda}
              </Tabs.Panel>
            </Tabs.Root>
          ) : (
            <div className={styles["right"]}>{agenda}</div>
          )}
        </Tabs.Panel>
        <Tabs.Panel value="week" className={styles["weekPanel"]}>
          <Week tide={tide} />
        </Tabs.Panel>
      </main>
      {dragged === null ? null : (
        <div ref={drag.attachGhost} className={styles["ghost"]} aria-hidden="true">
          <Lamp task={dragged} />
          {dragged.title}
        </div>
      )}
      <TaskDialog
        tide={tide}
        mark={(category) => {
          const Icon = ICONS[category]
          return <Icon size={18} aria-hidden="true" />
        }}
      />
    </Tabs.Root>
  )
}

/** Vision 3, Nocturne: the day as a clock face seen at night. */
export const Nocturne = ({ fonts }: { readonly fonts: string }) => (
  <Stage className={`${styles["root"] ?? ""} ${fonts}`} name="Tide, Nocturne">
    <Page />
  </Stage>
)
