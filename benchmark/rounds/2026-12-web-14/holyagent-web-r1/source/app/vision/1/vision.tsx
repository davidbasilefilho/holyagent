"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconArrowBackUp,
  IconCalendarPlus,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconClock,
  IconClockPlay,
  IconColumns3,
  IconInbox,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconTable,
  IconTimeline,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import {
  type ComponentType,
  type MouseEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { Countdown, FastClock, Hidden, PlacingBar } from "../../tide/controls"
import { TODAY, WEEK, WEEK_LABEL } from "../../tide/data"
import { beginDrag, type DragSurface, type Hold, moveGhost } from "../../tide/drag"
import {
  atPercent,
  type CategoryId,
  categoryName,
  clashWith,
  clock,
  DAY_END,
  DAY_START,
  dayShare,
  dayTotals,
  duration,
  HOURS,
  hoursMinutes,
  isScheduled,
  lengthPercent,
  percent,
  remaining,
  type ScheduledTask,
  scheduled,
  span,
  type Task,
  totals,
  waiting,
  weekByCategory,
  weekTotals,
} from "../../tide/model"
import { type Feel, jumpTo, reveal, useArrival, useListFlip } from "../../tide/motion"
import {
  Tip,
  TideShell,
  useFocus,
  useLifted,
  useMinute,
  useSelected,
  useTaskActions,
  useTide,
  useTideStore,
} from "../../tide/tide"

import s from "./vision.module.css"

const FEEL: Feel = { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" }
const NARROW = "(max-width: 719px)"

type Panel = "inbox" | "day" | "focus" | "week"

function Mark({ category }: { readonly category: CategoryId }) {
  return <span className={s.mark} data-category={category} aria-hidden="true" />
}

const mark = (category: CategoryId) => <Mark category={category} />

/** A task's actions, all of them in one place: the focus column, or the strip on a phone. */
function TaskActions({
  task,
  plan,
  compact = false,
}: {
  readonly task: Task
  readonly plan: (id: string) => void
  readonly compact?: boolean
}) {
  const actions = useTaskActions()
  const planned = isScheduled(task)
  const list = [
    {
      label: task.done ? "Reopen" : "Done",
      icon: IconCheck,
      run: () => actions.complete(task),
      show: true,
    },
    {
      label: planned ? "Move" : "Plan",
      icon: IconCalendarPlus,
      run: () => plan(task.id),
      show: true,
    },
    {
      label: "To inbox",
      icon: IconArrowBackUp,
      run: () => actions.shelve(task.id),
      show: planned,
    },
    { label: "Edit", icon: IconPencil, run: () => actions.edit(task.id), show: true },
    { label: "Remove", icon: IconTrash, run: () => actions.remove(task.id), show: true },
  ]
  return (
    <div className={compact ? s.compactActions : s.actions}>
      {list
        .filter((action) => action.show)
        .map(({ label, icon: Icon, run }) =>
          compact ? (
            <Tip key={label} label={label}>
              <button type="button" className={s.iconButton} aria-label={label} onClick={run}>
                <Icon size={20} stroke={1.5} aria-hidden="true" />
              </button>
            </Tip>
          ) : (
            <button key={label} type="button" className={s.action} onClick={run}>
              <Icon size={18} stroke={1.5} aria-hidden="true" />
              {label}
            </button>
          ),
        )}
    </div>
  )
}

function InboxRow({
  task,
  surface,
  plan,
}: {
  readonly task: Task
  readonly surface: DragSurface
  readonly plan: (id: string) => void
}) {
  const tide = useTideStore()
  const actions = useTaskActions()
  const ref = useRef<HTMLLIElement>(null)
  const selected = useTide((state) => state.selected === task.id)
  const lifted = useLifted(task.id)
  useArrival(ref, task.id, null, FEEL)
  return (
    <li
      ref={ref}
      className={s.row}
      data-flip={task.id}
      data-task={task.id}
      data-lifted={lifted ? "" : undefined}
      data-done={task.done ? "" : undefined}
      onPointerDown={(event) => beginDrag(event, task.id, tide, surface)}
    >
      <button
        type="button"
        className={s.rowMain}
        data-task-button={task.id}
        aria-pressed={selected}
        onClick={() => tide.select(task.id)}
      >
        <Mark category={task.category} />
        <span className={s.name}>{task.title}</span>
        <span className={s.meta}>
          {categoryName(task.category)}, {duration(task.minutes)}
          {task.done ? ", done" : ""}
        </span>
      </button>
      <Tip label="Plan on the timeline">
        <button
          type="button"
          className={s.iconButton}
          data-no-drag=""
          aria-label={`Plan ${task.title} on the timeline`}
          onClick={() => plan(task.id)}
        >
          <IconCalendarPlus size={20} stroke={1.5} aria-hidden="true" />
        </button>
      </Tip>
      <Tip label="Start focus now">
        <button
          type="button"
          className={s.iconButton}
          data-no-drag=""
          aria-label={`Start focus on ${task.title} now`}
          onClick={() => actions.toggleFocus(task.id)}
        >
          <IconPlayerPlay size={20} stroke={1.5} aria-hidden="true" />
        </button>
      </Tip>
    </li>
  )
}

function Inbox({
  surface,
  plan,
}: {
  readonly surface: DragSurface
  readonly plan: (id: string) => void
}) {
  const tide = useTideStore()
  const tasks = waiting(useTide((state) => state.tasks))
  const over = useTide((state) => state.placing?.shelf === true)
  const listRef = useRef<HTMLUListElement>(null)
  useListFlip(listRef, tasks.map((task) => task.id).join(), FEEL)
  return (
    <section className={s.column} data-column="inbox" aria-labelledby="inbox-title" data-shelf="">
      <div className={s.columnHead}>
        <h2 id="inbox-title">Inbox</h2>
        <button type="button" className={s.quietButton} onClick={() => tide.openEditor(null)}>
          <IconPlus size={18} stroke={1.5} aria-hidden="true" />
          Add task
        </button>
      </div>
      <div className={s.scroll} data-over={over ? "" : undefined}>
        {tasks.length === 0 ? (
          <p className={s.empty}>Everything is planned. Add a task, or drag one back here.</p>
        ) : (
          <ul ref={listRef} className={s.rows}>
            {tasks.map((task) => (
              <InboxRow key={task.id} task={task} surface={surface} plan={plan} />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

function Block({ task, surface }: { readonly task: ScheduledTask; readonly surface: DragSurface }) {
  const tide = useTideStore()
  const ref = useRef<HTMLLIElement>(null)
  const selected = useTide((state) => state.selected === task.id)
  const lifted = useLifted(task.id)
  const running = useTide((state) => state.timer?.taskId === task.id && state.timer.running)
  const left = useTide((state) => Math.ceil(remaining(task, state.focus[task.id] ?? 0) / 60))
  const begun = useTide((state) => (state.focus[task.id] ?? 0) > 0)
  useArrival(ref, task.id, task.start, FEEL)
  const status = task.done
    ? "Done"
    : begun
      ? left >= 0
        ? `${duration(left)} left`
        : `${duration(-left)} over`
      : duration(task.minutes)
  return (
    <li
      ref={ref}
      className={s.slot}
      style={{ top: atPercent(task.start), height: lengthPercent(task.minutes) }}
      data-task={task.id}
      data-lifted={lifted ? "" : undefined}
    >
      <button
        type="button"
        className={s.block}
        data-task-button={task.id}
        data-size={task.minutes < 30 ? "line" : task.minutes < 45 ? "small" : "full"}
        data-running={running ? "" : undefined}
        data-done={task.done ? "" : undefined}
        aria-pressed={selected}
        onPointerDown={(event) => beginDrag(event, task.id, tide, surface)}
        onClick={() => tide.select(task.id)}
      >
        <Mark category={task.category} />
        <span className={s.name}>{task.title}</span>
        <span className={s.when}>
          {clock(task.start)}
          <span className={s.end}> to {clock(task.start + task.minutes)}</span>
        </span>
        <span className={s.meta}>
          <Hidden>, </Hidden>
          {categoryName(task.category)}, {status}
        </span>
      </button>
    </li>
  )
}

/** The stretches of focus along the clock; the running one lengthens down to the present. */
function Sessions() {
  const sessions = useTide((state) => state.sessions)
  const now = useTide((state) => (state.timer?.running === true ? state.now : 0))
  return (
    <div className={s.sessions} aria-hidden="true">
      {sessions.map((session) => {
        const from = session.from / 60
        const to = (session.to ?? now) / 60
        return (
          <span
            key={`${session.taskId}-${session.from}`}
            className={s.session}
            data-running={session.to === null ? "" : undefined}
            style={{ top: atPercent(from), height: lengthPercent(to - from) }}
          />
        )
      })}
    </div>
  )
}

function NowLine() {
  const minute = useMinute()
  return (
    <div className={s.now} style={{ top: atPercent(minute) }}>
      <span>
        <Hidden>Now </Hidden>
        {clock(minute)}
      </span>
    </div>
  )
}

/** The dashed outline of the place a task would take. */
function Preview() {
  const placing = useTide((state) => state.placing)
  const tasks = useTide((state) => state.tasks)
  const task = tasks.find((other) => other.id === placing?.id)
  if (task === undefined || placing === null || placing.start === null) return null
  const clash = clashWith(tasks, task.id, placing.start, task.minutes)
  return (
    <div
      className={s.preview}
      aria-hidden="true"
      data-clash={clash === undefined ? undefined : ""}
      data-size={task.minutes < 30 ? "line" : "full"}
      style={{ top: atPercent(placing.start), height: lengthPercent(task.minutes) }}
    >
      <span>
        {span(placing.start, task.minutes)}
        {clash === undefined ? "" : `, overlaps ${clash.title}`}
      </span>
    </div>
  )
}

function Timeline({
  surface,
  scrollRef,
  trackRef,
  onCancel,
}: {
  readonly surface: DragSurface
  readonly scrollRef: React.RefObject<HTMLDivElement | null>
  readonly trackRef: React.RefObject<HTMLDivElement | null>
  readonly onCancel: () => void
}) {
  const tide = useTideStore()
  const tasks = scheduled(useTide((state) => state.tasks))
  const placing = useTide((state) => state.placing)
  const length = useTide(
    (state) => state.tasks.find((task) => task.id === state.placing?.id)?.minutes ?? 0,
  )
  const start = placing?.by === "keys" ? placing.start : null

  useLayoutEffect(() => {
    jumpTo(scrollRef.current, dayShare(tide.get().now / 60), "instant")
  }, [scrollRef, tide])
  useEffect(() => {
    if (start !== null) reveal(scrollRef.current, dayShare(start), dayShare(start + length))
  }, [scrollRef, start, length])

  const pick = (event: MouseEvent<HTMLDivElement>) => {
    const track = trackRef.current
    if (placing?.by !== "keys" || track === null) return
    const box = track.getBoundingClientRect()
    const raw = DAY_START + ((event.clientY - box.top) / box.height) * (DAY_END - DAY_START)
    tide.movePlacing(raw - length / 2)
  }

  return (
    <section className={s.column} data-column="day" aria-labelledby="day-title">
      <div className={s.columnHead}>
        <h2 id="day-title">Timeline</h2>
        <button
          type="button"
          className={s.quietButton}
          onClick={() => jumpTo(scrollRef.current, dayShare(tide.get().now / 60), "smooth")}
        >
          <IconClock size={18} stroke={1.5} aria-hidden="true" />
          Go to now
        </button>
      </div>
      <div ref={scrollRef} className={s.scroll} data-timeline="">
        {/* Pressing the day while placing is a shortcut; the bar below does the same with keys. */}
        {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
        <div ref={trackRef} className={s.track} onClick={pick}>
          {HOURS.map((hour) => (
            <div key={hour} className={s.hour} aria-hidden="true">
              <span>{clock(hour * 60)}</span>
            </div>
          ))}
          <Sessions />
          <ol className={s.blocks}>
            {tasks.map((task) => (
              <Block key={task.id} task={task} surface={surface} />
            ))}
          </ol>
          <Preview />
          <NowLine />
        </div>
      </div>
      <PlacingBar
        className={s.placing}
        onCancel={onCancel}
        earlier={<IconChevronUp size={20} aria-hidden="true" />}
        later={<IconChevronDown size={20} aria-hidden="true" />}
      />
    </section>
  )
}

function FocusColumn({ plan }: { readonly plan: (id: string) => void }) {
  const actions = useTaskActions()
  const { task, status, focused, left, ratio } = useFocus()
  const selected = useSelected()
  const tasks = useTide((state) => state.tasks)
  const day = totals(
    tasks,
    useTide((state) => state.focus),
  )
  const other = selected !== undefined && selected.id !== task?.id ? selected : undefined
  const about = other ?? task
  return (
    <section className={s.column} data-column="focus" aria-labelledby="focus-title">
      <div className={s.columnHead}>
        <h2 id="focus-title">Focus</h2>
        <p className={s.state} data-running={status === "running" ? "" : undefined}>
          {status === "running" ? "Running" : status === "paused" ? "Paused" : "Not running"}
        </p>
      </div>
      <div className={s.scroll}>
        <Countdown seconds={left} className={s.timer} />
        <div className={s.progress} data-running={status === "running" ? "" : undefined}>
          <span style={{ transform: `scaleX(${ratio})` }} />
        </div>
        {task === undefined ? (
          <p className={s.empty}>Choose a task to focus on.</p>
        ) : (
          <>
            <p className={s.current}>{task.title}</p>
            <p className={s.meta}>
              {task.start === null
                ? `Not planned yet, ${duration(task.minutes)}`
                : span(task.start, task.minutes)}
              , {duration(focused / 60)} focused
            </p>
            <div className={s.controls}>
              <button
                type="button"
                className={s.primary}
                data-start=""
                onClick={() => actions.toggleFocus(task.id)}
              >
                {status === "running" ? (
                  <IconPlayerPause size={20} stroke={1.75} aria-hidden="true" />
                ) : (
                  <IconPlayerPlay size={20} stroke={1.75} aria-hidden="true" />
                )}
                {status === "running" ? "Pause" : status === "paused" ? "Resume" : "Start focus"}
              </button>
              {status === "idle" ? null : (
                <button type="button" className={s.outline} onClick={actions.stop}>
                  <IconPlayerStop size={20} stroke={1.75} aria-hidden="true" />
                  Stop
                </button>
              )}
            </div>
          </>
        )}
        {about === undefined ? null : (
          <div className={s.group}>
            {other === undefined ? null : (
              <>
                <h3>Selected</h3>
                <p className={s.other}>
                  <Mark category={other.category} />
                  {other.title}
                </p>
                <button
                  type="button"
                  className={s.outline}
                  onClick={() => actions.toggleFocus(other.id)}
                >
                  <IconPlayerPlay size={20} stroke={1.75} aria-hidden="true" />
                  Focus on this instead
                </button>
              </>
            )}
            <TaskActions task={about} plan={plan} />
          </div>
        )}
        <dl className={s.totals}>
          <div>
            <dt>Planned today</dt>
            <dd>{duration(day.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{duration(day.focused)}</dd>
          </div>
          <div>
            <dt>Tasks done</dt>
            <dd>
              {day.done} of {day.count}
            </dd>
          </div>
        </dl>
        <FastClock className={s.focusClock} />
      </div>
    </section>
  )
}

/** On a phone, the selected task and its actions stay in reach under the inbox and the day. */
function Strip({ plan }: { readonly plan: (id: string) => void }) {
  const actions = useTaskActions()
  const task = useSelected()
  const placing = useTide((state) => state.placing?.by === "keys")
  const running = useTide((state) => state.timer?.taskId === state.selected && state.timer?.running)
  if (task === undefined || placing) return null
  return (
    <section className={s.strip} aria-label="Selected task">
      <p className={s.other}>
        <Mark category={task.category} />
        <span className={s.name}>{task.title}</span>
      </p>
      <div className={s.stripRow}>
        <button type="button" className={s.primary} onClick={() => actions.toggleFocus(task.id)}>
          {running === true ? (
            <IconPlayerPause size={20} stroke={1.75} aria-hidden="true" />
          ) : (
            <IconPlayerPlay size={20} stroke={1.75} aria-hidden="true" />
          )}
          {running === true ? "Pause" : "Focus"}
        </button>
        <TaskActions task={task} plan={plan} compact />
      </div>
    </section>
  )
}

function Week() {
  const week = weekTotals(WEEK)
  const longest = Math.max(...WEEK.map((day) => dayTotals(day).planned))
  const categories = weekByCategory(WEEK)
  return (
    // The keyboard has to reach the week to scroll it on a small screen.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <section className={s.week} tabIndex={0} aria-label="Last week">
      <section aria-labelledby="week-title">
        <div className={s.columnHead}>
          <h2 id="week-title">Day by day</h2>
          <p className={s.key}>
            <span className={s.keyFocused} aria-hidden="true" /> Focused
            <span className={s.keyPlanned} aria-hidden="true" /> Planned
          </p>
        </div>
        <table className={s.table}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">
                <Hidden>Share of the plan focused</Hidden>
              </th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {WEEK.map((day, index) => {
              const sum = dayTotals(day)
              return (
                <tr key={day.name}>
                  <th scope="row">
                    <span className={s.long}>{day.name}</span>
                    <span className={s.short} aria-hidden="true">
                      {day.short}
                    </span>
                  </th>
                  <td>
                    <span className={s.bar} style={{ "--delay": `${index * 30}ms` }}>
                      <span
                        className={s.barPlanned}
                        style={{ width: `${percent(sum.planned, longest)}%` }}
                      />
                      <span
                        className={s.barFocused}
                        style={{ width: `${percent(sum.focused, longest)}%` }}
                      />
                    </span>
                    <Hidden>{percent(sum.focused, sum.planned)}%</Hidden>
                  </td>
                  <td>{hoursMinutes(sum.planned)}</td>
                  <td>{hoursMinutes(sum.focused)}</td>
                  <td>
                    {sum.done} of {sum.count}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{percent(week.focused, week.planned)}% of the plan</td>
              <td>{hoursMinutes(week.planned)}</td>
              <td>{hoursMinutes(week.focused)}</td>
              <td>
                {week.done} of {week.count}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section aria-labelledby="where-title">
        <div className={s.columnHead}>
          <h2 id="where-title">Where the focus went</h2>
        </div>
        <ul className={s.where}>
          {categories.map((category) => (
            <li key={category.id}>
              <Mark category={category.id} />
              <span>{category.name}</span>
              <span className={s.figure}>{hoursMinutes(category.focused)}</span>
              <span className={s.figure}>{percent(category.focused, week.focused)}%</span>
            </li>
          ))}
        </ul>
      </section>
    </section>
  )
}

/** The copy of a task that the pointer carries. */
function Ghost() {
  const placing = useTide((state) => state.placing)
  const task = useTide((state) => state.tasks.find((other) => other.id === state.placing?.id))
  useLayoutEffect(() => moveGhost())
  if (task === undefined || placing?.by !== "pointer") return null
  return (
    <div className={s.ghost} data-ghost="" aria-hidden="true">
      <Mark category={task.category} />
      <span className={s.name}>{task.title}</span>
      <span className={s.meta}>{duration(task.minutes)}</span>
    </div>
  )
}

const TABS: ReadonlyArray<{
  readonly id: Panel
  readonly label: string
  readonly icon: ComponentType<{ size: number; stroke: number; "aria-hidden": "true" }>
}> = [
  { id: "inbox", label: "Inbox", icon: IconInbox },
  { id: "day", label: "Day", icon: IconTimeline },
  { id: "focus", label: "Focus", icon: IconClockPlay },
  { id: "week", label: "Week", icon: IconTable },
]

const isPanel = (value: string | undefined): value is Panel => TABS.some((tab) => tab.id === value)

function Page() {
  const tide = useTideStore()
  const [panel, setPanel] = useState<Panel>("day")
  const scrollRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const week = panel === "week"

  const surface: DragSurface = {
    scroller: () => scrollRef.current,
    onLift: () => {
      if (window.matchMedia(NARROW).matches) setPanel("day")
    },
    locate: ({ x, y, grabY, planned }: Hold) => {
      const area = scrollRef.current?.getBoundingClientRect()
      const track = trackRef.current?.getBoundingClientRect()
      if (area === undefined || track === undefined) return null
      if (x < area.left || x > area.right || y < area.top || y > area.bottom) return null
      const top = y - (planned ? grabY : 12)
      return DAY_START + ((top - track.top) / track.height) * (DAY_END - DAY_START)
    },
  }

  const plan = (id: string) => {
    setPanel("day")
    tide.beginPlacing(id)
  }
  const cancelled = () => {
    const { placing, tasks } = tide.get()
    const task = tasks.find((other) => other.id === placing?.id)
    if (task?.start === null && window.matchMedia(NARROW).matches) setPanel("inbox")
  }

  return (
    <main className={s.page} data-panel={panel}>
      <header className={s.header}>
        <div>
          <h1 className={s.date}>{week ? "Last week" : `${TODAY.weekday} ${TODAY.day}`}</h1>
          <p className={s.month}>
            {week ? `${WEEK_LABEL} ${TODAY.year}` : `${TODAY.month} ${TODAY.year}`}
          </p>
        </div>
        <FastClock className={s.headerClock} />
        <Link href="/" prefetch={false} className={s.brand}>
          Tide
        </Link>
        <ToggleGroup
          className={s.views}
          aria-label="View"
          value={[week ? "week" : "day"]}
          onValueChange={([value]) => isPanel(value) && setPanel(value)}
        >
          <Toggle value="day" className={s.view}>
            <IconColumns3 size={18} stroke={1.5} aria-hidden="true" />
            Day
          </Toggle>
          <Toggle value="week" className={s.view}>
            <IconTable size={18} stroke={1.5} aria-hidden="true" />
            Week
          </Toggle>
        </ToggleGroup>
      </header>
      {week ? (
        <Week />
      ) : (
        <div className={s.columns}>
          <Inbox surface={surface} plan={plan} />
          <Timeline
            surface={surface}
            scrollRef={scrollRef}
            trackRef={trackRef}
            onCancel={cancelled}
          />
          <FocusColumn plan={plan} />
        </div>
      )}
      <div className={s.dock}>
        {panel === "inbox" || panel === "day" ? <Strip plan={plan} /> : null}
        <ToggleGroup
          className={s.tabs}
          aria-label="Part of Tide"
          value={[panel]}
          onValueChange={([value]) => isPanel(value) && setPanel(value)}
        >
          {TABS.map(({ id, label, icon: Icon }) => (
            <Toggle key={id} value={id} className={s.tab}>
              <Icon size={22} stroke={1.5} aria-hidden="true" />
              {label}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>
      <Ghost />
    </main>
  )
}

/** Brief 1, Grid: the day as a page set in the Swiss manner. */
export function GridVision() {
  return (
    <TideShell className={s.root ?? ""} mark={mark}>
      <Page />
    </TideShell>
  )
}
