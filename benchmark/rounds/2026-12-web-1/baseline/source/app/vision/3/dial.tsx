"use client"

import {
  IconCheck,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
} from "@tabler/icons-react"
import { useEffect, useState, type MouseEvent, type PointerEventHandler, type RefObject } from "react"

import {
  allRuns,
  categoryLabel,
  formatClock,
  formatDuration,
  formatTimer,
  layoutLanes,
  minuteOfDay,
  scheduledTasks,
  sessionElapsedMs,
  taskProgress,
  taskRemainingMs,
  todayTotals,
  useTide,
  type DragPreview,
  type HandleProps,
  type ScheduleDrag,
  type Task,
  type TimelineWindow,
} from "../../../lib/tide"
import { useEbb } from "./context"
import styles from "./dial.module.css"
import { CATEGORY_TONE, CENTER, R, angleOf, polar, ringPath, sectorPath, wavePath } from "./geometry"

const HOURS = Array.from({ length: 24 }, (_, hour) => {
  const point = polar(R.labels, angleOf(hour * 60))
  return { hour, x: Math.round(point.x * 10) / 10, y: Math.round(point.y * 10) / 10 }
})

const TICKS = (() => {
  let d = ""
  for (let index = 0; index < 96; index += 1) {
    const angle = angleOf(index * 15)
    const inner = index % 4 === 0 ? R.tickInner : index % 2 === 0 ? R.tickInner + 6 : R.tickInner + 10
    const a = polar(inner, angle)
    const b = polar(R.tickOuter, angle)
    d += `M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}`
  }
  return d
})()

const BAND = ringPath(R.bandInner, R.bandOuter)
const WAKE = ringPath(R.wakeInner, R.wakeOuter)
const WAVE_FRONT = wavePath(2000, 500, 16, 760)
const WAVE_BACK = wavePath(2000, 400, 11, 760)
/** Degrees left open at each end of an arc, so that neighbours read as separate. */
const ARC_GAP = 0.45

interface DialProps {
  readonly svgRef: RefObject<SVGSVGElement | null>
  readonly now: number | null
  readonly window: TimelineWindow
  readonly drag: ScheduleDrag
}

/** The day as a 24-hour dial: tasks as arcs on the ring, the now hand, focus runs, water in the middle. */
export function Dial({ svgRef, now, window, drag }: DialProps) {
  const { state } = useTide()
  const ui = useEbb()
  const intro = useIntro()
  const nowMinute = now === null ? null : minuteOfDay(now)
  const tasks = scheduledTasks(state.tasks)
  const lanes = layoutLanes(tasks)
  const runs = allRuns(state, now)
  const focus = state.focus
  const focusTask = focus === null ? undefined : state.tasks.find((task) => task.id === focus.taskId)
  const preview = drag.preview

  let level: number
  let over = false
  if (focusTask !== undefined) {
    level = taskProgress(focusTask, focus, now)
    over = taskRemainingMs(focusTask, focus, now) < 0
  } else {
    const totals = todayTotals(state, now)
    level = totals.plannedMinutes > 0 ? Math.min(1, totals.focusedMinutes / totals.plannedMinutes) : 0
  }
  const shown = 0.06 + level * 0.88
  const surface = CENTER + R.water - shown * R.water * 2

  const first = tasks[0]
  const last = tasks.at(-1)
  const summary =
    first === undefined || last === undefined
      ? "Day dial. Nothing is scheduled yet."
      : `Day dial. ${tasks.length} ${tasks.length === 1 ? "task" : "tasks"} between ${formatClock(first.start)} ` +
        `and ${formatClock(last.start + last.duration)}.` +
        (nowMinute === null ? "" : ` Now ${formatClock(nowMinute)}.`) +
        " The list of today’s tasks follows."

  return (
    <div className={styles.dial} data-dragging={preview?.mode === "pointer" || undefined}>
      <svg ref={svgRef} viewBox="0 0 1000 1000" className={styles.svg} role="img" aria-label={summary}>
        <defs>
          <radialGradient id="ebb-basin" cx="50%" cy="38%" r="70%">
            <stop offset="0%" stopColor="#0d4766" />
            <stop offset="100%" stopColor="#05223a" />
          </radialGradient>
          <linearGradient id="ebb-water" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#167487" />
            <stop offset="35%" stopColor="#0d5268" />
            <stop offset="100%" stopColor="#093b52" />
          </linearGradient>
          <clipPath id="ebb-water-clip">
            <circle cx={CENTER} cy={CENTER} r={R.water} />
          </clipPath>
        </defs>

        <circle cx={CENTER} cy={CENTER} r={R.dropOuter - 2} className={styles.face} />
        <path
          d={sectorPath(R.wakeInner - 8, R.dropOuter - 2, angleOf(window.end), angleOf(window.start + 1440))}
          className={styles.night}
        />
        <path d={BAND} className={styles.band} fillRule="evenodd" />
        <path d={WAKE} className={styles.wake} fillRule="evenodd" />
        {nowMinute !== null && nowMinute > window.start && (
          <path
            d={sectorPath(R.bandInner, R.bandOuter, angleOf(window.start), angleOf(Math.min(nowMinute, window.end)))}
            className={styles.past}
          />
        )}
        <path d={TICKS} className={styles.ticks} />
        {HOURS.map(({ hour, x, y }) => (
          <text
            key={hour}
            x={x}
            y={y}
            className={styles.hour}
            data-cardinal={hour % 6 === 0 || undefined}
            data-third={hour % 3 === 0 || undefined}
            data-night={hour * 60 < window.start || hour * 60 > window.end || undefined}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {hour}
          </text>
        ))}

        {runs.map((run, index) => (
          <path
            key={`${run.from}-${index}`}
            d={sectorPath(R.wakeInner + 2, R.wakeOuter - 2, angleOf(run.from), angleOf(Math.max(run.to, run.from + 0.5)))}
            className={styles.run}
            data-live={(index === runs.length - 1 && focus?.status === "running") || undefined}
          />
        ))}
        {focus?.status === "running" && runs.length > 0 && <RunHead minute={runs.at(-1)!.to} />}

        <g>
          {tasks.map((task, index) => {
            const placement = lanes.get(task.id) ?? { lane: 0, lanes: 1 }
            const width = (R.bandOuter - R.bandInner) / placement.lanes
            const split = placement.lanes > 1 ? 2.5 : 0
            const outer = R.bandOuter - placement.lane * width - split
            const inner = outer - width + split * 2
            return (
              <Arc
                key={task.id}
                task={task}
                inner={inner}
                outer={outer}
                delay={intro ? 380 + index * 70 : 0}
                handle={drag.handleProps(task)}
                selected={ui.selectedId === task.id}
                focused={focus?.taskId === task.id}
                progress={focus?.taskId === task.id ? taskProgress(task, focus, now) : 0}
                lifted={preview?.taskId === task.id}
                onSelect={() => ui.select(task.id)}
              />
            )
          })}
        </g>

        {preview?.start != null && (
          <g className={styles.turn} style={{ transform: `rotate(${angleOf(preview.start)}deg)` }} data-quick="">
            <path
              d={sectorPath(R.bandInner - 6, R.bandOuter + 6, 0, preview.task.duration / 4)}
              className={styles.slot}
            />
          </g>
        )}

        <circle cx={CENTER} cy={CENTER} r={R.water} fill="url(#ebb-basin)" />
        <g clipPath="url(#ebb-water-clip)">
          <g
            className={styles.water}
            data-still={focus?.status !== "running" || undefined}
            style={{ transform: `translateY(${surface.toFixed(1)}px)` }}
          >
            <g className={styles.waveBack}>
              <path d={WAVE_BACK} transform="translate(0 -12)" />
            </g>
            <g className={styles.waveFront} data-over={over || undefined}>
              <path d={WAVE_FRONT} fill="url(#ebb-water)" />
            </g>
          </g>
        </g>
        <circle cx={CENTER} cy={CENTER} r={R.water} className={styles.rim} />

        {nowMinute !== null && (
          <g className={styles.hand} style={{ transform: `rotate(${angleOf(nowMinute).toFixed(2)}deg)` }}>
            <line x1={CENTER} y1={CENTER - R.water - 4} x2={CENTER} y2={CENTER - R.tickOuter - 2} />
            <circle cx={CENTER} cy={CENTER - R.tickOuter - 14} r={8} />
          </g>
        )}
      </svg>
      <DialCentre now={now} nowMinute={nowMinute} preview={preview} tasks={tasks} />
    </div>
  )
}

/** True for the first moments after mount, so that arcs rise in one after another only on arrival. */
function useIntro(): boolean {
  const [intro, setIntro] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setIntro(false), 1600)
    return () => clearTimeout(timer)
  }, [])
  return intro
}

function RunHead({ minute }: { readonly minute: number }) {
  const point = polar((R.wakeInner + R.wakeOuter) / 2, angleOf(minute))
  return <circle cx={point.x} cy={point.y} r={9} className={styles.runHead} />
}

interface ArcProps {
  readonly task: Task & { readonly start: number }
  readonly inner: number
  readonly outer: number
  readonly delay: number
  readonly handle: HandleProps
  readonly selected: boolean
  readonly focused: boolean
  readonly progress: number
  readonly lifted: boolean
  readonly onSelect: () => void
}

/**
 * A task on the ring. The arc is drawn from the top and turned into place, so moving a task swings it round
 * the dial. Pointer only: the list beside the dial holds the keyboard handle of the same task.
 */
function Arc({ task, inner, outer, delay, handle, selected, focused, progress, lifted, onSelect }: ArcProps) {
  const sweep = task.duration / 4
  const from = ARC_GAP
  const to = Math.max(from + 0.3, sweep - ARC_GAP)
  const onPointerDown = handle.onPointerDown as unknown as PointerEventHandler<SVGPathElement>
  const onClick = (event: MouseEvent<SVGPathElement>) => {
    handle.onClick(event as unknown as MouseEvent<HTMLElement>)
    if (!event.defaultPrevented) onSelect()
  }
  return (
    <g className={styles.turn} style={{ transform: `rotate(${angleOf(task.start)}deg)` }}>
      <g className={styles.rise} style={delay > 0 ? { animationDelay: `${delay}ms` } : undefined}>
        <path
          d={sectorPath(inner, outer, from, to)}
          className={styles.arc}
          fill={CATEGORY_TONE[task.category]}
          data-done={task.done || undefined}
          data-selected={selected || undefined}
          data-focused={focused || undefined}
          data-lifted={lifted || undefined}
          aria-hidden="true"
          onPointerDown={onPointerDown}
          onClick={onClick}
        >
          <title>{`${task.title}, ${formatClock(task.start)} to ${formatClock(task.start + task.duration)}`}</title>
        </path>
        {focused && progress > 0 && (
          <path d={sectorPath(inner, outer, from, from + (to - from) * progress)} className={styles.progress} />
        )}
      </g>
    </g>
  )
}

interface CentreProps {
  readonly now: number | null
  readonly nowMinute: number | null
  readonly preview: DragPreview | null
  readonly tasks: readonly (Task & { readonly start: number })[]
}

/** What sits in the water: a drop readout while moving, the timer while focusing, or the task at hand. */
function DialCentre({ now, nowMinute, preview, tasks }: CentreProps) {
  const { state } = useTide()
  const ui = useEbb()
  const focus = state.focus

  if (preview !== null && preview.start !== null) {
    return (
      <div className={styles.centre}>
        <div className={styles.centreInner} key="preview">
          <p className={styles.label}>{preview.task.start === null ? "Place at" : "Move to"}</p>
          <p className={styles.bigTime}>{formatClock(preview.start)}</p>
          <p className={styles.sub}>until {formatClock(preview.start + preview.task.duration)}</p>
          <p className={styles.title}>{preview.task.title}</p>
        </div>
      </div>
    )
  }

  const focusTask = focus === null ? undefined : state.tasks.find((task) => task.id === focus.taskId)
  if (focus !== null && focusTask !== undefined) {
    const running = focus.status === "running"
    const remaining = taskRemainingMs(focusTask, focus, now)
    return (
      <div className={styles.centre}>
        <div className={styles.centreInner} key={`focus-${focusTask.id}`} data-paused={!running || undefined}>
          <p className={styles.label}>
            <span className={styles.pulse} aria-hidden="true" />
            {running ? "Focusing" : "Paused"}
          </p>
          <p className={styles.title}>{focusTask.title}</p>
          <p className={styles.timer}>
            <span className="sr-only">Session time </span>
            {formatTimer(sessionElapsedMs(focus, now))}
          </p>
          <p className={styles.sub} data-over={remaining < 0 || undefined}>
            {remaining >= 0 ? `${formatTimer(remaining)} left` : `${formatTimer(-remaining)} over plan`}
          </p>
          <div className={styles.controls}>
            <button
              type="button"
              className={styles.control}
              data-primary=""
              aria-label={running ? "Pause focus" : "Resume focus"}
              onClick={running ? ui.pauseFocus : ui.resumeFocus}
            >
              {running ? (
                <IconPlayerPauseFilled aria-hidden="true" size={18} />
              ) : (
                <IconPlayerPlayFilled aria-hidden="true" size={18} />
              )}
            </button>
            <button
              type="button"
              className={styles.control}
              aria-label={`Mark ${focusTask.title} done and stop focus`}
              onClick={() => ui.toggleDone(focusTask)}
            >
              <IconCheck aria-hidden="true" size={18} stroke={2} />
            </button>
            <button type="button" className={styles.control} aria-label="Stop focus" onClick={ui.stopFocus}>
              <IconPlayerStopFilled aria-hidden="true" size={16} />
            </button>
          </div>
        </div>
      </div>
    )
  }

  const selected = ui.selectedId === null ? undefined : state.tasks.find((task) => task.id === ui.selectedId)
  let task: Task | undefined = selected
  let label = "Selected"
  if (task === undefined && nowMinute !== null) {
    task = tasks.find((entry) => !entry.done && entry.start + entry.duration > nowMinute)
    label = task !== undefined && task.start !== null && task.start <= nowMinute ? "Now" : "Up next"
  }

  if (task !== undefined) {
    const chosen = task
    return (
      <div className={styles.centre}>
        <div className={styles.centreInner} key={`task-${chosen.id}`}>
          <p className={styles.label}>{chosen.done ? "Done" : label}</p>
          <p className={styles.title} data-large="">
            {chosen.title}
          </p>
          <p className={styles.sub}>
            {chosen.start === null
              ? `Unscheduled, ${formatDuration(chosen.duration)}`
              : `${formatClock(chosen.start)} – ${formatClock(chosen.start + chosen.duration)}`}
            <span className={styles.subMuted}> {categoryLabel(chosen.category)}</span>
          </p>
          <button type="button" className={styles.start} onClick={() => ui.startFocus(chosen)}>
            <IconPlayerPlayFilled aria-hidden="true" size={14} />
            {chosen.done ? "Focus again" : "Start focus"}
            <span className="sr-only"> on {chosen.title}</span>
          </button>
        </div>
      </div>
    )
  }

  const totals = todayTotals(state, now)
  return (
    <div className={styles.centre}>
      <div className={styles.centreInner} key="summary">
        <p className={styles.label}>Today’s tide</p>
        <p className={styles.bigTime}>{formatDuration(totals.focusedMinutes)}</p>
        <p className={styles.sub}>focused of {formatDuration(totals.plannedMinutes)} planned</p>
        <p className={styles.subMuted}>
          {totals.tasksDone} of {totals.tasksTotal} tasks done
        </p>
      </div>
    </div>
  )
}
