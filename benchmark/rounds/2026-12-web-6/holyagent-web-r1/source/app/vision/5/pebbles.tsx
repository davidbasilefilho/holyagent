"use client"

import {
  IconArrowsVertical,
  IconBasket,
  IconBottle,
  IconCalendarWeek,
  IconCheck,
  IconPencil,
  IconPlayerPlayFilled,
  IconPlus,
  IconRipple,
  IconRotate,
  IconTrash,
} from "@tabler/icons-react"
import {
  type CSSProperties,
  type PointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { CategoryIcon } from "@/lib/tide/category-icon"
import { CATEGORY_NAMES, TODAY } from "@/lib/tide/example"
import { cx, Hidden, MiniTimer, NoticeBar, PlaceBar, TipProvider } from "@/lib/tide/parts"
import {
  type CategoryId,
  clock,
  DAY_END,
  DAY_START,
  dayTotals,
  isScheduled,
  length,
  scheduled,
  type ScheduledTask,
  span,
  type Task,
  waiting,
} from "@/lib/tide/plan"
import { TaskDialog, useEditor } from "@/lib/tide/task-dialog"
import {
  placeSliderProps,
  type Placing,
  type Planner,
  removeTask,
  unscheduleTask,
  usePlacement,
  usePlanner,
} from "@/lib/tide/use-planner"
import { type DragPoint, useTaskDrag } from "@/lib/tide/use-task-drag"

import { fonts } from "./fonts"
import { Jar } from "./jar"
import { course, depth, HOUR, middle, pebbleShape, pebbleSize, STREAM_HEIGHT } from "./stream"
import { WeekStacks } from "./week-stacks"

import styles from "./pebbles.module.css"

const theme = cx(fonts, styles.theme)
const COURSE = course(-40, STREAM_HEIGHT + 60)
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, i) => DAY_START + i * 60)

/** The views a narrow screen slides between. A wide one shows them all at once. */
const VIEWS = [
  { id: "pile", name: "Pile", Icon: IconBasket },
  { id: "stream", name: "Stream", Icon: IconRipple },
  { id: "jar", name: "Jar", Icon: IconBottle },
  { id: "week", name: "Week", Icon: IconCalendarWeek },
] as const
type View = (typeof VIEWS)[number]["id"]

const contains = (element: HTMLElement | null, { x, y }: DragPoint) => {
  const box = element?.getBoundingClientRect()
  return box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
}

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** A pebble the size of its task, or of one size where it only stands for a category. */
function Stone({ task }: { readonly task: Task }) {
  const { width, height } = pebbleSize(task.duration)
  return (
    <span
      aria-hidden="true"
      className={styles.stone}
      data-category={task.category}
      style={{
        ...pebbleShape(task.id),
        "--w": width,
        "--h": height,
      }}
    >
      <CategoryIcon category={task.category} size={width > 70 ? 28 : width > 50 ? 22 : 18} />
      {task.done ? (
        <span className={styles.check}>
          <IconCheck size={13} stroke={4} />
        </span>
      ) : undefined}
    </span>
  )
}

function Dot({ category }: { readonly category: CategoryId }) {
  return (
    <span aria-hidden="true" className={styles.dot} data-category={category}>
      <CategoryIcon category={category} />
    </span>
  )
}

/** Vision 5. Tasks are pebbles: they wait in a pile, rest in the stream and fill the jar. */
export function Pebbles() {
  const planner = usePlanner()
  const { state, dispatch } = planner
  const placing = usePlacement(planner)
  const editor = useEditor()
  const [view, setView] = useState<View>("stream")
  const [returning, setReturning] = useState(false)
  const pile = useRef<HTMLElement>(null)
  const pileTab = useRef<HTMLButtonElement>(null)
  const flow = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const jar = useRef<HTMLDivElement>(null)

  const minutesAt = (point: DragPoint) => {
    const box = stage.current?.getBoundingClientRect()
    if (box === undefined || !contains(flow.current, point)) return null
    return DAY_START + ((point.top - box.top) / HOUR) * 60
  }
  const returns = (id: string, point: DragPoint) =>
    (contains(pile.current, point) || contains(pileTab.current, point)) &&
    state.tasks.some((task) => task.id === id && isScheduled(task))

  const { drag, ghostRef, grab } = useTaskDrag({
    // On a narrow screen a pebble taken from the pile goes to the stream with the view.
    onStart: () => setView("stream"),
    onOver: (id, point) => {
      placing.point(id, minutesAt(point))
      setReturning(returns(id, point))
    },
    onDrop: (id, point) => {
      setReturning(false)
      if (returns(id, point)) {
        placing.cancel()
        dispatch({ type: "unschedule", id })
        return true
      }
      const landed = placing.drop(id, minutesAt(point))
      if (!landed && waiting(state.tasks).some((task) => task.id === id)) setView("pile")
      return landed
    },
    onCancel: () => {
      setReturning(false)
      if (waiting(state.tasks).some((task) => task.id === drag?.id)) setView("pile")
      placing.cancel()
    },
    scroller: flow,
    settle: { duration: 560, easing: "cubic-bezier(0.3, 1.5, 0.5, 1)" },
  })
  const dragged = state.tasks.find(({ id }) => id === drag?.id)

  const now = state.now / 60
  const goTo = (minutes: number, behavior: ScrollBehavior) => {
    const element = flow.current
    if (element === null) return
    // A task that is under way is shown from its start.
    const current = scheduled(state.tasks).find(
      (task) => task.start <= minutes && minutes < task.start + task.duration,
    )
    const from = Math.min(
      depth(minutes) - element.clientHeight * 0.35,
      depth(current?.start ?? DAY_END) - 12,
    )
    element.scrollTo({ top: from, behavior })
  }
  const opened = useRef(false)
  useLayoutEffect(() => {
    if (!opened.current) goTo(now, "auto")
    opened.current = true
  })

  const kept = placing.placement?.mode === "keys" ? placing.placement.start : undefined
  useEffect(() => {
    const element = flow.current
    if (kept === undefined || element === null) return
    const y = depth(kept)
    if (y < element.scrollTop + 24 || y > element.scrollTop + element.clientHeight - 160)
      element.scrollTo({ top: y - element.clientHeight * 0.3 })
  }, [kept])

  const place = (id: string) => {
    setView("stream")
    placing.begin(id)
  }
  const go = (next: View) => {
    if (next !== "stream") placing.cancel()
    setView(next)
  }

  const sum = dayTotals(state.tasks)
  const selected = state.tasks.find(({ id }) => id === state.selected)
  const viewProps = (id: View) => ({
    className: cx(styles.view, styles[id]),
    "data-active": view === id ? "" : undefined,
  })

  return (
    <TipProvider>
      <div
        className={cx(theme, styles.root)}
        data-view={view}
        data-dragging={drag === null ? undefined : ""}
        style={{ "--view": VIEWS.findIndex(({ id }) => id === view) }}
      >
        <header className={styles.header}>
          <h1>
            <time dateTime={TODAY.iso}>
              {TODAY.weekday} <span className={styles.date}>{TODAY.day}</span> {TODAY.month}
            </time>
          </h1>
          <p className={styles.sum}>
            {length(Math.floor(sum.focused))} focused of {length(sum.planned)}, {sum.done} of{" "}
            {sum.count} done
          </p>
          <button type="button" className={styles.add} onClick={() => editor.add()}>
            <IconPlus aria-hidden="true" size={20} stroke={3} />
            <span>
              Add <span>task</span>
            </span>
          </button>
        </header>

        <main className={styles.main}>
          <div className={styles.track}>
            <section
              {...viewProps("pile")}
              ref={pile}
              aria-labelledby="pile-title"
              data-returning={returning ? "" : undefined}
            >
              <Pile planner={planner} grab={grab} held={drag?.id} />
            </section>

            <section {...viewProps("stream")} aria-labelledby="stream-title">
              <div className={styles.head}>
                <h2 id="stream-title">Stream</h2>
                <button
                  type="button"
                  className={styles.small}
                  onClick={() => goTo(now, calm() ? "auto" : "smooth")}
                >
                  Back to now
                </button>
              </div>
              <div ref={flow} className={styles.flow}>
                <div ref={stage} className={styles.stage} style={{ height: STREAM_HEIGHT }}>
                  <Stream
                    planner={planner}
                    placing={placing}
                    grab={grab}
                    held={drag?.id}
                    now={now}
                  />
                </div>
              </div>
            </section>

            <section {...viewProps("jar")} aria-label="Focus timer">
              <Jar planner={planner} panel={jar} />
            </section>

            <section {...viewProps("week")} aria-label="Weekly review">
              <WeekStacks />
            </section>
          </div>

          <div className={styles.deck}>
            {placing.placement?.mode === "keys" ? (
              <PlaceBar planner={planner} placing={placing} className={styles.placebar ?? ""} />
            ) : selected === undefined ? (
              <p className={styles.hint}>Pick a pebble to start, move or change it.</p>
            ) : (
              <Actions planner={planner} task={selected} place={place} edit={editor.edit} />
            )}
          </div>
        </main>

        <nav aria-label="Views" className={styles.bar}>
          {VIEWS.map(({ id, name, Icon }) => (
            <button
              key={id}
              ref={id === "pile" ? pileTab : undefined}
              type="button"
              aria-current={view === id ? "page" : undefined}
              data-returning={id === "pile" && returning ? "" : undefined}
              onClick={() => go(id)}
            >
              <Icon aria-hidden="true" size={22} />
              {name}
            </button>
          ))}
        </nav>

        {dragged === undefined || drag === null ? undefined : (
          <div ref={ghostRef} className={styles.ghost} style={{ width: drag.width }}>
            <Stone task={dragged} />
          </div>
        )}
        <MiniTimer planner={planner} watch={jar} className={styles.mini ?? ""} />
        <NoticeBar planner={planner} className={styles.notice ?? ""} />
        <TaskDialog
          planner={planner}
          editor={editor}
          mark={Dot}
          styles={{
            backdrop: cx(theme, styles.backdrop),
            popup: cx(theme, styles.dialog),
            menu: cx(theme, styles.menu),
          }}
        />
      </div>
    </TipProvider>
  )
}

/** Slides the items of a list to their new places when others leave or join. */
const useShift = (list: RefObject<HTMLElement | null>) => {
  const places = useRef(new Map<string, { readonly left: number; readonly top: number }>())
  useLayoutEffect(() => {
    const next = new Map<string, { readonly left: number; readonly top: number }>()
    for (const item of list.current?.children ?? []) {
      if (!(item instanceof HTMLElement) || item.dataset.item === undefined) continue
      const { offsetLeft: left, offsetTop: top } = item
      const before = places.current.get(item.dataset.item)
      next.set(item.dataset.item, { left, top })
      if (before === undefined || calm()) continue
      if (before.left === left && before.top === top) continue
      item.animate(
        [
          { transform: `translate(${before.left - left}px, ${before.top - top}px)` },
          { transform: "none" },
        ],
        { duration: 620, easing: "cubic-bezier(0.3, 1.45, 0.5, 1)" },
      )
    }
    places.current = next
  })
}

interface GrabProps {
  readonly planner: Planner
  readonly grab: (event: PointerEvent<HTMLElement>, id: string) => void
  /** The task that is being dragged. */
  readonly held: string | undefined
}

function Pile({ planner, grab, held }: GrabProps) {
  const { state, dispatch } = planner
  const tasks = waiting(state.tasks)
  const list = useRef<HTMLUListElement>(null)
  useShift(list)
  return (
    <>
      <div className={styles.head}>
        <h2 id="pile-title">Pile</h2>
        <span>{tasks.length} waiting</span>
      </div>
      {tasks.length === 0 ? (
        <p className={styles.empty}>The pile is gone. Every pebble is in the stream.</p>
      ) : (
        <ul ref={list} className={styles.pebbles}>
          {tasks.map((task) => (
            <li key={task.id} data-item={task.id}>
              <button
                type="button"
                className={styles.loose}
                data-rest={task.id}
                data-focus-task={task.id}
                data-held={held === task.id ? "" : undefined}
                aria-pressed={state.selected === task.id}
                onPointerDown={(event) => grab(event, task.id)}
                onClick={() => dispatch({ type: "select", id: task.id })}
              >
                <Stone task={task} />
                <span className={styles.label}>
                  <strong>{task.title}</strong>
                  {task.done ? <Hidden>, done</Hidden> : undefined}
                  <span>{length(task.duration)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/** Which bank a pebble's card stands on: the one the stream bends away from. */
const bankOf = (y: number) => (middle(y) < 50 ? "right" : "left")
const heart = (task: ScheduledTask) => depth(task.start) + pebbleSize(task.duration).height / 2

/** The hours go on the free bank, so no card ever covers one. */
const hourBank = (hour: number, tasks: ReadonlyArray<ScheduledTask>) => {
  const y = depth(hour)
  const free = bankOf(y) === "right" ? "left" : "right"
  const crowded = tasks.some(
    (task) => bankOf(heart(task)) === free && Math.abs(heart(task) - y) < 44,
  )
  return crowded ? bankOf(y) : free
}

interface StreamProps extends GrabProps {
  readonly placing: Placing
  readonly now: number
}

function Stream({ planner, placing, grab, held, now }: StreamProps) {
  const { state, dispatch } = planner
  const { placement } = placing
  const tasks = scheduled(state.tasks)
  const target = state.tasks.find(({ id }) => id === placement?.id)
  const minute = Math.floor(now)
  return (
    <>
      <svg
        aria-hidden="true"
        className={styles.water}
        viewBox={`0 0 100 ${STREAM_HEIGHT}`}
        preserveAspectRatio="none"
        height={STREAM_HEIGHT}
      >
        <path d={COURSE} className={styles.banks} />
        <path d={COURSE} className={styles.bed} />
        <path d={COURSE} className={styles.current} />
        {tasks.map((task) => (
          <g key={task.id}>
            <path
              d={course(
                depth(task.start) + 26,
                Math.max(depth(task.start + task.duration) - 26, depth(task.start) + 27),
              )}
              className={styles.wake}
            />
            {task.focused === 0 ? undefined : (
              <path
                d={course(
                  depth(task.start) + 26,
                  Math.max(
                    depth(task.start) + 27,
                    depth(task.start + Math.min(task.duration, task.focused / 60)) - 26,
                  ),
                )}
                className={styles.deep}
              />
            )}
          </g>
        ))}
      </svg>
      {HOURS.filter((hour) => Math.abs(hour - now) > 14).map((hour) => (
        <span
          key={hour}
          aria-hidden="true"
          className={styles.hour}
          data-bank={hourBank(hour, tasks)}
          style={{ top: depth(hour), "--x": middle(depth(hour)) }}
        >
          {clock(hour)}
        </span>
      ))}
      <span
        aria-hidden="true"
        className={styles.now}
        data-bank={bankOf(depth(now)) === "right" ? "left" : "right"}
        style={{ top: depth(now), "--x": middle(depth(now)) }}
      >
        <span>{clock(minute)}</span>
      </span>

      <ol aria-label="Scheduled tasks">
        {tasks.map((task) => (
          <li key={task.id} className={styles.berth} style={berth(task.start, task.duration)}>
            <button
              type="button"
              className={styles.resting}
              data-rest={task.id}
              data-focus-task={task.id}
              data-held={held === task.id ? "" : undefined}
              data-running={
                state.timer?.running === true && state.timer.id === task.id ? "" : undefined
              }
              aria-pressed={state.selected === task.id}
              onPointerDown={(event) => grab(event, task.id)}
              onClick={() => dispatch({ type: "select", id: task.id })}
            >
              <Stone task={task} />
              <Tag start={task.start} task={task} />
            </button>
          </li>
        ))}
      </ol>

      {placement === null || target === undefined ? undefined : (
        <div className={styles.berth} style={berth(placement.start, target.duration)}>
          <div
            {...(placement.mode === "keys"
              ? placeSliderProps(placing, target.title, target.duration)
              : {})}
            className={styles.preview}
            data-blocked={placement.blocker === null ? undefined : ""}
            style={{ borderRadius: pebbleShape(target.id).borderRadius }}
          >
            <Tag start={placement.start} task={target} note={placement.blocker} />
          </div>
        </div>
      )}
    </>
  )
}

/** Where a pebble rests: its top at the hour it starts, in the middle of the stream. */
const berth = (start: number, duration: number): CSSProperties => {
  const { width, height } = pebbleSize(duration)
  const y = depth(start) + height / 2
  return { top: depth(start), "--x": middle(y), "--w": width, "--h": height }
}

interface TagProps {
  readonly start: number
  readonly task: Task
  /** What to say in place of the title. */
  readonly note?: string | null
}

/** The card on the bank that names a pebble. */
function Tag({ start, task, note = null }: TagProps) {
  const y = depth(start) + pebbleSize(task.duration).height / 2
  return (
    <span
      className={styles.tag}
      data-bank={bankOf(y)}
      data-slim={task.duration === 15 ? "" : undefined}
    >
      <strong>{note ?? task.title}</strong>
      {task.done ? <Hidden>, done</Hidden> : undefined}
      <span>{span(start, task.duration)}</span>
    </span>
  )
}

interface ActionsProps {
  readonly planner: Planner
  readonly task: Task
  readonly place: (id: string) => void
  readonly edit: (task: Task) => void
}

/** What can be done with the selected pebble, in a place of its own so nothing else moves. */
function Actions({ planner, task, place, edit }: ActionsProps) {
  const { state, dispatch } = planner
  const timed = state.timer?.id === task.id
  return (
    <fieldset className={styles.actions} aria-label={`Actions for ${task.title}`}>
      <p>
        <strong>{task.title}</strong>
        <span>
          {CATEGORY_NAMES[task.category]},{" "}
          {isScheduled(task) ? span(task.start, task.duration) : length(task.duration)}
        </span>
      </p>
      <div>
        <button
          type="button"
          onClick={() => dispatch({ type: "complete", id: task.id, done: !task.done })}
        >
          {task.done ? (
            <IconRotate aria-hidden="true" size={22} />
          ) : (
            <IconCheck aria-hidden="true" size={22} />
          )}
          {task.done ? "Reopen" : "Done"}
        </button>
        {task.done || timed ? undefined : (
          <button type="button" onClick={() => dispatch({ type: "start", id: task.id })}>
            <IconPlayerPlayFilled aria-hidden="true" size={22} />
            Focus
          </button>
        )}
        <button type="button" onClick={() => place(task.id)}>
          <IconArrowsVertical aria-hidden="true" size={22} />
          {isScheduled(task) ? "Move" : "Place"}
        </button>
        {isScheduled(task) ? (
          <button type="button" onClick={() => unscheduleTask(planner, task.id)}>
            <IconBasket aria-hidden="true" size={22} />
            To pile
          </button>
        ) : undefined}
        <button type="button" onClick={() => edit(task)}>
          <IconPencil aria-hidden="true" size={22} />
          Edit
        </button>
        <button type="button" onClick={() => removeTask(planner, task.id)}>
          <IconTrash aria-hidden="true" size={22} />
          Remove
        </button>
      </div>
    </fieldset>
  )
}
