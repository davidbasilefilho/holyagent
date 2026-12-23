"use client"

import { Button } from "@base-ui/react/button"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconBook2,
  IconBottle,
  IconBrush,
  IconCalendarWeek,
  IconCheck,
  IconFileText,
  IconFriends,
  IconLeaf,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRipple,
  IconStack2,
  IconTargetArrow,
} from "@tabler/icons-react"
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import {
  CATEGORIES,
  type CategoryId,
  categoryName,
  DAY_END,
  DAY_START,
  type Task,
  TODAY,
} from "../../../lib/tide/data"
import {
  type DragState,
  type Grab,
  prefersReducedMotion,
  previewOf,
  useRevealPlacing,
  useTaskDrag,
} from "../../../lib/tide/drag"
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
import {
  JAR_BOTTOM,
  JAR_PLACES,
  JAR_TOP,
  leanAt,
  minutesPerPebble,
  outlineOf,
  STREAM_PATH,
  swayAt,
} from "./shapes"

import vision from "./pebbles.module.css"

const SPAN = DAY_END - DAY_START
const HOURS = Array.from({ length: SPAN / 60 }, (_, index) => DAY_START + index * 60)
const SPRING = "cubic-bezier(0.34, 1.56, 0.64, 1)"

/** The smallest height of a row in the pile, in pixels; the CSS holds the same number. */
const ROW = 48

type View = "pile" | "stream" | "jar" | "week"
const VIEWS: ReadonlyArray<View> = ["pile", "stream", "jar", "week"]

const topOf = (minute: number) => `${((minute - DAY_START) / SPAN) * 100}%`

/** Numbers for the CSS to draw with. */
const vars = (values: Readonly<Record<`--${string}`, string | number>>) => values as CSSProperties

const ICONS = {
  make: IconBrush,
  people: IconFriends,
  admin: IconFileText,
  learn: IconBook2,
  self: IconLeaf,
} as const

const CategoryIcon = ({
  category,
  size,
}: {
  readonly category: CategoryId
  readonly size: number
}) => {
  const Icon = ICONS[category]
  return <Icon aria-hidden="true" size={size} stroke={2} />
}

/** Slides the children of a list to their new places when others leave it or come to it. */
const useShift = (list: RefObject<HTMLElement | null>) => {
  const seen = useRef<{ width: number; at: Map<string, { x: number; y: number }> } | null>(null)
  useLayoutEffect(() => {
    const element = list.current
    if (element === null) {
      seen.current = null
      return
    }
    const last = seen.current
    const width = element.clientWidth
    const at = new Map<string, { x: number; y: number }>()
    for (const child of element.children) {
      if (!(child instanceof HTMLElement)) continue
      const id = child.dataset["shift"]
      if (id === undefined) continue
      const place = { x: child.offsetLeft, y: child.offsetTop }
      at.set(id, place)
      const from = last?.width === width ? last.at.get(id) : undefined
      if (from === undefined || (from.x === place.x && from.y === place.y)) continue
      if (prefersReducedMotion()) continue
      child.animate(
        [
          { transform: `translate(${from.x - place.x}px, ${from.y - place.y}px)` },
          { transform: "none" },
        ],
        { duration: 480, easing: SPRING },
      )
    }
    seen.current = { width, at }
  })
}

/** A pebble as large as its task is long, with how much of it has been focused as its wet part. */
const Pebble = ({
  task,
  styles,
  grip = false,
}: {
  readonly task: Task
  readonly styles: Styles
  readonly grip?: boolean
}) => (
  <span
    className={styles.pebble}
    data-category={task.category}
    data-done={task.done || undefined}
    data-grip={grip ? "" : undefined}
    style={{ borderRadius: outlineOf(task.id) }}
    aria-hidden="true"
  >
    <span className={styles.wet} style={{ transform: `scaleY(${shareOf(task)})` }} />
    {task.done ? (
      <IconCheck size={18} stroke={3} />
    ) : (
      <CategoryIcon category={task.category} size={task.minutes < 30 ? 16 : 20} />
    )}
  </span>
)

const PileRow = ({
  task,
  planner,
  source,
  lifted,
  styles,
}: {
  readonly task: Task
  readonly planner: Planner
  readonly source: ReturnType<typeof useTaskDrag>["source"]
  readonly lifted: boolean
  readonly styles: Styles
}) => {
  const { dispatch, selected } = planner
  return (
    <li
      className={`${styles.sized} ${styles.pileRow}`}
      style={vars({ "--m": task.minutes })}
      data-shift={task.id}
      data-lifted={lifted || undefined}
      data-selected={selected?.id === task.id || undefined}
      {...source(task, false)}
    >
      <Button
        className={styles.pileMain}
        data-focus-task={task.id}
        aria-pressed={selected?.id === task.id}
        onClick={() => dispatch({ type: "select", id: task.id })}
      >
        <span className={styles.pilePebble}>
          <Pebble task={task} styles={styles} grip />
        </span>
        <span className={styles.card}>
          <span className={styles.cardTitle} data-done={task.done || undefined}>
            {task.title}
          </span>
          <span className={styles.cardMeta}>
            {duration(task.minutes)}
            <span className={styles.srOnly}>
              , {categoryName(task.category)}
              {task.done ? ", done" : ""}
            </span>
          </span>
        </span>
      </Button>
      <Button
        className={styles.bead}
        aria-label={`Set ${task.title} in the stream`}
        title="Set in the stream"
        onClick={() => dispatch({ type: "beginPlacing", id: task.id })}
      >
        <IconTargetArrow aria-hidden="true" size={18} />
      </Button>
    </li>
  )
}

const RestingPebble = ({
  task,
  planner,
  source,
  lifted,
  styles,
}: {
  readonly task: ScheduledTask
  readonly planner: Planner
  readonly source: ReturnType<typeof useTaskDrag>["source"]
  readonly lifted: boolean
  readonly styles: Styles
}) => {
  const { dispatch, selected, state } = planner
  const picked = selected?.id === task.id
  const running = state.timer?.taskId === task.id && state.timer.status === "running"
  return (
    <li
      className={`${styles.sized} ${styles.resting}`}
      style={{
        ...vars({ "--m": task.minutes, "--s": swayAt(task.start + task.minutes / 2) }),
        top: topOf(task.start),
      }}
      data-shift={task.id}
      data-day-task={task.id}
      data-lifted={lifted || undefined}
      data-selected={picked || undefined}
      data-running={running || undefined}
      data-short={task.minutes < 30 || undefined}
      {...source(task, true)}
    >
      <Button
        className={styles.restingMain}
        data-focus-task={task.id}
        aria-pressed={picked}
        onClick={() => dispatch({ type: "select", id: task.id })}
      >
        {/* A finger first picks a pebble up with a tap, so a swipe over the stream still scrolls. */}
        <Pebble task={task} styles={styles} grip={picked} />
        <span className={styles.card}>
          <span className={styles.cardTitle} data-done={task.done || undefined}>
            {task.title}
          </span>
          <span className={styles.cardMeta}>
            {spanOf(task.start, task.minutes)}
            <span className={styles.srOnly}>
              , {categoryName(task.category)}, {Math.floor(task.focused / 60)} of {task.minutes} min
              focused{task.done ? ", done" : ""}
            </span>
          </span>
        </span>
      </Button>
      <Button
        className={styles.bead}
        aria-pressed={task.done}
        aria-label={`${task.title} done`}
        title={task.done ? "Not done yet" : "Done"}
        onClick={() => dispatch({ type: "toggleDone", id: task.id })}
      >
        <IconCheck aria-hidden="true" size={16} stroke={3} />
      </Button>
    </li>
  )
}

/** The jar: the task's pebbles settle in it one by one and the water rises around them. */
const Jar = ({
  task,
  running,
  styles,
}: {
  readonly task: Task | null
  readonly running: boolean
  readonly styles: Styles
}) => {
  const clip = useId()
  const share = task === null ? 0 : shareOf(task)
  const places =
    task === null
      ? []
      : JAR_PLACES.slice(0, Math.ceil(task.minutes / minutesPerPebble(task.minutes)))
  const settled = running || share > 0 ? Math.max(1, Math.ceil(share * places.length)) : 0
  return (
    <svg
      className={styles.jar}
      viewBox="0 0 220 246"
      data-running={running || undefined}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clip}>
          <path d={JAR_INSIDE} />
        </clipPath>
      </defs>
      <path className={styles.glass} d={JAR_INSIDE} />
      <g clipPath={`url(#${clip})`}>
        <g
          className={styles.level}
          style={{
            transform: `translateY(${share === 0 ? JAR_BOTTOM + 10 : JAR_BOTTOM - share * (JAR_BOTTOM - JAR_TOP)}px)`,
          }}
        >
          <path className={styles.waveBack} d={WAVE} />
          <path className={styles.wave} d={WAVE} />
        </g>
        {places.map((place, index) => (
          <g
            key={`${place.x}-${place.y}`}
            transform={`translate(${place.x} ${place.y}) rotate(${place.turn})`}
          >
            {index < settled ? (
              <ellipse
                key={task?.id}
                className={styles.settled}
                data-category={task?.category}
                style={{ animationDelay: `${running ? 0 : index * 60}ms` }}
                rx="20"
                ry="13.5"
              />
            ) : (
              <ellipse className={styles.awaited} rx="19" ry="12.5" />
            )}
          </g>
        ))}
      </g>
      <path className={styles.outline} d={JAR_INSIDE} />
      <path className={styles.shine} d="M38 92C36 100 36 118 36 150" />
      <rect className={styles.rim} x="48" y="10" width="124" height="20" rx="10" />
    </svg>
  )
}

const JAR_INSIDE =
  "M62 28C62 48 22 50 22 86L22 204Q22 236 54 236L166 236Q198 236 198 204L198 86C198 50 158 48 158 28Z"

/** One crest every 110 units, wide enough to slide by one crest without showing an end. */
const WAVE = `M-110 0${"q27.5 -9 55 0t55 0".repeat(4)}V200H-110Z`

/** The time left, in digits that each hop as they change. */
const Numerals = ({ text, styles }: { readonly text: string; readonly styles: Styles }) => (
  <p className={styles.numerals} role="timer" aria-label="Time left">
    <span className={styles.srOnly}>{text}</span>
    <span aria-hidden="true">
      {text.split("").map((digit, index) => (
        // The place of a digit is what identifies it; a new digit in it hops in.
        // oxlint-disable-next-line react/no-array-index-key
        <span key={`${index}-${digit}`} data-colon={digit === ":" || undefined}>
          {digit}
        </span>
      ))}
    </span>
  </p>
)

const JarPanel = ({
  planner,
  onEdit,
  styles,
}: {
  readonly planner: Planner
  readonly onEdit: (task: Task) => void
  readonly styles: Styles
}) => {
  const { state, dispatch, focusTask: focus, selected, now } = planner
  const { timer } = state
  const running = timer?.status === "running"
  const ended = timer?.status === "ended"
  const other = focus !== null && selected !== null && selected.id !== focus.id
  const left = focus === null ? 0 : remainingOf(focus)
  return (
    <>
      <PlanProgress task={focus} className={styles.jarStage}>
        <Jar task={focus} running={running} styles={styles} />
      </PlanProgress>
      <div className={styles.jarCard}>
        <h3 className={styles.jarTask} tabIndex={-1} data-focus-task={focus?.id}>
          {focus === null ? "Pick a pebble to focus on" : focus.title}
        </h3>
        <Numerals text={focus === null ? "00:00" : countdown(left)} styles={styles} />
        <p className={styles.jarNote}>
          {focus === null
            ? "Its pebbles settle here while the timer runs."
            : ended
              ? "The time planned is up."
              : running
                ? `Ends at ${clockTime(now + left / 60)}, ${minutesPerPebble(focus.minutes)} min a pebble`
                : `${Math.floor(focus.focused / 60)} of ${focus.minutes} min, ${minutesPerPebble(focus.minutes)} min a pebble`}
        </p>
        <div className={styles.jarActions}>
          <Button
            className={styles.primary}
            disabled={focus === null}
            focusableWhenDisabled
            onClick={() => {
              if (focus === null) return
              dispatch(
                running
                  ? { type: "pause" }
                  : ended
                    ? { type: "extend" }
                    : { type: "start", id: focus.id },
              )
            }}
          >
            {running ? (
              <IconPlayerPause aria-hidden="true" size={20} />
            ) : ended ? (
              <IconPlus aria-hidden="true" size={20} />
            ) : (
              <IconPlayerPlay aria-hidden="true" size={20} />
            )}
            {running ? "Pause" : ended ? "15 min more" : timer === null ? "Start" : "Go on"}
          </Button>
          <Button
            className={styles.secondary}
            disabled={timer === null}
            focusableWhenDisabled
            onClick={() => dispatch({ type: "stop" })}
          >
            <IconPlayerStop aria-hidden="true" size={20} />
            Stop
          </Button>
        </div>
      </div>
      {selected === null ? null : (
        <div className={styles.picked}>
          {other ? (
            <p className={styles.pickedTitle}>
              {selected.title}
              <span>
                {selected.start === null ? "In the pile" : spanOf(selected.start, selected.minutes)}
              </span>
            </p>
          ) : null}
          <div className={styles.pickedActions}>
            {other ? (
              <Button
                className={`${styles.secondary} ${styles.full}`}
                onClick={() => dispatch({ type: "start", id: selected.id })}
              >
                Put this in the jar
              </Button>
            ) : null}
            <Button
              className={styles.secondary}
              onClick={() => dispatch({ type: "toggleDone", id: selected.id })}
            >
              {selected.done ? "Not done" : "Done"}
            </Button>
            <Button className={styles.secondary} onClick={() => onEdit(selected)}>
              Edit
            </Button>
            <Button
              className={styles.secondary}
              onClick={() => dispatch({ type: "beginPlacing", id: selected.id })}
            >
              {selected.start === null ? "Set" : "Move"}
            </Button>
            <Button
              className={styles.secondary}
              disabled={selected.start === null}
              focusableWhenDisabled
              onClick={() => dispatch({ type: "unschedule", id: selected.id })}
            >
              To pile
            </Button>
            <Button
              className={styles.secondary}
              onClick={() => {
                dispatch({ type: "remove", id: selected.id })
                focusUndo()
              }}
            >
              Remove
            </Button>
          </div>
        </div>
      )}
      <FastClock planner={planner} styles={styles} />
    </>
  )
}

const WeekPanel = ({ planner, styles }: { readonly planner: Planner; readonly styles: Styles }) => {
  const { week } = planner
  const [dayId, setDayId] = useState<string>("tue")
  const totals = weekTotals(week)
  const record = week.find((entry) => entry.id === dayId) ?? week[0]
  const day = totalsOf(record?.tasks ?? [])
  return (
    <>
      <p className={styles.weekSum}>
        <strong>{totals.done}</strong> of {totals.count} done,{" "}
        <strong>{hoursFigure(totals.focused)}</strong> focused
      </p>
      <ToggleGroup
        className={styles.stacks}
        aria-label="Days"
        value={[dayId]}
        onValueChange={([next]) => {
          if (next !== undefined) setDayId(next)
        }}
      >
        {week.map((entry) => {
          const figures = totalsOf(entry.tasks)
          // The widest pebbles lie at the bottom; what was planned but not done floats on top.
          const pebbles = entry.tasks
            .filter((task) => task.start !== null)
            .toSorted((a, b) => Number(a.done) - Number(b.done) || a.minutes - b.minutes)
          return (
            <Toggle key={entry.id} value={entry.id} className={styles.stack}>
              <span className={styles.stackPile} aria-hidden="true">
                {pebbles.map((task) => (
                  <span
                    key={task.id}
                    className={styles.stackPebble}
                    data-category={task.category}
                    data-planned={!task.done || undefined}
                    style={{ ...vars({ "--m": task.minutes }), borderRadius: outlineOf(task.id) }}
                  >
                    {task.done ? <CategoryIcon category={task.category} size={12} /> : null}
                  </span>
                ))}
              </span>
              <span className={styles.stackDay}>
                {entry.short} <strong>{entry.date}</strong>
              </span>
              <span className={styles.srOnly}>
                , {figures.done} of {figures.count} done
              </span>
            </Toggle>
          )
        })}
      </ToggleGroup>
      {record === undefined ? null : (
        <div className={styles.dayCard}>
          <h3>
            {record.weekday} {record.date}
            {record.id === TODAY.id ? ", so far" : ""}
          </h3>
          <p>
            {hoursFigure(day.focused)} of {hoursFigure(day.planned)} focused, {day.done} of{" "}
            {day.count} done
          </p>
          <ul>
            {record.tasks
              .filter((task) => task.start !== null)
              .map((task) => (
                <li key={task.id}>
                  <span
                    className={styles.dot}
                    data-category={task.category}
                    data-planned={!task.done || undefined}
                  >
                    <CategoryIcon category={task.category} size={14} />
                  </span>
                  <span className={styles.dayTask}>
                    {task.title}
                    <span className={styles.srOnly}>{task.done ? ", done" : ", not done"}</span>
                  </span>
                  <span className={styles.dayMinutes}>{hoursFigure(task.minutes)}</span>
                </li>
              ))}
          </ul>
        </div>
      )}
      <ul className={styles.key} aria-label="Categories">
        {CATEGORIES.map(({ id, name }) => (
          <li key={id}>
            <span className={styles.dot} data-category={id}>
              <CategoryIcon category={id} size={14} />
            </span>
            {name}
          </li>
        ))}
        <li>
          <span className={styles.dot} data-planned="" />
          Not done
        </li>
      </ul>
    </>
  )
}

const Panel = ({
  id,
  title,
  note,
  view,
  children,
  styles,
  panelRef,
  tool,
  target = false,
}: {
  readonly id: View
  readonly title: string
  readonly note: string
  readonly view: View
  readonly children: ReactNode
  readonly styles: Styles
  readonly panelRef?: RefObject<HTMLElement | null>
  readonly tool?: ReactNode
  readonly target?: boolean
}) => (
  <section
    ref={panelRef}
    className={styles.panel}
    data-panel={id}
    data-current={view === id || undefined}
    data-target={target || undefined}
    aria-labelledby={`${id}-title`}
  >
    <div className={styles.panelHead}>
      <h2 id={`${id}-title`}>{title}</h2>
      <span>{note}</span>
      {tool}
    </div>
    {children}
  </section>
)

const Ghost = ({
  drag,
  ghostRef,
  styles,
}: {
  readonly drag: DragState
  readonly ghostRef: RefObject<HTMLDivElement | null>
  readonly styles: Styles
}) => (
  <div
    ref={ghostRef}
    className={styles.ghost}
    style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }}
    aria-hidden="true"
  >
    <div
      className={`${styles.sized} ${styles.held}`}
      style={vars({ "--m": drag.task.minutes, "--row": `${drag.height}px` })}
      data-from-pile={drag.task.start === null || undefined}
    >
      <Pebble task={drag.task} styles={styles} />
      <span className={styles.heldCard} data-blocked={drag.reason !== null || undefined}>
        {drag.reason ??
          (drag.start === null
            ? drag.overWaiting
              ? "Back to the pile"
              : drag.task.title
            : spanOf(drag.start, drag.task.minutes))}
      </span>
    </div>
  </div>
)

/** Pebbles and Jar: tasks as pebbles in a pile, a stream, a jar of focus and a week of stacks. */
export const PebbleVision = ({ fonts }: { readonly fonts: string }) => {
  const styles = composeStyles(vision, fonts)
  const planner = usePlanner()
  const { state, scheduled, waiting, now } = planner
  const [view, setView] = useHashView(["stream", "pile", "jar", "week"], "stream")
  const [editing, setEditing] = useState<Editing>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const pileRef = useRef<HTMLElement>(null)
  const pileListRef = useRef<HTMLUListElement>(null)
  const streamListRef = useRef<HTMLUListElement>(null)
  const running = state.timer?.status === "running"
  const totals = totalsOf(state.tasks)

  const { drag, ghostRef, source } = useTaskDrag({
    planner,
    scroller: () => scrollRef.current,
    landing: { duration: 460, easing: SPRING },
    locate: (x: number, y: number, grab: Grab) => {
      const pile = pileRef.current?.getBoundingClientRect()
      if (pile !== undefined && x > pile.left && x < pile.right && y > pile.top && y < pile.bottom)
        return "waiting"
      const track = trackRef.current?.getBoundingClientRect()
      const frame = scrollRef.current?.getBoundingClientRect()
      if (track === undefined || frame === undefined) return null
      if (x < frame.left || x > frame.right || y < frame.top - 24 || y > frame.bottom + 24)
        return null
      const height = (grab.task.minutes / SPAN) * track.height
      const top = y - grab.y + (grab.fromDay ? 0 : (Math.max(ROW, height) - height) / 2)
      return { minute: DAY_START + ((top - track.top) / track.height) * SPAN }
    },
    onDragStart: () => setView("stream"),
  })
  const preview = previewOf(planner, drag)
  const placingId = state.placing?.taskId

  useShift(pileListRef)
  useShift(streamListRef)
  useRevealPlacing(planner)

  const showNow = (behavior: ScrollBehavior) => {
    const scroller = scrollRef.current
    const track = trackRef.current
    if (scroller === null || track === null) return
    const at = ((planner.now - DAY_START) / SPAN) * track.offsetHeight
    scroller.scrollTo({
      top: at - scroller.clientHeight * 0.3,
      behavior: prefersReducedMotion() ? "instant" : behavior,
    })
  }
  const nowRef = useRef(showNow)
  useEffect(() => {
    nowRef.current("instant")
  }, [])

  // On a phone a pebble is placed in the stream's own view, whichever view it was picked from.
  const setViewRef = useRef(setView)
  useEffect(() => {
    if (placingId !== undefined) setViewRef.current("stream")
  }, [placingId])

  const tabs = [
    { id: "pile", label: "Pile", note: String(waiting.length), Icon: IconStack2 },
    { id: "stream", label: "Stream", note: clockTime(now), Icon: IconRipple },
    {
      id: "jar",
      label: "Jar",
      note: planner.focusTask === null ? "Empty" : countdown(remainingOf(planner.focusTask)),
      Icon: IconBottle,
    },
    {
      id: "week",
      label: "Week",
      note: hoursFigure(weekTotals(planner.week).focused),
      Icon: IconCalendarWeek,
    },
  ] as const

  return (
    <div className={`${styles.theme} ${styles.root}`}>
      <header className={styles.header}>
        <h1>
          {TODAY.weekday} {TODAY.date} {TODAY.month}
        </h1>
        <p className={styles.sum}>
          {totals.done} of {totals.count} done, {hoursFigure(totals.focused)} of{" "}
          {hoursFigure(totals.planned)} focused
        </p>
        <Button className={styles.primary} onClick={() => setEditing("new")}>
          <IconPlus aria-hidden="true" size={20} stroke={2.5} />
          Add task
        </Button>
      </header>

      <main className={styles.deckFrame}>
        <div className={styles.deck} style={vars({ "--view": VIEWS.indexOf(view) })}>
          <Panel
            id="pile"
            title="Pile"
            note={`${waiting.length} waiting, ${duration(waiting.reduce((sum, t) => sum + t.minutes, 0))}`}
            view={view}
            styles={styles}
            panelRef={pileRef}
            target={drag !== null && drag.overWaiting && drag.task.start !== null}
          >
            {waiting.length === 0 ? (
              <p className={styles.empty}>
                The pile is empty. Add a task, or bring a pebble back from the stream.
              </p>
            ) : (
              <ul className={styles.pile} ref={pileListRef}>
                {waiting.map((task) => (
                  <PileRow
                    key={task.id}
                    task={task}
                    planner={planner}
                    source={source}
                    lifted={drag?.task.id === task.id || placingId === task.id}
                    styles={styles}
                  />
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            id="stream"
            title="Stream"
            note={running ? `Focusing at ${clockTime(now)}` : `It is ${clockTime(now)}`}
            view={view}
            styles={styles}
            tool={
              <Button className={styles.nowButton} onClick={() => showNow("smooth")}>
                Now
              </Button>
            }
          >
            <div className={styles.scroll} ref={scrollRef}>
              <div className={styles.track} ref={trackRef} data-running={running || undefined}>
                <svg
                  className={styles.water}
                  viewBox={`-1 0 2 ${SPAN}`}
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path className={styles.bank} d={STREAM_PATH} />
                  <path className={styles.bed} d={STREAM_PATH} />
                  <path className={styles.current} d={STREAM_PATH} />
                </svg>
                {HOURS.map((hour) => (
                  <span
                    key={hour}
                    className={styles.hour}
                    data-hidden={Math.abs(hour - now) < 14 || undefined}
                    style={{
                      ...vars({ "--s": swayAt(hour), "--d": leanAt(hour) }),
                      top: topOf(hour),
                    }}
                  >
                    {clockTime(hour)}
                  </span>
                ))}
                <span
                  className={styles.now}
                  data-running={running || undefined}
                  style={{ ...vars({ "--s": swayAt(now), "--d": leanAt(now) }), top: topOf(now) }}
                >
                  <span>
                    <span className={styles.srOnly}>Now </span>
                    {clockTime(now)}
                  </span>
                </span>
                <ul aria-label="Tasks in the stream" ref={streamListRef}>
                  {scheduled.map((task) => (
                    <RestingPebble
                      key={task.id}
                      task={task}
                      planner={planner}
                      source={source}
                      lifted={drag?.task.id === task.id || placingId === task.id}
                      styles={styles}
                    />
                  ))}
                </ul>
                {preview === null ? null : (
                  <span
                    className={`${styles.sized} ${styles.preview}`}
                    data-preview=""
                    data-blocked={preview.reason !== null || undefined}
                    style={{
                      ...vars({
                        "--m": preview.task.minutes,
                        "--s": swayAt(preview.start + preview.task.minutes / 2),
                      }),
                      top: topOf(preview.start),
                    }}
                    aria-hidden="true"
                  >
                    <span
                      className={styles.previewPebble}
                      style={{ borderRadius: outlineOf(preview.task.id) }}
                    />
                    {drag === null ? (
                      <span className={styles.previewTime}>
                        {spanOf(preview.start, preview.task.minutes)}
                      </span>
                    ) : null}
                  </span>
                )}
              </div>
            </div>
          </Panel>

          <Panel
            id="jar"
            title="Jar"
            note={
              running
                ? "Filling"
                : state.timer?.status === "paused"
                  ? "Paused"
                  : state.timer?.status === "ended"
                    ? "Full"
                    : "Resting"
            }
            view={view}
            styles={styles}
          >
            <JarPanel planner={planner} onEdit={setEditing} styles={styles} />
          </Panel>

          <Panel
            id="week"
            title="Last week"
            note={`9 to ${TODAY.date} ${TODAY.month}`}
            view={view}
            styles={styles}
          >
            <WeekPanel planner={planner} styles={styles} />
          </Panel>
        </div>
      </main>

      <div className={styles.foot}>
        <PlacingBar planner={planner} styles={styles} />
        <NoticeStrip planner={planner} styles={styles} />
      </div>

      <nav className={styles.tabs} aria-label="Views">
        {tabs.map(({ id, label, note, Icon }) => (
          <Button
            key={id}
            className={styles.tab}
            aria-current={view === id ? "page" : undefined}
            data-running={(running && id === "jar") || undefined}
            onClick={() => setView(id)}
          >
            <Icon aria-hidden="true" size={22} />
            <span>{label}</span>
            <span className={styles.tabNote}>{note}</span>
          </Button>
        ))}
      </nav>

      {drag === null ? null : <Ghost drag={drag} ghostRef={ghostRef} styles={styles} />}

      <TaskDialog
        planner={planner}
        editing={editing}
        onClose={() => setEditing(null)}
        styles={styles}
        mark={(category) => (
          <span className={styles.dot} data-category={category} aria-hidden="true">
            <CategoryIcon category={category} size={14} />
          </span>
        )}
      />
    </div>
  )
}
