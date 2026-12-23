"use client"

import { Button } from "@base-ui/react/button"
import { Tabs } from "@base-ui/react/tabs"
import {
  IconArrowBackUp,
  IconBook2,
  IconBrush,
  IconCheck,
  IconCircleDashedPlus,
  IconFileText,
  IconGripVertical,
  IconLeaf,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRotateClockwise,
  IconTrash,
  IconUsers,
} from "@tabler/icons-react"
import { type CSSProperties, useRef, useState } from "react"

import {
  type CategoryId,
  categoryName,
  DAY_END,
  DAY_START,
  type DayRecord,
  type Task,
  TODAY,
} from "../../../lib/tide/data"
import { previewOf, useRevealPlacing, useTaskDrag } from "../../../lib/tide/drag"
import {
  composeStyles,
  type Editing,
  FastClock,
  focusUndo,
  NoticeStrip,
  PlacingBar,
  PlanProgress,
  type Styles,
  TaskDialog,
} from "../../../lib/tide/parts"
import { type Planner, useHashView, usePlanner } from "../../../lib/tide/planner"
import {
  byStart,
  clockTime,
  countdown,
  duration,
  hoursFigure,
  remainingOf,
  type ScheduledTask,
  shareOf,
  spanOf,
  totalsOf,
  weekTotals,
} from "../../../lib/tide/time"
import { angleOf, arcPath, BAND, CENTRE, minuteAt, pointAt, RADIUS, SIZE, turnTo } from "./ring"

import vision from "./nocturne.module.css"

const HOURS = Array.from(
  { length: (DAY_END - DAY_START) / 60 + 1 },
  (_, index) => DAY_START + index * 60,
)

const ICONS = {
  make: IconBrush,
  people: IconUsers,
  admin: IconFileText,
  learn: IconBook2,
  self: IconLeaf,
} as const

const symbol = (category: CategoryId, styles: Styles) => {
  const Icon = ICONS[category]
  return (
    <span className={styles.symbol} data-category={category}>
      <Icon aria-hidden="true" size={16} stroke={2} />
    </span>
  )
}

type Source = ReturnType<typeof useTaskDrag>["source"]

/** Digits in equal cells, since the light numerals would otherwise shuffle as they count. */
const Digits = ({ text, styles }: { readonly text: string; readonly styles: Styles }) => (
  <>
    <span className={styles.srOnly}>{text}</span>
    <span className={styles.digits} aria-hidden="true">
      {text.split("").map((character, index) => (
        // The cells have no identity of their own: each is the digit at its place.
        // oxlint-disable-next-line react/no-array-index-key
        <span key={index} data-colon={character === ":" || undefined}>
          {character}
        </span>
      ))}
    </span>
  </>
)

const Arc = ({
  task,
  number,
  turn,
  planner,
  source,
  dragging,
  styles,
}: {
  readonly task: ScheduledTask
  readonly number: number
  readonly turn: number
  readonly planner: Planner
  readonly source: Source
  readonly dragging: boolean
  readonly styles: Styles
}) => {
  const { selected, dispatch } = planner
  const path = arcPath(task.start, task.start + task.minutes)
  const badge = pointAt(angleOf(task.start + task.minutes / 2), RADIUS)
  // The arcs are for the pointer; the agenda beside the ring lists the same tasks as buttons.
  const pointer = {
    ...source(task, true),
    onClick: () => dispatch({ type: "select", id: task.id }),
  }
  return (
    <g
      className={styles.arc}
      data-category={task.category}
      data-selected={selected?.id === task.id || undefined}
      data-done={task.done || undefined}
      data-dragging={dragging || undefined}
      data-grip=""
      {...pointer}
    >
      <path className={styles.arcBase} d={path} pathLength={1} />
      <path
        className={styles.arcFocused}
        d={path}
        pathLength={1}
        style={{ strokeDasharray: `${shareOf(task)} 2` }}
        data-empty={task.focused === 0 || undefined}
      />
      <g transform={`translate(${badge.x} ${badge.y})`}>
        <g className={styles.upright} style={{ transform: `rotate(${-turn}deg)` }}>
          <circle className={styles.badge} r={11} />
          {task.done ? (
            <path className={styles.badgeCheck} d="M-4.5 0.5 L-1.2 3.8 L5 -3.5" />
          ) : (
            <text className={styles.badgeText} dy="0.36em">
              {number}
            </text>
          )}
        </g>
      </g>
    </g>
  )
}

const Dial = ({
  planner,
  drag,
  source,
  styles,
  dialRef,
  turn,
}: {
  readonly planner: Planner
  readonly drag: ReturnType<typeof useTaskDrag>["drag"]
  readonly source: Source
  readonly styles: Styles
  readonly dialRef: React.RefObject<SVGSVGElement | null>
  readonly turn: number
}) => {
  const { state, scheduled, now, find } = planner
  const preview = previewOf(planner, drag)
  const timed = find(state.timer?.taskId)
  const running = state.timer?.status === "running"
  const handAt =
    timed === null || timed.start === null
      ? null
      : angleOf(timed.start + shareOf(timed) * timed.minutes)
  const tick = angleOf(now)
  return (
    <svg
      ref={dialRef}
      className={styles.dial}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      role="img"
      aria-label={`The ring of the day, ${clockTime(DAY_START)} to midnight, with ${scheduled.length} tasks. It is ${clockTime(now)}.`}
    >
      <g className={styles.turning} style={{ transform: `rotate(${turn}deg)` }}>
        <path className={styles.track} d={arcPath(DAY_START, DAY_END, RADIUS, 0)} />
        {HOURS.map((hour) => {
          const label = pointAt(angleOf(hour), RADIUS + 48)
          const inner = pointAt(angleOf(hour), RADIUS - BAND / 2 - 4)
          const outer = pointAt(angleOf(hour), RADIUS - BAND / 2 - 12)
          return (
            <g key={hour}>
              <line
                className={styles.hourTick}
                x1={inner.x}
                y1={inner.y}
                x2={outer.x}
                y2={outer.y}
              />
              <g transform={`translate(${label.x} ${label.y})`}>
                <text
                  className={`${styles.upright} ${styles.hourText}`}
                  style={{ transform: `rotate(${-turn}deg)` }}
                  dy="0.36em"
                  data-major={hour % 180 === 0 || undefined}
                >
                  {hour === DAY_END ? "24" : clockTime(hour).slice(0, 2)}
                </text>
              </g>
            </g>
          )
        })}
        {scheduled.map((task, index) => (
          <Arc
            key={`${task.id}-${task.start}`}
            task={task}
            number={index + 1}
            turn={turn}
            planner={planner}
            source={source}
            dragging={drag?.task.id === task.id || state.placing?.taskId === task.id}
            styles={styles}
          />
        ))}
        {preview === null ? null : (
          <path
            className={styles.preview}
            data-blocked={preview.reason !== null || undefined}
            d={arcPath(preview.start, preview.start + preview.task.minutes)}
          />
        )}
        <g className={styles.nowTick} style={{ transform: `rotate(${tick}deg)` }}>
          <line
            x1={CENTRE}
            x2={CENTRE}
            // It ends short of the middle of the band, where the arcs carry their numbers.
            y1={CENTRE - RADIUS - BAND / 2 - 10}
            y2={CENTRE - RADIUS - 14}
          />
        </g>
        {handAt === null || timed === null ? null : (
          <g
            className={styles.hand}
            data-category={timed.category}
            data-running={running || undefined}
            style={{ transform: `rotate(${handAt}deg)` }}
          >
            <line x1={CENTRE} x2={CENTRE} y1={CENTRE - 172} y2={CENTRE - RADIUS - 22} />
            <circle cx={CENTRE} cy={CENTRE - 172} r={6} />
          </g>
        )}
      </g>
    </svg>
  )
}

/** The middle of the ring: one large figure that says what is happening now. */
const Readout = ({
  planner,
  drag,
  styles,
}: {
  readonly planner: Planner
  readonly drag: ReturnType<typeof useTaskDrag>["drag"]
  readonly styles: Styles
}) => {
  const { state, dispatch, focusTask: task, now } = planner
  if (drag !== null)
    return (
      <div className={styles.readout}>
        <p className={styles.readTitle}>{drag.task.title}</p>
        <p className={styles.numerals}>
          <Digits text={drag.start === null ? "--:--" : clockTime(drag.start)} styles={styles} />
        </p>
        <p className={styles.readNote} data-blocked={drag.reason !== null || undefined}>
          {drag.reason ??
            (drag.start === null
              ? drag.overWaiting
                ? "Off the ring"
                : "Bring it over the ring"
              : `until ${clockTime(drag.start + drag.task.minutes)}`)}
        </p>
      </div>
    )
  if (state.placing !== null)
    return (
      <div className={styles.readout}>
        <PlacingBar planner={planner} styles={styles} />
      </div>
    )
  const status = state.timer?.status
  const running = status === "running"
  const ended = status === "ended"
  const left = task === null ? 0 : remainingOf(task)
  return (
    <div className={styles.readout}>
      <p className={styles.readTitle}>{task?.title ?? "Nothing selected"}</p>
      <p
        className={styles.numerals}
        data-running={running || undefined}
        role={status === undefined ? undefined : "timer"}
      >
        <Digits text={status === undefined ? clockTime(now) : countdown(left)} styles={styles} />
      </p>
      <PlanProgress task={task} className={styles.readNote}>
        {ended
          ? "The time planned is up"
          : status === "paused"
            ? "left, paused"
            : running
              ? `left, until ${clockTime(now + left / 60)}`
              : task === null
                ? "Choose a task to focus on"
                : `${duration(Math.ceil(left / 60))} left to focus`}
      </PlanProgress>
      <div className={styles.controls}>
        <Button
          className={styles.primary}
          disabled={task === null}
          focusableWhenDisabled
          onClick={() => {
            if (task === null) return
            dispatch(
              running
                ? { type: "pause" }
                : ended
                  ? { type: "extend" }
                  : { type: "start", id: task.id },
            )
          }}
        >
          {running ? (
            <IconPlayerPauseFilled aria-hidden="true" size={18} />
          ) : ended ? (
            <IconPlus aria-hidden="true" size={18} />
          ) : (
            <IconPlayerPlayFilled aria-hidden="true" size={18} />
          )}
          {running
            ? "Pause"
            : ended
              ? "15 min more"
              : status === "paused"
                ? "Resume"
                : "Start focus"}
        </Button>
        <Button
          className={styles.secondary}
          disabled={state.timer === null}
          focusableWhenDisabled
          onClick={() => dispatch({ type: "stop" })}
        >
          <IconPlayerStopFilled aria-hidden="true" size={18} />
          Stop
        </Button>
      </div>
    </div>
  )
}

const Details = ({
  planner,
  onEdit,
  styles,
}: {
  readonly planner: Planner
  readonly onEdit: (task: Task) => void
  readonly styles: Styles
}) => {
  const { selected: task, dispatch } = planner
  if (task === null)
    return <p className={styles.quiet}>Select a task to turn the ring to it and see its details.</p>
  const icon = { "aria-hidden": true, size: 18, stroke: 1.75 } as const
  return (
    <div className={styles.details} data-category={task.category}>
      <div className={styles.detailsHead}>
        {symbol(task.category, styles)}
        <div>
          <h3>{task.title}</h3>
          <p>
            {categoryName(task.category)},{" "}
            {task.start === null ? duration(task.minutes) : spanOf(task.start, task.minutes)}
          </p>
        </div>
      </div>
      <p className={styles.detailsFocus}>
        <strong>{Math.floor(task.focused / 60)}</strong> of {task.minutes} min focused
        <span className={styles.line} aria-hidden="true">
          <span style={{ transform: `scaleX(${shareOf(task)})` }} />
        </span>
      </p>
      <div className={styles.actions}>
        <Button onClick={() => dispatch({ type: "toggleDone", id: task.id })}>
          <IconCheck {...icon} />
          {task.done ? "Reopen" : "Done"}
        </Button>
        <Button onClick={() => onEdit(task)}>
          <IconPencil {...icon} />
          Edit
        </Button>
        <Button onClick={() => dispatch({ type: "beginPlacing", id: task.id })}>
          {task.start === null ? (
            <IconCircleDashedPlus {...icon} />
          ) : (
            <IconRotateClockwise {...icon} />
          )}
          {task.start === null ? "Place on ring" : "Move"}
        </Button>
        <Button
          disabled={task.start === null}
          focusableWhenDisabled
          onClick={() => dispatch({ type: "unschedule", id: task.id })}
        >
          <IconArrowBackUp {...icon} />
          Off the ring
        </Button>
        <Button
          onClick={() => {
            dispatch({ type: "remove", id: task.id })
            focusUndo()
          }}
        >
          <IconTrash {...icon} />
          Remove
        </Button>
        {planner.state.timer !== null && planner.state.timer.taskId !== task.id ? (
          <Button onClick={() => dispatch({ type: "start", id: task.id })}>
            <IconPlayerPlayFilled aria-hidden="true" size={16} />
            Focus on this
          </Button>
        ) : null}
      </div>
    </div>
  )
}

const DayRing = ({ record, styles }: { readonly record: DayRecord; readonly styles: Styles }) => {
  const totals = totalsOf(record.tasks)
  return (
    <svg className={styles.weekRing} viewBox="0 0 120 120" aria-hidden="true">
      <circle className={styles.weekTrack} cx={60} cy={60} r={50} />
      <circle
        className={styles.weekShare}
        cx={60}
        cy={60}
        r={50}
        pathLength={1}
        style={{ "--share": totals.share } as CSSProperties}
      />
      <text x={60} y={60} dy="0.36em">
        {Math.round(totals.share * 100)}%
      </text>
    </svg>
  )
}

const DayDetail = ({ record, styles }: { readonly record: DayRecord; readonly styles: Styles }) => {
  const totals = totalsOf(record.tasks)
  const tasks = byStart(record.tasks)
  return (
    <div className={styles.dayDetail}>
      <div className={styles.dayFace}>
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
          <path className={styles.track} d={arcPath(DAY_START, DAY_END, RADIUS, 0)} />
          {tasks.map((task) => {
            const path = arcPath(task.start, task.start + task.minutes)
            return (
              <g key={task.id} className={styles.arc} data-category={task.category}>
                <path className={styles.arcBase} d={path} pathLength={1} />
                <path
                  className={styles.arcFocused}
                  d={path}
                  pathLength={1}
                  style={{ strokeDasharray: `${shareOf(task)} 2` }}
                  data-empty={task.focused === 0 || undefined}
                />
              </g>
            )
          })}
        </svg>
        <div className={styles.dayFigure}>
          <p>{duration(totals.focused)}</p>
          <p>
            focused of {duration(totals.planned)}
            {record.id === TODAY.id ? ", so far" : ""}
          </p>
        </div>
      </div>
      <div className={styles.dayTasks}>
        <h2>
          {record.weekday} {record.date}
          <span>
            {totals.done} of {totals.count} tasks done
          </span>
        </h2>
        <ol>
          {tasks.map((task) => (
            <li key={task.id} data-category={task.category}>
              {symbol(task.category, styles)}
              <span className={styles.dayTaskName}>
                {task.title}
                <small>
                  {spanOf(task.start, task.minutes)}, {categoryName(task.category)}
                </small>
              </span>
              <span className={styles.line} aria-hidden="true">
                <span style={{ transform: `scaleX(${shareOf(task)})` }} />
              </span>
              <span className={styles.dayTaskTime}>
                {Math.floor(task.focused / 60)} of {task.minutes} min
              </span>
              <span className={styles.dayTaskDone}>{task.done ? "Done" : "Left open"}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}

const Week = ({ planner, styles }: { readonly planner: Planner; readonly styles: Styles }) => {
  const { week } = planner
  const totals = weekTotals(week)
  const [day, setDay] = useState<string>("tue")
  return (
    <main className={styles.week}>
      <p className={styles.weekLead}>
        {duration(totals.focused)} focused of {duration(totals.planned)} planned in the past seven
        days, with {totals.done} of {totals.count} tasks done.
      </p>
      <Tabs.Root value={day} onValueChange={(value: string) => setDay(value)}>
        <Tabs.List className={styles.weekRow} aria-label="Days of the week">
          {week.map((record) => {
            const figures = totalsOf(record.tasks)
            return (
              <Tabs.Tab key={record.id} value={record.id} className={styles.weekDay}>
                <DayRing record={record} styles={styles} />
                <span className={styles.weekName}>
                  {record.short} {record.date}
                </span>
                <span className={styles.weekNote}>
                  <span className={styles.srOnly}>
                    {Math.round(figures.share * 100)}% of the plan,{" "}
                  </span>
                  {duration(figures.focused)}
                </span>
              </Tabs.Tab>
            )
          })}
        </Tabs.List>
        {week.map((record) => (
          <Tabs.Panel key={record.id} value={record.id} className={styles.weekPanel}>
            <DayDetail record={record} styles={styles} />
          </Tabs.Panel>
        ))}
      </Tabs.Root>
    </main>
  )
}

/** Nocturne: the day as a ring seen at night, which turns to the task that is chosen. */
export const NocturneVision = ({ fonts }: { readonly fonts: string }) => {
  const styles = composeStyles(vision, fonts)
  const planner = usePlanner()
  const { state, dispatch, scheduled, waiting, selected } = planner
  const [view, setView] = useHashView(["day", "week"], "day")
  const [editing, setEditing] = useState<Editing>(null)
  const dialRef = useRef<SVGSVGElement>(null)
  const listRef = useRef<HTMLElement>(null)
  const totals = totalsOf(state.tasks)

  // The ring turns to what is chosen or being placed, by the shorter way round.
  const placed =
    planner.placingTask !== null && state.placing !== null
      ? { start: state.placing.start, minutes: planner.placingTask.minutes }
      : selected?.start == null
        ? null
        : { start: selected.start, minutes: selected.minutes }
  const top = placed === null ? null : angleOf(placed.start + placed.minutes / 2)
  const [dial, setDial] = useState(() => ({ top, turn: top === null ? 0 : turnTo(0, top) }))
  if (top !== null && top !== dial.top) setDial({ top, turn: turnTo(dial.turn, top) })

  const { drag, ghostRef, source } = useTaskDrag({
    planner,
    locate: (x, y, grab) => {
      const box = dialRef.current?.getBoundingClientRect()
      const list = listRef.current?.getBoundingClientRect()
      if (box === undefined) return null
      const scale = SIZE / box.width
      const dx = (x - box.left) * scale - CENTRE
      const dy = (y - box.top) * scale - CENTRE
      const away = Math.hypot(dx, dy)
      if (away > RADIUS - 90 && away < CENTRE + 10) {
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI + 90
        return { minute: minuteAt(angle - dial.turn) - grab.task.minutes / 2 }
      }
      return list !== undefined &&
        x > list.left &&
        x < list.right &&
        y > list.top &&
        y < list.bottom
        ? "waiting"
        : null
    },
  })
  useRevealPlacing(planner)

  return (
    <div className={`${styles.theme} ${styles.root}`} data-view={view}>
      <Tabs.Root
        className={styles.frame}
        value={view}
        onValueChange={(value: "day" | "week") => setView(value)}
      >
        <header className={styles.header}>
          <div className={styles.date}>
            <h1>
              {TODAY.weekday} {TODAY.date} {TODAY.month}
            </h1>
            <p>
              {hoursFigure(totals.focused)} of {hoursFigure(totals.planned)} focused
            </p>
          </div>
          <Tabs.List className={styles.views} aria-label="View">
            <Tabs.Tab className={styles.view} value="day">
              Day
            </Tabs.Tab>
            <Tabs.Tab className={styles.view} value="week">
              Week
            </Tabs.Tab>
            <Tabs.Indicator className={styles.viewIndicator} />
          </Tabs.List>
          <Button className={styles.secondary} onClick={() => setEditing("new")}>
            <IconPlus aria-hidden="true" size={18} />
            Add task
          </Button>
        </header>

        <Tabs.Panel value="week" className={styles.panel}>
          <Week planner={planner} styles={styles} />
        </Tabs.Panel>

        <Tabs.Panel value="day" className={styles.panel}>
          <main className={styles.day}>
            <section
              ref={listRef}
              className={styles.waiting}
              aria-labelledby="waiting-title"
              data-target={(drag?.overWaiting && drag.task.start !== null) || undefined}
            >
              <h2 id="waiting-title">
                Unscheduled <span>{waiting.length}</span>
              </h2>
              {waiting.length === 0 ? (
                <p className={styles.quiet}>
                  Every task has its hour. Drag an arc here to take it off the ring.
                </p>
              ) : (
                <ul>
                  {waiting.map((task) => (
                    <li
                      key={task.id}
                      className={styles.row}
                      data-selected={selected?.id === task.id || undefined}
                      data-done={task.done || undefined}
                      data-dragging={drag?.task.id === task.id || undefined}
                      {...source(task, false)}
                    >
                      <Button
                        className={styles.rowMain}
                        data-focus-task={task.id}
                        aria-pressed={selected?.id === task.id}
                        onClick={() => dispatch({ type: "select", id: task.id })}
                      >
                        {symbol(task.category, styles)}
                        <span className={styles.rowTitle}>
                          {task.title}
                          <small>
                            {duration(task.minutes)}
                            <span className={styles.srOnly}>, {categoryName(task.category)}</span>
                            {task.done ? ", done" : ""}
                          </small>
                        </span>
                      </Button>
                      <Button
                        className={styles.iconButton}
                        aria-label={`Place ${task.title} on the ring`}
                        title="Place on the ring"
                        onClick={() => dispatch({ type: "beginPlacing", id: task.id })}
                      >
                        <IconCircleDashedPlus aria-hidden="true" size={20} stroke={1.5} />
                      </Button>
                      <span className={styles.grip} data-grip="" aria-hidden="true">
                        <IconGripVertical size={18} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <FastClock planner={planner} styles={styles} />
            </section>

            <section className={styles.face} aria-label="Ring and focus timer" data-preview="">
              <Dial
                planner={planner}
                drag={drag}
                source={source}
                styles={styles}
                dialRef={dialRef}
                turn={dial.turn}
              />
              <Readout planner={planner} drag={drag} styles={styles} />
            </section>

            <div className={styles.side}>
              <section className={styles.agenda} aria-labelledby="agenda-title">
                <h2 id="agenda-title">
                  Agenda <span>{scheduled.length}</span>
                </h2>
                <ol>
                  {scheduled.map((task, index) => {
                    const timed = state.timer?.taskId === task.id
                    return (
                      <li
                        key={task.id}
                        className={styles.item}
                        data-category={task.category}
                        data-selected={selected?.id === task.id || undefined}
                        data-done={task.done || undefined}
                      >
                        <Button
                          className={styles.itemMain}
                          data-focus-task={task.id}
                          aria-pressed={selected?.id === task.id}
                          onClick={() => dispatch({ type: "select", id: task.id })}
                        >
                          <span className={styles.number}>{index + 1}</span>
                          <span className={styles.itemTime}>{clockTime(task.start)}</span>
                          <span className={styles.itemTitle}>{task.title}</span>
                          {timed ? (
                            <span className={styles.itemTimer}>{countdown(remainingOf(task))}</span>
                          ) : null}
                        </Button>
                        <Button
                          className={styles.check}
                          aria-pressed={task.done}
                          aria-label={`${task.title} done`}
                          onClick={() => dispatch({ type: "toggleDone", id: task.id })}
                        >
                          <span>
                            {task.done ? (
                              <IconCheck aria-hidden="true" size={14} stroke={3} />
                            ) : null}
                          </span>
                        </Button>
                      </li>
                    )
                  })}
                </ol>
              </section>
              <section className={styles.panelBox} aria-label="Selected task">
                <Details key={selected?.id} planner={planner} onEdit={setEditing} styles={styles} />
              </section>
            </div>
          </main>
        </Tabs.Panel>
      </Tabs.Root>

      <div className={styles.toast}>
        <NoticeStrip planner={planner} styles={styles} />
      </div>

      {drag === null ? null : (
        <div
          ref={ghostRef}
          className={styles.ghost}
          style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }}
          aria-hidden="true"
        >
          <span
            className={styles.ghostChip}
            style={{ transform: drag.start === null ? undefined : "scale(0.86)" }}
          >
            {symbol(drag.task.category, styles)}
            {drag.task.title}
          </span>
        </div>
      )}

      <TaskDialog
        planner={planner}
        editing={editing}
        onClose={() => setEditing(null)}
        styles={styles}
        mark={(category) => symbol(category, styles)}
      />
    </div>
  )
}
