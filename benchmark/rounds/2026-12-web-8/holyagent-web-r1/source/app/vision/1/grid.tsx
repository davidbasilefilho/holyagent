"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Progress } from "@base-ui/react/progress"
import { Switch } from "@base-ui/react/switch"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconArrowBarToLeft,
  IconArrowsVertical,
  IconCalendarPlus,
  IconCheck,
  IconGripVertical,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRotate,
  IconTrash,
} from "@tabler/icons-react"
import { type CSSProperties, useLayoutEffect, useRef, useState } from "react"

import { changeView, glide } from "../../../tide/change-view"
import {
  type CategoryId,
  categoryName,
  TODAY,
  WEEK,
  WEEK_CATEGORIES,
  WEEK_RANGE,
  WEEK_TOTALS,
} from "../../../tide/data"
import { Notices } from "../../../tide/notices"
import { placementProps, type Planner, type Task, usePlanner } from "../../../tide/planner"
import { TaskEditor } from "../../../tide/task-editor"
import {
  clock,
  countdown,
  DAY_END,
  DAY_START,
  dayShare,
  duration,
  HOURS,
  percent,
  share,
  span,
  spokenSpan,
} from "../../../tide/time"
import { Tip } from "../../../tide/tip"
import { useTaskDrag } from "../../../tide/use-task-drag"

import styles from "./grid.module.css"

type Pane = "inbox" | "day" | "focus" | "week"

type Drag = ReturnType<typeof useTaskDrag>

const Square = ({ category }: { readonly category: CategoryId }) => (
  <i className={styles.square} data-category={category} aria-hidden="true" />
)

/** Vision 1: three open columns under a large date, set in the Swiss manner. */
export function Grid() {
  const planner = usePlanner()
  const [pane, setPane] = useState<Pane>("day")
  const track = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const inbox = useRef<HTMLElement>(null)

  const drag = useTaskDrag({
    planner,
    home: inbox,
    scroller,
    locate: (x, y) => {
      const rect = track.current?.getBoundingClientRect()
      const seen = scroller.current?.getBoundingClientRect()
      if (rect === undefined || seen === undefined || rect.height === 0) return null
      if (x < seen.left || x > seen.right || y < seen.top || y > seen.bottom) return null
      return DAY_START + ((y - rect.top) / rect.height) * (DAY_END - DAY_START)
    },
    onLift: () => setPane("day"),
  })

  const show = (next: Pane) => {
    if (next === "week" || pane === "week") changeView(() => setPane(next))
    else setPane(next)
  }
  const schedule = (id: string) => {
    setPane("day")
    planner.beginPlacing(id)
  }
  const { totals } = planner
  const week = pane === "week"

  return (
    <div className={styles.page} data-vision="1" data-pane={pane}>
      <header className={styles.header}>
        <h1 className={styles.date}>
          {week ? (
            <>
              Last week <span>{WEEK_RANGE} 2026</span>
            </>
          ) : (
            <>
              {TODAY.weekday} {TODAY.day}{" "}
              <span>
                {TODAY.month} {TODAY.year}
              </span>
            </>
          )}
        </h1>
        <dl className={styles.totals}>
          <Total name="Planned" value={duration(week ? WEEK_TOTALS.planned : totals.planned)} />
          <Total name="Focused" value={duration(week ? WEEK_TOTALS.focused : totals.focused)} />
          <Total
            name="Done"
            value={
              week
                ? `${WEEK_TOTALS.done} of ${WEEK_TOTALS.tasks}`
                : `${totals.done} of ${totals.tasks}`
            }
          />
        </dl>
        <ToggleGroup
          className={styles.views}
          aria-label="View"
          value={[week ? "week" : "day"]}
          onValueChange={([next]) => next !== undefined && show(next === "week" ? "week" : "day")}
        >
          <Toggle className={styles.view} value="day">
            Day
          </Toggle>
          <Toggle className={styles.view} value="week">
            Week
          </Toggle>
        </ToggleGroup>
      </header>

      {week ? (
        <Week />
      ) : (
        <main className={styles.columns}>
          <Inbox planner={planner} drag={drag} home={inbox} onSchedule={schedule} />
          <Day planner={planner} drag={drag} track={track} scroller={scroller} />
          <Focus planner={planner} onSchedule={schedule} />
        </main>
      )}

      <nav className={styles.tabs} aria-label="Parts of the day">
        {(["inbox", "day", "focus", "week"] as const).map((name) => (
          <button
            key={name}
            type="button"
            className={styles.tab}
            aria-current={pane === name ? "page" : undefined}
            onClick={() => show(name)}
          >
            {name === "inbox"
              ? "Inbox"
              : name === "day"
                ? "Day"
                : name === "week"
                  ? "Week"
                  : "Focus"}
            <span className={styles.tabNote}>
              {name === "inbox"
                ? planner.waiting.length
                : name === "focus" && planner.timerTask !== undefined
                  ? countdown(planner.timerTask.minutes - planner.timerTask.focused)
                  : ""}
            </span>
          </button>
        ))}
      </nav>

      {drag.task === undefined ? null : (
        <div className={styles.ghost} ref={drag.ghost} aria-hidden="true">
          <Square category={drag.task.category} />
          {drag.task.title}
          <span>{drag.overHome ? "Back to the inbox" : duration(drag.task.minutes)}</span>
        </div>
      )}
      <TaskEditor
        planner={planner}
        styles={styles}
        mark={(category) => <Square category={category} />}
      />
      <Notices planner={planner} styles={styles} />
    </div>
  )
}

function Total({ name, value }: { readonly name: string; readonly value: string }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{value}</dd>
    </div>
  )
}

function Inbox({
  planner,
  drag,
  home,
  onSchedule,
}: {
  readonly planner: Planner
  readonly drag: Drag
  readonly home: React.RefObject<HTMLElement | null>
  readonly onSchedule: (id: string) => void
}) {
  return (
    <section
      ref={home}
      className={styles.inbox}
      aria-labelledby="inbox-title"
      data-target={drag.overHome ? "" : undefined}
    >
      <div className={styles.head}>
        <h2 id="inbox-title" tabIndex={-1} data-fallback="">
          Inbox
        </h2>
        <button type="button" className={styles.textButton} onClick={planner.add}>
          <IconPlus size={16} aria-hidden="true" />
          Add task
        </button>
      </div>
      {planner.waiting.length === 0 ? (
        <p className={styles.empty}>
          Everything has a time. Add a task, or drop one here to take it off the day.
        </p>
      ) : (
        <ul className={styles.list}>
          {planner.waiting.map((task) => (
            <li
              key={task.id}
              className={styles.row}
              data-held={drag.task?.id === task.id ? "" : undefined}
              data-selected={planner.selectedId === task.id ? "" : undefined}
              onPointerDown={(event) => drag.grab(event, task)}
            >
              <span
                className={styles.grip}
                data-grip=""
                onPointerDown={(event) => {
                  event.stopPropagation()
                  drag.grab(event, task)
                }}
              >
                <IconGripVertical size={16} aria-hidden="true" />
              </span>
              <button
                type="button"
                className={styles.rowName}
                data-task={task.id}
                data-done={task.done ? "" : undefined}
                aria-pressed={planner.selectedId === task.id}
                onClick={() => planner.select(task.id)}
              >
                <span className={styles.rowTitle}>{task.title}</span>
                <span className={styles.rowMeta}>
                  <Square category={task.category} />
                  {categoryName(task.category)}
                </span>
              </button>
              <span className={styles.rowLength}>{duration(task.minutes)}</span>
              <Tip
                label={`Schedule ${task.title}`}
                className={styles.iconButton}
                popup={styles.tip}
                onClick={() => onSchedule(task.id)}
              >
                <IconCalendarPlus size={18} aria-hidden="true" />
              </Tip>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const placed = (start: number, minutes: number): CSSProperties => ({
  top: `${dayShare(start) * 100}%`,
  height: `${(minutes / (DAY_END - DAY_START)) * 100}%`,
})

function Day({
  planner,
  drag,
  track,
  scroller,
}: {
  readonly planner: Planner
  readonly drag: Drag
  readonly track: React.RefObject<HTMLDivElement | null>
  readonly scroller: React.RefObject<HTMLDivElement | null>
}) {
  const { now, preview, previewTask, conflict } = planner

  const toNow = (instant: boolean) => {
    const box = scroller.current
    if (box === null) return
    const top = dayShare(now) * box.scrollHeight - box.clientHeight * 0.36
    if (instant) box.scrollTo({ top, behavior: "instant" })
    else glide(box, { top })
  }
  // The day opens at the present moment, before it is painted.
  useLayoutEffect(() => {
    toNow(true)
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])

  return (
    <section className={styles.day} aria-labelledby="day-title">
      <div className={styles.head}>
        <h2 id="day-title" tabIndex={-1} data-fallback="">
          Day
        </h2>
        {preview?.via === "keys" ? (
          <fieldset className={styles.placing} aria-label="Place the task">
            <button type="button" className={styles.textButton} onClick={() => planner.nudge(-15)}>
              Earlier
            </button>
            <button type="button" className={styles.textButton} onClick={() => planner.nudge(15)}>
              Later
            </button>
            <button type="button" className={styles.textButton} onClick={planner.cancel}>
              Cancel
            </button>
            <button
              type="button"
              className={styles.smallPrimary}
              disabled={conflict !== undefined}
              onClick={planner.confirm}
            >
              Place
            </button>
          </fieldset>
        ) : (
          <button type="button" className={styles.textButton} onClick={() => toNow(false)}>
            Go to now
          </button>
        )}
      </div>
      <div className={styles.scroller} ref={scroller}>
        <div className={styles.track}>
          {HOURS.map((hour) => (
            <div
              key={hour}
              className={styles.hour}
              style={{ top: `${dayShare(hour * 60) * 100}%` }}
              aria-hidden="true"
            >
              <span>{clock(hour * 60)}</span>
            </div>
          ))}
          <div className={styles.now} style={{ top: `${dayShare(now) * 100}%` }}>
            <span>
              <span className="unseen">Now </span>
              {clock(now)}
            </span>
          </div>
          <div className={styles.sessions} aria-hidden="true">
            {planner.sessions.map((session, index) => (
              <i
                key={`${session.taskId}-${session.from}`}
                style={placed(session.from, session.to - session.from)}
                data-live={
                  planner.running && index === planner.sessions.length - 1 ? "" : undefined
                }
              />
            ))}
          </div>
          <div className={styles.lane} ref={track}>
            <ol className={styles.blocks}>
              {planner.scheduled.map((task) => (
                <Block key={`${task.id}-${task.start}`} task={task} planner={planner} drag={drag} />
              ))}
            </ol>
            {preview === null || previewTask === undefined ? null : (
              <div
                key="preview"
                className={styles.preview}
                style={placed(preview.start, previewTask.minutes)}
                data-blocked={conflict === undefined ? undefined : ""}
                {...placementProps(planner)}
              >
                <span>
                  {conflict === undefined
                    ? span(preview.start, previewTask.minutes)
                    : `Overlaps ${conflict.title}`}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

function Block({
  task,
  planner,
  drag,
}: {
  readonly task: Task & { readonly start: number }
  readonly planner: Planner
  readonly drag: Drag
}) {
  const active = planner.timerTask?.id === task.id
  return (
    <li
      className={styles.block}
      style={
        {
          ...placed(task.start, task.minutes),
          "--part": share(task.focused, task.minutes),
          "--tick": `${planner.tickMs}ms`,
        } as CSSProperties
      }
      data-length={task.minutes <= 15 ? "short" : task.minutes <= 30 ? "single" : "full"}
      data-active={active ? "" : undefined}
      data-done={task.done ? "" : undefined}
      data-held={drag.task?.id === task.id ? "" : undefined}
      data-selected={planner.selectedId === task.id ? "" : undefined}
      onPointerDown={(event) => drag.grab(event, task)}
    >
      <button
        type="button"
        className={styles.blockName}
        data-task={task.id}
        aria-pressed={planner.selectedId === task.id}
        onClick={() => planner.select(task.id)}
      >
        <span className={styles.blockTitle}>{task.title}</span>
        <span className={styles.blockMeta}>
          <Square category={task.category} />
          {categoryName(task.category)}
        </span>
        <span className="unseen">
          , {spokenSpan(task.start, task.minutes)}
          {task.done ? ", done" : ""}
        </span>
      </button>
      {task.minutes > 15 ? (
        <Checkbox.Root
          className={styles.check}
          checked={task.done}
          onCheckedChange={() => planner.toggleDone(task.id)}
          aria-label={`Done: ${task.title}`}
        >
          <Checkbox.Indicator>
            <IconCheck size={14} stroke={2.5} aria-hidden="true" />
          </Checkbox.Indicator>
        </Checkbox.Root>
      ) : null}
    </li>
  )
}

function Focus({
  planner,
  onSchedule,
}: {
  readonly planner: Planner
  readonly onSchedule: (id: string) => void
}) {
  const { focus: task, timer, selected } = planner
  return (
    <section className={styles.focus} aria-labelledby="focus-title">
      <div className={styles.head}>
        <h2 id="focus-title" tabIndex={-1} data-fallback="">
          Focus
        </h2>
        <label className={styles.fast} htmlFor="fast-clock">
          Fast clock 60×
          <Switch.Root
            id="fast-clock"
            className={styles.switch}
            checked={planner.fast}
            onCheckedChange={planner.setFast}
          >
            <Switch.Thumb className={styles.thumb} />
          </Switch.Root>
        </label>
      </div>
      {task === undefined ? (
        <p className={styles.empty}>Select a task to focus on it.</p>
      ) : (
        <>
          <h3 className={styles.focusTitle}>{task.title}</h3>
          <p className={styles.focusMeta}>
            <Square category={task.category} />
            {categoryName(task.category)}
            <span>{task.start === null ? "Not scheduled" : span(task.start, task.minutes)}</span>
          </p>
          <div
            className={styles.timer}
            role="timer"
            aria-label="Time left"
            data-live={planner.running ? "" : undefined}
            data-long={task.minutes - task.focused > 99 ? "" : undefined}
          >
            {countdown(task.minutes - task.focused).split(":")[0]}
            <i>:</i>
            {countdown(task.minutes - task.focused).split(":")[1]}
          </div>
          <Progress.Root
            value={Math.round(share(task.focused, task.minutes) * 100)}
            aria-label="Focused so far"
            className={styles.progress}
          >
            <Progress.Track className={styles.progressTrack}>
              <i
                className={styles.progressFill}
                style={{
                  transform: `scaleX(${share(task.focused, task.minutes)})`,
                  transitionDuration: `${planner.running ? planner.tickMs : 160}ms`,
                }}
              />
            </Progress.Track>
          </Progress.Root>
          <p className={styles.progressNote}>
            <span>{duration(Math.floor(task.focused))} focused</span>
            <span>{duration(task.minutes)} planned</span>
          </p>
          <Controls planner={planner} task={task} status={timer?.status} />
        </>
      )}
      {selected === undefined ? null : (
        <div className={styles.selected}>
          {selected.id === task?.id ? null : (
            <div className={styles.selectedName}>
              <h3>{selected.title}</h3>
              <p>
                {selected.start === null ? "Not scheduled" : span(selected.start, selected.minutes)}
              </p>
            </div>
          )}
          <ul className={styles.actions} aria-label={`Actions for ${selected.title}`}>
            {selected.id === task?.id || selected.done ? null : (
              <Action
                name="Focus on this instead"
                icon={<IconPlayerPlayFilled size={16} />}
                onClick={() => planner.start(selected.id)}
              />
            )}
            <Action
              name={selected.done ? "Mark not done" : "Mark done"}
              icon={selected.done ? <IconRotate size={16} /> : <IconCheck size={16} />}
              onClick={() => planner.toggleDone(selected.id)}
            />
            <Action
              name={selected.start === null ? "Schedule" : "Move"}
              icon={<IconArrowsVertical size={16} />}
              onClick={() => onSchedule(selected.id)}
            />
            <Action
              name="Edit"
              icon={<IconPencil size={16} />}
              onClick={() => planner.edit(selected.id)}
            />
            {selected.start === null ? null : (
              <Action
                name="Back to the inbox"
                icon={<IconArrowBarToLeft size={16} />}
                onClick={() => planner.unschedule(selected.id)}
              />
            )}
            <Action
              name="Remove"
              icon={<IconTrash size={16} />}
              onClick={() => planner.remove(selected.id)}
            />
          </ul>
        </div>
      )}
    </section>
  )
}

function Controls({
  planner,
  task,
  status,
}: {
  readonly planner: Planner
  readonly task: Task
  readonly status: "running" | "paused" | "finished" | undefined
}) {
  if (status === "finished")
    return (
      <div className={styles.controls}>
        <button
          type="button"
          className={styles.primary}
          onClick={() => planner.toggleDone(task.id)}
        >
          <IconCheck size={18} aria-hidden="true" />
          Mark done
        </button>
        <button type="button" className={styles.quiet} onClick={() => planner.extend(task.id)}>
          Add 15 min
        </button>
      </div>
    )
  return (
    <div className={styles.controls}>
      {status === "running" ? (
        <button type="button" className={styles.primary} onClick={planner.pause}>
          <IconPlayerPauseFilled size={18} aria-hidden="true" />
          Pause
        </button>
      ) : (
        <button
          type="button"
          className={styles.primary}
          disabled={task.done}
          onClick={() => planner.start(task.id)}
        >
          <IconPlayerPlayFilled size={18} aria-hidden="true" />
          {status === "paused" ? "Resume" : "Start focus"}
        </button>
      )}
      <button
        type="button"
        className={styles.quiet}
        disabled={status === undefined}
        onClick={planner.stop}
      >
        <IconPlayerStopFilled size={18} aria-hidden="true" />
        Stop
      </button>
    </div>
  )
}

function Action({
  name,
  icon,
  onClick,
}: {
  readonly name: string
  readonly icon: React.ReactNode
  readonly onClick: () => void
}) {
  return (
    <li>
      <button type="button" className={styles.action} onClick={onClick}>
        <span aria-hidden="true">{icon}</span>
        {name}
      </button>
    </li>
  )
}

const grow = (part: number, index: number) => ({ "--part": part, "--row": index }) as CSSProperties

function Week() {
  const { focused, longest } = WEEK_TOTALS
  return (
    <main className={styles.week}>
      <section aria-labelledby="days-title">
        <div className={styles.head}>
          <h2 id="days-title">Planned and focused, day by day</h2>
        </div>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className={styles.barHead}>
                <span className={styles.key} data-kind="focused">
                  Focused
                </span>
                <span className={styles.key} data-kind="planned">
                  Planned
                </span>
              </th>
              <th scope="col">Focused</th>
              <th scope="col">Planned</th>
              <th scope="col">Share</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {WEEK.map((day, index) => (
              <tr key={day.id}>
                <th scope="row">
                  <span className={styles.dayName}>{day.name}</span>
                  <span className={styles.dayShort} aria-hidden="true">
                    {day.short}
                  </span>{" "}
                  <span className={styles.dayNumber}>{day.day}</span>
                </th>
                <td className={styles.barCell} aria-hidden="true">
                  <span className={styles.bar}>
                    <i data-kind="planned" style={grow(day.planned / longest, index)} />
                    <i data-kind="focused" style={grow(day.focused / longest, index)} />
                  </span>
                </td>
                <td>{duration(day.focused)}</td>
                <td>{duration(day.planned)}</td>
                <td>{percent(day.focused, day.planned)}</td>
                <td>
                  {day.done} of {day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section aria-labelledby="where-title">
        <div className={styles.head}>
          <h2 id="where-title">Where the focus went</h2>
        </div>
        <ul className={styles.where}>
          {WEEK_CATEGORIES.map((category) => (
            <li key={category.id}>
              <Square category={category.id} />
              <span>{category.name}</span>
              <span>{duration(category.focused)}</span>
              <span>{percent(category.focused, focused)}</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
