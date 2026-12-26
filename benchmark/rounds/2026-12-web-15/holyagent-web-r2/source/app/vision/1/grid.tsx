"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Menu } from "@base-ui/react/menu"
import {
  IconCalendarPlus,
  IconCheck,
  IconCurrentLocation,
  IconDots,
  IconInbox,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlus,
  IconStopwatch,
  IconTable,
  IconTimeline,
} from "@tabler/icons-react"
import { type CSSProperties, type PointerEvent, useEffect, useRef, useState } from "react"

import { CATEGORY_NAMES, DAY_END, DAY_START, HOURS, type Task, TODAY } from "../../tide/data"
import { clockTime, cx, duration, spanOf, timer } from "../../tide/format"
import { prefersStill, useFlip, usePlanner, usePreviewInView, useTaskDrag } from "../../tide/hooks"
import {
  actionsOf,
  IconButton,
  Messages,
  Placing,
  type TaskAction,
  TimerControls,
} from "../../tide/parts"
import {
  byStart,
  focusTaskOf,
  type Planner,
  type PlannerState,
  progressOf,
  remainingOf,
  totalsOf,
  waitingOf,
  weekOf,
} from "../../tide/planner"
import { TaskDialog, useEditor } from "../../tide/task-dialog"
import { Square } from "./square"
import { Week } from "./week"

import base from "../../tide/base.module.css"
import styles from "./grid.module.css"

type View = "inbox" | "day" | "focus" | "week"

const VIEWS = [
  { id: "inbox", name: "Inbox", icon: IconInbox },
  { id: "day", name: "Day", icon: IconTimeline },
  { id: "focus", name: "Focus", icon: IconStopwatch },
  { id: "week", name: "Week", icon: IconTable },
] as const

const HOUR = 60
/** The place of a stretch of the day on the timeline, in hours, for the stylesheet to scale. */
const place = (from: number, to: number) =>
  ({ "--at": (from - DAY_START) / HOUR, "--long": (to - from) / HOUR }) as CSSProperties

const Done = ({ planner, task }: { readonly planner: Planner; readonly task: Task }) => (
  <Checkbox.Root
    data-nodrag=""
    className={styles.check}
    aria-label={`${task.title} is done`}
    checked={task.done}
    onCheckedChange={() => planner.toggleDone(task.id)}
  >
    <Checkbox.Indicator className={styles.tick}>
      <IconCheck size={12} stroke={3} aria-hidden="true" />
    </Checkbox.Indicator>
  </Checkbox.Root>
)

const More = ({
  title,
  actions,
}: {
  readonly title: string
  readonly actions: ReadonlyArray<TaskAction>
}) => (
  <Menu.Root modal={false}>
    <Menu.Trigger data-nodrag="" className={styles.iconButton} aria-label={`Actions for ${title}`}>
      <IconDots size={18} aria-hidden="true" />
    </Menu.Trigger>
    <Menu.Portal>
      <Menu.Positioner className={base.layer} align="end" sideOffset={4}>
        <Menu.Popup className={cx(base.popup, styles.popup)}>
          {actions.map(({ name, icon: Icon, run }) => (
            <Menu.Item key={name} className={cx(base.option, styles.option)} onClick={run}>
              {name}
              <Icon size={18} aria-hidden="true" />
            </Menu.Item>
          ))}
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  </Menu.Root>
)

interface PartProps {
  readonly planner: Planner
  readonly state: PlannerState
  readonly actions: (task: Task) => ReadonlyArray<TaskAction>
}

interface DragProps extends PartProps {
  readonly begin: (event: PointerEvent<HTMLElement>, task: Task) => void
  readonly draggedId: string | undefined
}

const Inbox = ({
  planner,
  state,
  actions,
  begin,
  draggedId,
  onSchedule,
}: DragProps & { readonly onSchedule: (id: string) => void }) => {
  const tasks = waitingOf(state.tasks)
  return tasks.length === 0 ? (
    <p className={styles.empty}>Nothing is waiting. Add a task to plan more of the day.</p>
  ) : (
    <ul className={styles.inbox}>
      {tasks.map((task) => (
        <li
          key={task.id}
          data-flip={task.id}
          data-lifted={draggedId === task.id ? "" : undefined}
          data-done={task.done ? "" : undefined}
          className={styles.row}
          onPointerDown={(event) => begin(event, task)}
        >
          <Done planner={planner} task={task} />
          <button
            type="button"
            data-task={task.id}
            className={styles.rowMain}
            aria-pressed={state.selected === task.id}
            onClick={() => planner.select(task.id)}
          >
            <span className={styles.name}>{task.title}</span>
            <span className={styles.meta}>
              <span className={styles.kind}>
                <Square category={task.category} />
                {CATEGORY_NAMES[task.category]}
              </span>
              <span>{duration(task.minutes)}</span>
            </span>
          </button>
          <IconButton
            data-nodrag=""
            name={`Schedule ${task.title}`}
            styles={styles}
            onClick={() => onSchedule(task.id)}
          >
            <IconCalendarPlus size={18} aria-hidden="true" />
          </IconButton>
          <More title={task.title} actions={actions(task)} />
        </li>
      ))}
    </ul>
  )
}

const Timeline = ({ planner, state, actions, begin, draggedId }: DragProps) => {
  const { preview, timer: running } = state
  const previewed = state.tasks.find((task) => task.id === preview?.id)
  return (
    <>
      <div aria-hidden="true">
        {HOURS.map((hour) => (
          <div key={hour} className={styles.hour} style={place(hour * HOUR, hour * HOUR + HOUR)}>
            <span>{clockTime(hour * HOUR)}</span>
          </div>
        ))}
        {state.sessions.map((session, index) => (
          <span
            key={`${session.taskId}-${session.from}`}
            className={styles.session}
            data-live={running !== null && index === state.sessions.length - 1 ? "" : undefined}
            style={place(session.from, Math.max(session.to, session.from + 1))}
          />
        ))}
      </div>
      <ol className={styles.blocks}>
        {byStart(state.tasks).map((task) => (
          <li
            key={task.id}
            data-flip={task.id}
            data-lifted={draggedId === task.id ? "" : undefined}
            data-done={task.done ? "" : undefined}
            data-short={task.minutes < 45 ? "" : undefined}
            data-selected={state.selected === task.id ? "" : undefined}
            data-live={running?.taskId === task.id ? "" : undefined}
            className={styles.block}
            style={place(task.start, task.start + task.minutes)}
            onPointerDown={(event) => begin(event, task)}
          >
            <span className={styles.band} style={{ scale: `1 ${progressOf(task)}` }} />
            <Done planner={planner} task={task} />
            <button
              type="button"
              data-task={task.id}
              className={styles.blockMain}
              aria-pressed={state.selected === task.id}
              onClick={() => planner.select(task.id)}
            >
              <span className={styles.name}>{task.title}</span>
              <span className={styles.kind}>
                <Square category={task.category} />
                {CATEGORY_NAMES[task.category]}
              </span>
              <span className={styles.time}>
                {clockTime(task.start)}
                <span className={styles.until}> to {clockTime(task.start + task.minutes)}</span>
              </span>
            </button>
            <More title={task.title} actions={actions(task)} />
          </li>
        ))}
      </ol>
      {preview !== null && previewed !== undefined && (
        <div
          data-preview=""
          data-clash={preview.clash === null ? undefined : ""}
          className={styles.slot}
          style={place(preview.start, preview.start + previewed.minutes)}
          aria-hidden="true"
        >
          <span className={styles.time}>{spanOf(preview.start, previewed.minutes)}</span>
          {preview.clash !== null && <span>Taken by {preview.clash.title}</span>}
        </div>
      )}
      <div className={styles.now} style={place(state.clock, state.clock)}>
        <span>
          <span className={base.hidden}>Now </span>
          {clockTime(state.clock)}
        </span>
      </div>
    </>
  )
}

const Focus = ({ planner, state, actions }: PartProps) => {
  const task = focusTaskOf(state)
  if (task === null)
    return <p className={styles.empty}>Every task is done. Add one to focus on it.</p>
  const next = byStart(state.tasks).find(
    (entry) => !entry.done && entry.id !== task.id && entry.start >= state.clock,
  )
  const live = state.timer?.taskId === task.id
  return (
    <div className={styles.focusBody}>
      <p className={styles.focusName}>{task.title}</p>
      <p className={styles.focusMeta}>
        <span className={styles.kind}>
          <Square category={task.category} />
          {CATEGORY_NAMES[task.category]}
        </span>
        <span className={styles.time}>
          {task.start === null ? "Not scheduled" : spanOf(task.start, task.minutes)}
        </span>
      </p>
      <p className={styles.numerals} role="timer" aria-label="Time left">
        {timer(remainingOf(task))}
      </p>
      <div className={styles.track} data-live={live ? "" : undefined} aria-hidden="true">
        <span style={{ scale: `${progressOf(task)} 1` }} />
      </div>
      <p className={styles.focusMeta}>
        <span>{duration(task.focused / 60)} focused</span>
        <span>{duration(task.minutes)} planned</span>
      </p>
      <TimerControls planner={planner} state={state} task={task} styles={styles} />
      <ul className={styles.taskActions}>
        {actions(task)
          .filter(({ name }) => !["Mark done", "Reopen", "Start focus"].includes(name))
          .map(({ name, icon: Icon, run }) => (
            <li key={name}>
              <button type="button" onClick={run}>
                <Icon size={18} aria-hidden="true" />
                {name}
              </button>
            </li>
          ))}
      </ul>
      {next !== undefined && (
        <p className={styles.next}>
          <span>Next</span>
          <span>{next.title}</span>
          <span className={styles.time}>{clockTime(next.start)}</span>
        </p>
      )}
    </div>
  )
}

/** The day set in the Swiss manner: three open columns under a large date, and one blue. */
export const Grid = () => {
  const { planner, state } = usePlanner()
  const editor = useEditor()
  const [view, setView] = useState<View>("day")
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const inbox = useRef<HTMLElement>(null)
  useFlip(planner, state.tasks, { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" })
  usePreviewInView(state)

  const contains = (element: HTMLElement | null, { x, y }: { x: number; y: number }) => {
    const box = element?.getBoundingClientRect()
    return box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom
  }
  const { dragged, ghost, begin } = useTaskDrag({
    planner,
    scroller,
    minuteAt: (point) => {
      const box = track.current?.getBoundingClientRect()
      if (box === undefined || !contains(scroller.current, point)) return null
      return DAY_START + ((point.y - box.top) / box.height) * (DAY_END - DAY_START)
    },
    isShelf: (point) => contains(inbox.current, point),
    onBegin: (task) => {
      if (task.start === null) setView("day")
    },
  })

  const toNow = (behavior: ScrollBehavior) => {
    const area = scroller.current
    if (area === null || track.current === null) return
    const at = (planner.getState().clock - DAY_START) / (DAY_END - DAY_START)
    area.scrollTo({ top: at * track.current.offsetHeight - area.clientHeight * 0.3, behavior })
  }
  useEffect(() => {
    // Runs once the day is laid out, so the first frame a person sees is the present.
    const area = scroller.current
    const length = track.current?.offsetHeight ?? 0
    const at = (planner.getState().clock - DAY_START) / (DAY_END - DAY_START)
    area?.scrollTo({ top: at * length - area.clientHeight * 0.3, behavior: "instant" })
  }, [planner])

  const actions = (task: Task) =>
    actionsOf(planner, state, task, {
      edit: editor.edit,
      shelf: "inbox",
      show: (part) => setView(part === "timeline" ? "day" : "focus"),
    })
  const lifted = state.tasks.find((task) => task.id === dragged?.id)
  const live = state.tasks.find((task) => task.id === state.timer?.taskId)
  const week = view === "week"
  const today = totalsOf(weekOf(state.tasks).slice(-1))

  return (
    <div className={cx(base.app, styles.root)} data-view={view}>
      <header className={styles.header}>
        <div>
          <h1 key={week ? "week" : "day"}>
            {week ? "8 to 14" : `${TODAY.weekday} ${TODAY.day}`}
            <span>
              {" "}
              {TODAY.month} {TODAY.year}
            </span>
          </h1>
        </div>
        <p className={styles.brand}>Tide</p>
        <nav aria-label="Views" className={styles.nav}>
          {VIEWS.map(({ id, name, icon: Icon }) => (
            <button
              key={id}
              type="button"
              data-view={id}
              aria-current={view === id ? "page" : undefined}
              onClick={() => {
                setView(id)
                if (id === "day") requestAnimationFrame(() => toNow("instant"))
              }}
            >
              <Icon size={20} aria-hidden="true" />
              {name}
            </button>
          ))}
        </nav>
        <button
          type="button"
          className={cx(base.button, styles.button, styles.primary, styles.add)}
          onClick={editor.add}
        >
          <IconPlus size={18} aria-hidden="true" />
          Add task
        </button>
      </header>

      <main className={styles.main}>
        <section ref={inbox} className={styles.column} data-part="inbox" aria-labelledby="g-inbox">
          <div className={styles.head}>
            <h2 id="g-inbox">Inbox</h2>
            <span>{waitingOf(state.tasks).length} waiting</span>
          </div>
          <div className={styles.scroll}>
            <Inbox
              planner={planner}
              state={state}
              actions={actions}
              begin={begin}
              draggedId={dragged?.id}
              onSchedule={(id) => {
                setView("day")
                planner.beginPlacing(id)
              }}
            />
          </div>
          <dl className={styles.totals}>
            <div>
              <dt>Planned today</dt>
              <dd>{duration(today.planned)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{duration(today.focused)}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {today.done} of {today.count}
              </dd>
            </div>
          </dl>
        </section>

        <section className={styles.column} data-part="day" aria-labelledby="g-day">
          <div className={styles.head}>
            <h2 id="g-day">Day</h2>
            <button
              type="button"
              className={styles.jump}
              onClick={() => toNow(prefersStill() ? "instant" : "smooth")}
            >
              <IconCurrentLocation size={18} aria-hidden="true" />
              Now
            </button>
          </div>
          <div ref={scroller} data-drop="" className={styles.scroll}>
            <div ref={track} className={styles.timeline}>
              <Timeline
                planner={planner}
                state={state}
                actions={actions}
                begin={begin}
                draggedId={dragged?.id}
              />
            </div>
          </div>
          <Placing planner={planner} state={state} styles={styles} />
        </section>

        <section className={styles.column} data-part="focus" aria-labelledby="g-focus">
          <div className={styles.head}>
            <h2 id="g-focus">Focus</h2>
            <span>
              {state.timer === null ? "Ready" : state.timer.running ? "Running" : "Paused"}
            </span>
          </div>
          <div className={styles.scroll}>
            <Focus planner={planner} state={state} actions={actions} />
          </div>
        </section>

        {week && <Week tasks={state.tasks} />}
      </main>

      {live !== undefined && view !== "focus" && (
        <fieldset className={styles.strip} aria-label="Running focus">
          <span className={styles.name}>{live.title}</span>
          <span className={styles.time}>{timer(remainingOf(live))}</span>
          <button
            type="button"
            className={styles.iconButton}
            aria-label={state.timer?.running === true ? "Pause focus" : "Resume focus"}
            onClick={() =>
              state.timer?.running === true ? planner.pause() : planner.startFocus(live.id)
            }
          >
            {state.timer?.running === true ? (
              <IconPlayerPauseFilled size={20} aria-hidden="true" />
            ) : (
              <IconPlayerPlayFilled size={20} aria-hidden="true" />
            )}
          </button>
        </fieldset>
      )}

      {dragged !== null && lifted !== undefined && (
        <div
          ref={ghost}
          data-ghost={lifted.id}
          className={cx(base.ghost, styles.ghost)}
          style={{ left: dragged.at.x, top: dragged.at.y, width: dragged.width }}
          aria-hidden="true"
        >
          <Square category={lifted.category} />
          <span className={styles.name}>{lifted.title}</span>
          <span>{duration(lifted.minutes)}</span>
        </div>
      )}

      <TaskDialog
        planner={planner}
        tasks={state.tasks}
        editor={editor}
        styles={styles}
        mark={(category) => <Square category={category} />}
      />
      <Messages planner={planner} styles={styles} />
    </div>
  )
}
