"use client"

import { Popover } from "@base-ui/react/popover"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCalendarPlus,
  IconCalendarWeek,
  IconClockHour4,
  IconCurrentLocation,
  IconInbox,
  IconMinus,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconSquare,
  IconSquareCheckFilled,
  IconStopwatch,
} from "@tabler/icons-react"
import { type ReactNode, useEffect, useRef, useState } from "react"

import { actionsFor, changeView } from "../../lib/actions"
import { type Dragging, useDrag, useShift } from "../../lib/drag"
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
  DAY_END,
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

import styles from "./vision.module.css"

const SETTLE = { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" }
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, index) => index)
const DAY = DAY_END - DAY_START

const share = (minutes: number) => `${(minutes / DAY) * 100}%`
const slot = (start: number, minutes: number) => ({
  top: share(start - DAY_START),
  height: share(minutes),
})

export const Vision = () => (
  <VisionRoot className={styles.root ?? ""}>{(now) => <Grid now={now} />}</VisionRoot>
)

const Mark = ({ category }: { readonly category: CategoryId }) => (
  <span className={styles.mark} data-category={category} aria-hidden="true" />
)

const Kind = ({ category }: { readonly category: CategoryId }) => (
  <span className={styles.kind}>
    <Mark category={category} />
    {categoryName(category)}
  </span>
)

type Column = "inbox" | "day" | "focus"

const Grid = ({ now }: { readonly now: number }) => {
  const planner = usePlanner(now)
  const placing = usePlacing(planner)
  const [view, setView] = useView(["day", "week"], "day")
  const [column, setColumn] = useState<Column>("day")
  const [editing, setEditing] = useState<Editing | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const isNarrow = useMedia("(max-width: 719px)")
  const lane = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const inbox = useRef<HTMLElement>(null)

  const { dragging, ghostRef, lift } = useDrag({
    settle: SETTLE,
    scroller: () => scroller.current,
    onLift: (_, from) => {
      if (isNarrow && from === "list") setColumn("day")
    },
    resolve: (id, point, grab, from) => {
      const task = planner.find(id)
      const day = lane.current?.getBoundingClientRect()
      const frame = scroller.current?.getBoundingClientRect()
      const list = inbox.current?.getBoundingClientRect()
      if (task === undefined || day === undefined || frame === undefined) return null
      const { x, y } = point
      if (x >= frame.left && x <= frame.right && y >= frame.top - 24 && y <= frame.bottom + 24) {
        const top = y - (from === "slot" ? grab.y : 10)
        const wanted = DAY_START + ((top - day.top) / day.height) * DAY
        return { kind: "slot", ...landing(planner.tasks, task, wanted) }
      }
      const isInbox =
        list !== undefined && x >= list.left && x <= list.right && y >= list.top && y <= list.bottom
      return isInbox ? { kind: "list" } : null
    },
    onDrop: (id, target) => {
      if (target.kind === "list") planner.unschedule(id)
      else if (target.valid) planner.schedule(id, target.start)
      else planner.refuse(id, target.start)
    },
  })

  const isPlacing = placing.current !== null
  if (isPlacing && isNarrow && column !== "day") setColumn("day")

  const showNow = (behavior: ScrollBehavior) => {
    const day = lane.current
    const frame = scroller.current
    if (day === null || frame === null) return
    const at = (Math.max(DAY_START, planner.minute) - DAY_START) / DAY
    frame.scrollTo({ top: at * day.offsetHeight - frame.clientHeight * 0.3, behavior })
  }
  const first = useRef(showNow)
  useEffect(() => {
    if (view === "day" && (!isNarrow || column === "day")) first.current("instant")
  }, [view, isNarrow, column])

  const heldTask = dragging === null ? undefined : planner.find(dragging.id)
  const subject =
    planner.active ??
    planner.tasks.find((task) => task.id === chosen && !task.done) ??
    planner.upNext

  const date = new Date(now)
  const week = weekOf(now, planner.tasks)
  const weekStart = week.days[0]?.date ?? date
  const parts = {
    planner,
    placing,
    onEdit: (task: Task) => setEditing({ kind: "edit", task }),
    onChoose: setChosen,
    lift,
    dragging,
  }

  return (
    <main className={styles.page} data-view={view} data-column={column}>
      <header className={styles.header}>
        <h1 className={styles.date}>
          {view === "day" ? (
            <>
              <span>{date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric" })}</span>
              <span>{date.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</span>
            </>
          ) : (
            <>
              <span>
                {weekStart.getDate()}–{date.getDate()}{" "}
                {date.toLocaleDateString("en-GB", { month: "long" })}
              </span>
              <span>The past seven days</span>
            </>
          )}
        </h1>
        <div className={styles.controls}>
          <ToggleGroup
            className={styles.switch}
            aria-label="View"
            value={[view]}
            onValueChange={([next]) => {
              if (next === "day" || next === "week") changeView(() => setView(next))
            }}
          >
            <Toggle value="day">
              <IconClockHour4 aria-hidden="true" size={18} stroke={1.5} />
              Day
            </Toggle>
            <Toggle value="week">
              <IconCalendarWeek aria-hidden="true" size={18} stroke={1.5} />
              Week
            </Toggle>
          </ToggleGroup>
          <button
            type="button"
            className={styles.add}
            data-add=""
            onClick={() => setEditing({ kind: "new" })}
          >
            <IconPlus aria-hidden="true" size={18} stroke={1.5} />
            Add task
          </button>
        </div>
      </header>

      {view === "week" ? (
        <WeekView week={week} />
      ) : (
        <div className={styles.columns}>
          <section
            ref={inbox}
            className={styles.inbox}
            aria-labelledby="inbox-title"
            data-over={dragging?.target?.kind === "list" ? "" : undefined}
          >
            <header className={styles.head}>
              <h2 id="inbox-title">Inbox</h2>
              <span className={styles.count}>{planner.waiting.length} waiting</span>
            </header>
            <Inbox {...parts} />
          </section>

          <section className={styles.day} aria-labelledby="day-title">
            <header className={styles.head}>
              <h2 id="day-title">Day</h2>
              <button type="button" className={styles.now} onClick={() => showNow("smooth")}>
                <IconCurrentLocation aria-hidden="true" size={16} stroke={1.5} />
                Now
              </button>
            </header>
            <div ref={scroller} className={styles.scroller}>
              <div className={styles.timeline}>
                <div className={styles.hours} aria-hidden="true">
                  {HOURS.map((hour) => (
                    <span
                      key={hour}
                      style={{ top: share(hour * 60) }}
                      data-hidden={
                        Math.abs(DAY_START + hour * 60 - planner.minute) < 10 ? "" : undefined
                      }
                    >
                      {clockTime(DAY_START + hour * 60)}
                    </span>
                  ))}
                </div>
                {/* A press on the timeline is a shortcut; the slider in it takes the keyboard. */}
                <div
                  ref={lane}
                  className={styles.lane}
                  data-placing={isPlacing ? "" : undefined}
                  onPointerUp={(event) => {
                    const task = placing.current?.task
                    if (task === undefined || event.button !== 0) return
                    const box = event.currentTarget.getBoundingClientRect()
                    const wanted = DAY_START + ((event.clientY - 10 - box.top) / box.height) * DAY
                    const { start, valid } = landing(planner.tasks, task, wanted)
                    if (valid) placing.put(start)
                    else planner.refuse(task.id, start)
                  }}
                >
                  <ol className={styles.blocks}>
                    {planner.scheduled.map((task) => (
                      <Block key={task.id} task={task} {...parts} />
                    ))}
                  </ol>
                  {dragging?.target?.kind === "slot" && heldTask !== undefined && (
                    <div
                      className={styles.outline}
                      data-clash={dragging.target.valid ? undefined : ""}
                      style={slot(dragging.target.start, heldTask.minutes)}
                    >
                      {dragging.target.valid
                        ? timeSpan(dragging.target.start, heldTask.minutes)
                        : `No room for ${duration(heldTask.minutes)} here`}
                    </div>
                  )}
                  {placing.current !== null && (
                    <PlaceSlider
                      placing={placing}
                      className={styles.outline}
                      style={slot(placing.current.start, placing.current.task.minutes)}
                    />
                  )}
                </div>
                {planner.minute >= DAY_START && (
                  <div
                    className={styles.present}
                    data-running={planner.running ? "" : undefined}
                    style={{ top: share(planner.minute - DAY_START) }}
                  >
                    <span>
                      <Hidden>Now </Hidden>
                      {clockTime(planner.minute)}
                    </span>
                  </div>
                )}
              </div>
            </div>
            {placing.current !== null && <PlacingBar placing={placing} />}
          </section>

          <FocusPanel planner={planner} task={subject} />
        </div>
      )}

      {view === "day" && (
        <ToggleGroup
          className={styles.tabs}
          aria-label="Column"
          value={[column]}
          onValueChange={([next]) => {
            if (next === "inbox" || next === "day" || next === "focus")
              changeView(() => setColumn(next))
          }}
        >
          <Toggle value="inbox">
            <IconInbox aria-hidden="true" size={20} stroke={1.5} />
            Inbox {planner.waiting.length}
          </Toggle>
          <Toggle value="day" data-home="">
            <IconClockHour4 aria-hidden="true" size={20} stroke={1.5} />
            Day
          </Toggle>
          <Toggle value="focus" data-running={planner.running ? "" : undefined}>
            <IconStopwatch aria-hidden="true" size={20} stroke={1.5} />
            Focus
            {planner.active !== null && (
              <span className={styles.tabTime}>{countdown(remainingSeconds(planner.active))}</span>
            )}
          </Toggle>
        </ToggleGroup>
      )}

      {dragging !== null && heldTask !== undefined && (
        <div
          ref={ghostRef}
          className={styles.ghost}
          style={{ width: Math.min(280, dragging.width) }}
          aria-hidden="true"
        >
          <span>{heldTask.title}</span>
          <span>{duration(heldTask.minutes)}</span>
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

interface ItemProps {
  readonly planner: Planner
  readonly placing: Placing
  readonly onEdit: (task: Task) => void
  readonly onChoose: (id: string) => void
  readonly lift: ReturnType<typeof useDrag>["lift"]
  readonly dragging: Dragging | null
}

const DoneButton = ({ task, planner }: { readonly task: Task; readonly planner: Planner }) => (
  <IconButton
    label={task.done ? `Reopen ${task.title}` : `Mark ${task.title} done`}
    className={styles.check}
    onClick={() => planner.toggleDone(task.id)}
  >
    {task.done ? (
      <IconSquareCheckFilled aria-hidden="true" size={18} />
    ) : (
      <IconSquare aria-hidden="true" size={18} stroke={1.5} />
    )}
  </IconButton>
)

const Inbox = (props: ItemProps) => {
  const { planner, placing, dragging, lift } = props
  const list = useShift(SETTLE)
  if (planner.waiting.length === 0)
    return (
      <p className={styles.empty}>
        Everything has a time. Add a task, or drag one here to let it wait.
      </p>
    )
  return (
    <ul ref={list} className={styles.rows}>
      {planner.waiting.map((task) => (
        <li
          key={task.id}
          data-settle={task.id}
          data-held={dragging?.id === task.id ? "" : undefined}
          data-done={task.done ? "" : undefined}
        >
          <DoneButton task={task} planner={planner} />
          <TaskMenu {...props} task={task}>
            <Popover.Trigger
              className={styles.row}
              data-task={task.id}
              onPointerDown={lift(task.id, "list")}
            >
              <span className={styles.name}>{task.title}</span>
              <span className={styles.meta}>
                <Kind category={task.category} />
                <span>{duration(task.minutes)}</span>
              </span>
            </Popover.Trigger>
          </TaskMenu>
          <IconButton
            label={`Place ${task.title} on the day`}
            className={styles.tool}
            disabled={task.done}
            onClick={() => placing.begin(task.id)}
          >
            <IconCalendarPlus aria-hidden="true" size={18} stroke={1.5} />
          </IconButton>
        </li>
      ))}
    </ul>
  )
}

const Block = ({ task, ...props }: ItemProps & { readonly task: ScheduledTask }) => {
  const { planner, lift, dragging } = props
  const isActive = planner.active?.id === task.id
  return (
    <li
      className={styles.block}
      style={slot(task.start, task.minutes)}
      data-settle={task.id}
      data-active={isActive ? "" : undefined}
      data-short={task.minutes === STEP ? "" : undefined}
      data-done={task.done ? "" : undefined}
      data-held={dragging?.id === task.id ? "" : undefined}
    >
      <span
        className={styles.band}
        style={{ transform: `scaleY(${progressOf(task)})` }}
        aria-hidden="true"
      />
      <DoneButton task={task} planner={planner} />
      <TaskMenu {...props} task={task}>
        <Popover.Trigger
          className={styles.slot}
          data-task={task.id}
          onPointerDown={lift(task.id, "slot")}
        >
          <span className={styles.name}>{task.title}</span>
          <span className={styles.meta}>
            <span className={styles.hour}>{timeSpan(task.start, task.minutes)}</span>
            <Kind category={task.category} />
          </span>
          {isActive && (
            <span className={styles.left}>
              {countdown(remainingSeconds(task))}
              <Hidden> {remainingSeconds(task) < 0 ? "over" : "left"}</Hidden>
            </span>
          )}
        </Popover.Trigger>
      </TaskMenu>
    </li>
  )
}

/** The actions of a task, opened beside it. */
const TaskMenu = ({
  task,
  planner,
  placing,
  onEdit,
  onChoose,
  children,
}: ItemProps & { readonly task: Task; readonly children: ReactNode }) => {
  const host = usePortal()
  const [open, setOpen] = useState(false)
  const leaves = useRef(false)
  const actions = actionsFor({ task, planner, placing, place: "Place", back: "To inbox", onEdit })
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
        <Popover.Positioner className={styles.over} sideOffset={6} align="start" alignOffset={24}>
          <Popover.Popup className={styles.menu} finalFocus={() => !leaves.current}>
            <Popover.Title className={styles.menuTitle}>{task.title}</Popover.Title>
            <p className={styles.menuTime}>
              {task.start === null ? "Waiting" : timeSpan(task.start, task.minutes)},{" "}
              {duration(task.minutes)}
            </p>
            <div className={styles.menuActions}>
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
                  <Icon aria-hidden="true" size={18} stroke={1.5} />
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
    <fieldset className={styles.bar} aria-label={`Place ${task.title}`}>
      <span className={styles.barText}>
        <span>{task.title}</span>
        <span className={styles.hour}>{timeSpan(start, task.minutes)}</span>
      </span>
      <IconButton label="Earlier" onClick={() => placing.move(-1)}>
        <IconMinus aria-hidden="true" size={18} stroke={1.5} />
      </IconButton>
      <IconButton label="Later" onClick={() => placing.move(1)}>
        <IconPlus aria-hidden="true" size={18} stroke={1.5} />
      </IconButton>
      <button type="button" onClick={placing.cancel}>
        Cancel
      </button>
      <button type="button" className={styles.primary} onClick={placing.confirm}>
        Place
      </button>
    </fieldset>
  )
}

const FocusPanel = ({
  planner,
  task,
}: {
  readonly planner: Planner
  readonly task: Task | null
}) => {
  const { active, running, totals } = planner
  const seconds = task === null ? 0 : remainingSeconds(task)
  const state =
    active === null ? "Ready" : running ? (seconds < 0 ? "Over the plan" : "Remaining") : "Paused"
  return (
    <section className={styles.focus} aria-labelledby="focus-title">
      <header className={styles.head}>
        <h2 id="focus-title">Focus</h2>
        <span className={styles.count}>{task === null ? "" : state}</span>
      </header>
      {task === null ? (
        <p className={styles.empty}>Every task is done. Add one to start the timer again.</p>
      ) : (
        <>
          <p
            className={styles.numerals}
            role="timer"
            aria-label={`${state}: ${spokenDuration(Math.abs(seconds) / 60)}`}
          >
            {countdown(seconds)}
          </p>
          <div className={styles.rail} data-running={active === null ? undefined : ""}>
            <span style={{ transform: `scaleX(${progressOf(task)})` }} />
          </div>
          <h3 className={styles.subject}>{task.title}</h3>
          <div className={styles.run}>
            {running ? (
              <button
                type="button"
                className={styles.primary}
                data-start=""
                onClick={planner.pause}
              >
                <IconPlayerPause aria-hidden="true" size={18} stroke={1.5} />
                Pause
              </button>
            ) : (
              <button
                type="button"
                className={styles.primary}
                data-start=""
                onClick={() => planner.start(task.id)}
              >
                <IconPlayerPlay aria-hidden="true" size={18} stroke={1.5} />
                {active === null ? "Start focus" : "Resume"}
              </button>
            )}
            <button
              type="button"
              disabled={active === null}
              onClick={() => {
                planner.stop()
                focusSoon("[data-start]")
              }}
            >
              <IconPlayerStop aria-hidden="true" size={18} stroke={1.5} />
              Stop
            </button>
          </div>
          <dl className={styles.facts}>
            <div>
              <dt>Slot</dt>
              <dd className={styles.hour}>
                {task.start === null ? "Waiting" : timeSpan(task.start, task.minutes)}
              </dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>
                {duration(Math.floor(task.focused / 60))} of {duration(task.minutes)}
              </dd>
            </div>
            <div>
              <dt>Ends</dt>
              <dd className={styles.hour}>
                {seconds > 0 ? clockTime((planner.minute + seconds / 60) % 1440) : "Now"}
              </dd>
            </div>
          </dl>
        </>
      )}
      <h3 className={styles.sub}>Today</h3>
      <dl className={styles.facts}>
        <div>
          <dt>Planned</dt>
          <dd>{duration(totals.planned)}</dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>{duration(Math.floor(totals.focused))}</dd>
        </div>
        <div>
          <dt>Done</dt>
          <dd>
            {totals.done} of {totals.count}
          </dd>
        </div>
      </dl>
    </section>
  )
}

const WeekView = ({ week }: { readonly week: Week }) => {
  const longest = Math.max(...week.days.map((day) => Math.max(day.planned, day.focused)), 1)
  const top = week.categories[0]?.focused ?? 1
  return (
    <div className={styles.week}>
      <section aria-labelledby="week-title">
        <header className={styles.head}>
          <h2 id="week-title">Week</h2>
          <span className={styles.count}>
            <span className={styles.legend} data-kind="focused" aria-hidden="true" /> Focused
            <span className={styles.legend} data-kind="planned" aria-hidden="true" /> Planned
          </span>
        </header>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Focused</th>
              <th scope="col">Planned</th>
              <th scope="col">Done</th>
              <th scope="col">Share</th>
              <th aria-hidden="true" />
            </tr>
          </thead>
          <tbody>
            {week.days.map((day, index) => (
              <tr key={day.key}>
                <th scope="row">
                  {day.isToday ? "Today" : day.short} <span>{day.date.getDate()}</span>
                </th>
                <td>{duration(day.focused)}</td>
                <td>{duration(day.planned)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
                <td>{Math.round(day.share * 100)}%</td>
                <td aria-hidden="true">
                  <span className={styles.bars} style={{ animationDelay: `${index * 30}ms` }}>
                    <span style={{ width: `${(day.planned / longest) * 100}%` }} />
                    <span style={{ width: `${(day.focused / longest) * 100}%` }} />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{duration(week.focused)}</td>
              <td>{duration(week.planned)}</td>
              <td>
                {week.done}/{week.total}
              </td>
              <td>{Math.round((week.focused / week.planned) * 100)}%</td>
              <td aria-hidden="true" />
            </tr>
          </tfoot>
        </table>
      </section>
      <section aria-labelledby="kinds-title">
        <header className={styles.head}>
          <h2 id="kinds-title">Where the focus went</h2>
        </header>
        <ul className={styles.kinds}>
          {week.categories.map(({ id, focused }) => (
            <li key={id}>
              <Kind category={id} />
              <span>{duration(focused)}</span>
              <span className={styles.thin} aria-hidden="true">
                <span
                  data-category={id}
                  style={{ transform: `scaleX(${top === 0 ? 0 : focused / top})` }}
                />
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
