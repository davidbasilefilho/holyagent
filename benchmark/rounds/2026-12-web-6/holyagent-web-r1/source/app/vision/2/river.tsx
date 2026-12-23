"use client"

import {
  IconArrowsHorizontal,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRipple,
  IconRotate,
  IconTrash,
  IconWaveSine,
} from "@tabler/icons-react"
import { type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react"

import { CategoryIcon } from "@/lib/tide/category-icon"
import { TODAY } from "@/lib/tide/example"
import {
  cx,
  Digits,
  FastSwitch,
  Hidden,
  IconButton,
  MiniTimer,
  NoticeBar,
  PlaceBar,
  TipProvider,
} from "@/lib/tide/parts"
import {
  type CategoryId,
  clock,
  countdown,
  DAY_END,
  DAY_START,
  dayTotals,
  isScheduled,
  length,
  progress,
  remaining,
  scheduled,
  share,
  span,
  type Task,
  waiting,
} from "@/lib/tide/plan"
import { focusSubject } from "@/lib/tide/planner"
import { TaskDialog, useEditor } from "@/lib/tide/task-dialog"
import {
  focusSoon,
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
import { WeekSheet } from "./week-sheet"

import styles from "./river.module.css"

const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 }, (_, i) => DAY_START + i * 60)

/** A stretch of the day as a length along the river: `--hour` is how wide an hour is. */
const along = (minutes: number) => `calc(var(--hour) * ${minutes / 60})`

const theme = cx(fonts, styles.theme)

const contains = (element: HTMLElement | null, { x, y }: DragPoint) => {
  const box = element?.getBoundingClientRect()
  return box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
}

export function Tint({ category }: { readonly category: CategoryId }) {
  return (
    <span aria-hidden="true" className={styles.tint} data-category={category}>
      <CategoryIcon category={category} />
    </span>
  )
}

const smooth = (): ScrollBehavior =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"

/** Vision 2. The day as a river: tasks float along the hours, and focus fills a band with water. */
export function River() {
  const planner = usePlanner()
  const { state, dispatch } = planner
  const placing = usePlacement(planner)
  const editor = useEditor()
  const [review, setReview] = useState(false)
  const [returning, setReturning] = useState(false)
  const shelf = useRef<HTMLElement>(null)
  const flow = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)

  const minutesAt = (point: DragPoint) => {
    const box = track.current?.getBoundingClientRect()
    if (box === undefined || !contains(flow.current, point)) return null
    return DAY_START + ((point.left - box.left) / box.width) * (DAY_END - DAY_START)
  }
  const returns = (id: string, point: DragPoint) =>
    contains(shelf.current, point) &&
    state.tasks.some((task) => task.id === id && isScheduled(task))

  const { drag, ghostRef, grab } = useTaskDrag({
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
      return placing.drop(id, minutesAt(point))
    },
    onCancel: () => {
      setReturning(false)
      placing.cancel()
    },
    target: flow,
    scroller: flow,
    axis: "x",
    settle: { duration: 620, easing: "cubic-bezier(0.25, 0.1, 0.15, 1)" },
  })
  const dragged = state.tasks.find(({ id }) => id === drag?.id)

  const now = state.now / 60
  const goTo = (minutes: number, behavior: ScrollBehavior) => {
    const element = flow.current
    if (element === null) return
    const at = (time: number) => ((time - DAY_START) / (DAY_END - DAY_START)) * element.scrollWidth
    // A task that is under way is shown from its start, so its name is in view.
    const current = scheduled(state.tasks).find(
      (task) => task.start <= minutes && minutes < task.start + task.duration,
    )
    const left = Math.min(
      at(minutes) - element.clientWidth * 0.3,
      at(current?.start ?? DAY_END) - 16,
    )
    element.scrollTo({ left: Math.max(left, at(minutes) - element.clientWidth * 0.8), behavior })
  }
  const drift = (direction: 1 | -1) =>
    flow.current?.scrollBy({
      left: direction * flow.current.clientWidth * 0.7,
      behavior: smooth(),
    })

  // The river opens with now a third of the way in.
  const opened = useRef(false)
  useLayoutEffect(() => {
    if (!opened.current) goTo(now, "auto")
    opened.current = true
  })

  const kept = placing.placement?.mode === "keys" ? placing.placement.start : undefined
  useEffect(() => {
    if (kept === undefined) return
    const element = flow.current
    if (element === null) return
    const x = ((kept - DAY_START) / (DAY_END - DAY_START)) * element.scrollWidth
    if (x < element.scrollLeft + 40 || x > element.scrollLeft + element.clientWidth * 0.7)
      element.scrollTo({ left: x - element.clientWidth * 0.3 })
  }, [kept])

  const sum = dayTotals(state.tasks)
  const selected = state.tasks.find(({ id }) => id === state.selected)

  return (
    <TipProvider>
      <div className={cx(theme, styles.root)} data-dragging={drag === null ? undefined : ""}>
        <header className={styles.header}>
          <div className={styles.heading}>
            <h1>
              <time dateTime={TODAY.iso}>
                {TODAY.weekday} {TODAY.day} {TODAY.month}
              </time>
            </h1>
            <button type="button" className={styles.outlined} onClick={() => setReview(true)}>
              <IconWaveSine aria-hidden="true" size={20} />
              Weekly review
            </button>
          </div>
          <div className={styles.line} aria-hidden="true">
            <span style={{ transform: `scaleX(${share(sum)})` }} />
          </div>
          <div className={styles.under}>
            <p>
              <strong>{length(Math.floor(sum.focused))}</strong> focused of {length(sum.planned)}{" "}
              planned
            </p>
            <div className={styles.steer}>
              <button type="button" onClick={() => drift(-1)}>
                <IconChevronLeft aria-hidden="true" size={20} />
                Earlier
              </button>
              <button type="button" onClick={() => goTo(now, smooth())}>
                Now
              </button>
              <button type="button" onClick={() => drift(1)}>
                Later
                <IconChevronRight aria-hidden="true" size={20} />
              </button>
            </div>
          </div>
        </header>

        <main>
          <section className={styles.river} aria-label="Today on the water">
            <div ref={flow} className={styles.flow}>
              <div ref={track} className={styles.track}>
                <Water planner={planner} />
                {HOURS.map((hour) => (
                  <span
                    key={hour}
                    aria-hidden="true"
                    className={styles.hour}
                    style={{ left: along(hour - DAY_START) }}
                  >
                    {clock(hour)}
                  </span>
                ))}
                <Afloat planner={planner} placing={placing} grab={grab} held={drag?.id} />
                <div
                  aria-hidden="true"
                  className={styles.now}
                  data-running={state.timer?.running === true ? "" : undefined}
                  style={{ transform: `translateX(${along(now - DAY_START)})` }}
                >
                  <span>{clock(Math.floor(now))}</span>
                </div>
              </div>
            </div>
            <div className={styles.deck}>
              {placing.placement?.mode === "keys" ? (
                <PlaceBar planner={planner} placing={placing} className={styles.placebar ?? ""} />
              ) : selected !== undefined && isScheduled(selected) ? (
                <TaskActions
                  key={selected.id}
                  planner={planner}
                  task={selected}
                  place={placing.begin}
                  edit={editor.edit}
                />
              ) : undefined}
            </div>
          </section>

          <div className={styles.bank}>
            <section
              ref={shelf}
              className={styles.shelf}
              aria-labelledby="shelf-title"
              data-returning={returning ? "" : undefined}
            >
              <div className={styles.shelfhead}>
                <h2 id="shelf-title">On the bank</h2>
                <button type="button" className={styles.outlined} onClick={() => editor.add()}>
                  <IconPlus aria-hidden="true" size={20} />
                  Add task
                </button>
              </div>
              <Chips planner={planner} grab={grab} held={drag?.id} />
              <div className={styles.shelfdeck}>
                {selected === undefined || isScheduled(selected) ? (
                  <p>Drag a task onto the water, or select it for more.</p>
                ) : (
                  <TaskActions
                    key={selected.id}
                    planner={planner}
                    task={selected}
                    place={placing.begin}
                    edit={editor.edit}
                  />
                )}
              </div>
            </section>
            <FocusCard planner={planner} />
          </div>
        </main>

        {dragged === undefined || drag === null ? undefined : (
          <div ref={ghostRef} className={styles.ghost} style={{ width: drag.width }}>
            <Tint category={dragged.category} />
            <span>
              <strong>{dragged.title}</strong>
              {placing.placement === null
                ? length(dragged.duration)
                : span(placing.placement.start, dragged.duration)}
            </span>
          </div>
        )}
        <NoticeBar planner={planner} className={styles.notice ?? ""} />
        <WeekSheet open={review} onOpenChange={setReview} theme={theme} />
        <TaskDialog
          planner={planner}
          editor={editor}
          mark={Tint}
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

/** The water of the day: two slow waves, and deeper water where the day has been focused. */
function Water({ planner }: { readonly planner: Planner }) {
  return (
    <div aria-hidden="true" className={styles.water}>
      <span className={styles.swell} />
      <span className={styles.surface} />
      {scheduled(planner.state.tasks)
        .filter((task) => task.focused > 0)
        .map((task) => (
          <span
            key={task.id}
            className={styles.deep}
            style={{
              left: along(task.start - DAY_START),
              width: along(Math.min(task.duration, task.focused / 60)),
            }}
          />
        ))}
    </div>
  )
}

interface GrabProps {
  readonly planner: Planner
  readonly grab: (event: PointerEvent<HTMLElement>, id: string) => void
  /** The task that is being dragged. */
  readonly held: string | undefined
}

function Afloat({ planner, placing, grab, held }: GrabProps & { readonly placing: Placing }) {
  const { state, dispatch } = planner
  const { placement } = placing
  const target = state.tasks.find(({ id }) => id === placement?.id)
  return (
    <>
      <ol className={styles.blocks} aria-label="Scheduled tasks">
        {scheduled(state.tasks).map((task) => (
          <li
            key={task.id}
            className={styles.berth}
            style={{ left: along(task.start - DAY_START), width: along(task.duration) }}
          >
            <button
              type="button"
              className={styles.block}
              data-rest={task.id}
              data-focus-task={task.id}
              data-slim={task.duration === 15 ? "" : undefined}
              data-done={task.done ? "" : undefined}
              data-held={held === task.id ? "" : undefined}
              aria-pressed={state.selected === task.id}
              onPointerDown={(event) => grab(event, task.id)}
              onClick={() => dispatch({ type: "select", id: task.id })}
            >
              <span className={styles.top}>
                <Tint category={task.category} />
                <span className={styles.when}>{span(task.start, task.duration)}</span>
              </span>
              <span className={styles.title}>{task.title}</span>
              {task.done ? <Hidden>, done</Hidden> : undefined}
            </button>
          </li>
        ))}
      </ol>
      {placement === null || target === undefined ? undefined : (
        <div
          {...(placement.mode === "keys"
            ? placeSliderProps(placing, target.title, target.duration)
            : {})}
          className={styles.preview}
          data-blocked={placement.blocker === null ? undefined : ""}
          style={{
            width: along(target.duration),
            transform: `translateX(${along(placement.start - DAY_START)})`,
          }}
        >
          <span className={styles.when}>{span(placement.start, target.duration)}</span>
          <strong>{placement.blocker ?? target.title}</strong>
        </div>
      )}
    </>
  )
}

function Chips({ planner, grab, held }: GrabProps) {
  const { state, dispatch } = planner
  const tasks = waiting(state.tasks)
  if (tasks.length === 0)
    return <p className={styles.empty}>The bank is clear. Everything is on the water.</p>
  return (
    <ul className={styles.chips}>
      {tasks.map((task) => (
        <li key={task.id}>
          <button
            type="button"
            className={styles.chip}
            data-rest={task.id}
            data-focus-task={task.id}
            data-done={task.done ? "" : undefined}
            data-held={held === task.id ? "" : undefined}
            aria-pressed={state.selected === task.id}
            onPointerDown={(event) => grab(event, task.id)}
            onClick={() => dispatch({ type: "select", id: task.id })}
          >
            <Tint category={task.category} />
            <span className={styles.title}>{task.title}</span>
            {task.done ? <Hidden>, done</Hidden> : undefined}
            <span className={styles.when}>{length(task.duration)}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

interface TaskActionsProps {
  readonly planner: Planner
  readonly task: Task
  readonly place: (id: string) => void
  readonly edit: (task: Task) => void
}

/** The actions of the selected task, in a row kept free for them. */
function TaskActions({ planner, task, place, edit }: TaskActionsProps) {
  const { state, dispatch } = planner
  const afloat = isScheduled(task)
  const tip = cx(theme, styles.tip)
  return (
    <fieldset className={styles.actions} aria-label={`Actions for ${task.title}`}>
      <button
        type="button"
        onClick={() => dispatch({ type: "complete", id: task.id, done: !task.done })}
      >
        {task.done ? (
          <IconRotate aria-hidden="true" size={18} />
        ) : (
          <IconCheck aria-hidden="true" size={18} />
        )}
        {task.done ? "Reopen" : "Done"}
      </button>
      {task.done || state.timer?.id === task.id ? undefined : (
        <button type="button" onClick={() => dispatch({ type: "start", id: task.id })}>
          <IconPlayerPlayFilled aria-hidden="true" size={16} />
          Start focus
        </button>
      )}
      <button type="button" onClick={() => place(task.id)}>
        <IconArrowsHorizontal aria-hidden="true" size={18} />
        {afloat ? "Move" : "Set afloat"}
      </button>
      {afloat ? (
        <button type="button" onClick={() => unscheduleTask(planner, task.id)}>
          <IconRipple aria-hidden="true" size={18} />
          To the bank
        </button>
      ) : undefined}
      <IconButton
        label="Edit"
        subject={task.title}
        tip={tip}
        icon={<IconPencil aria-hidden="true" size={18} />}
        onClick={() => edit(task)}
      />
      <IconButton
        label="Remove"
        subject={task.title}
        tip={tip}
        icon={<IconTrash aria-hidden="true" size={18} />}
        onClick={() => removeTask(planner, task.id)}
      />
    </fieldset>
  )
}

function FocusCard({ planner }: { readonly planner: Planner }) {
  const { state, dispatch } = planner
  const task = focusSubject(state)
  const { timer } = state
  const card = useRef<HTMLDivElement>(null)
  const running = timer?.running === true
  const toggle = () => dispatch({ type: running ? "pause" : "resume" })
  if (task === undefined)
    return (
      <section className={styles.focus} aria-label="Focus">
        <p className={styles.empty}>Nothing is left to focus on. Select a task to time it.</p>
      </section>
    )
  const spent = remaining(task) === 0
  return (
    <section className={styles.focus} aria-labelledby="focus-title">
      <div ref={card} className={styles.band} data-running={running ? "" : undefined}>
        <span
          aria-hidden="true"
          className={styles.tide}
          style={{
            transform: `translateX(calc(${(progress(task) - 1) * 100}% - ${(1 - progress(task)) * 14}px))`,
          }}
        />
        <h2 id="focus-title">
          <span>
            {timer === null ? "Ready to focus on" : running ? "Focusing on" : "Paused on"}
          </span>{" "}
          <strong>{task.title}</strong>
        </h2>
        <p className={styles.timer} role="timer" aria-label="Time left">
          <Digits value={countdown(remaining(task))} />
        </p>
        <p className={styles.planned}>
          {isScheduled(task) ? span(task.start, task.duration) : "Not on the water yet"},{" "}
          {Math.floor(task.focused / 60)} of {task.duration} min focused
        </p>
      </div>
      <div className={styles.controls}>
        {timer === null ? (
          task.done ? (
            <button
              type="button"
              className={styles.outlined}
              onClick={() => dispatch({ type: "complete", id: task.id, done: false })}
            >
              <IconRotate aria-hidden="true" size={18} />
              Reopen task
            </button>
          ) : (
            <button
              type="button"
              data-start-focus=""
              className={styles.filled}
              onClick={() => dispatch({ type: spent ? "extend" : "start", id: task.id })}
            >
              {spent ? (
                <IconPlus aria-hidden="true" size={18} />
              ) : (
                <IconPlayerPlayFilled aria-hidden="true" size={18} />
              )}
              {spent ? "Add 15 min" : "Start focus"}
            </button>
          )
        ) : (
          <>
            <button type="button" className={styles.filled} onClick={toggle}>
              {running ? (
                <IconPlayerPauseFilled aria-hidden="true" size={18} />
              ) : (
                <IconPlayerPlayFilled aria-hidden="true" size={18} />
              )}
              {running ? "Pause" : "Resume"}
            </button>
            <button
              type="button"
              className={styles.outlined}
              onClick={() => {
                dispatch({ type: "stop" })
                focusSoon("[data-start-focus]")
              }}
            >
              <IconPlayerStopFilled aria-hidden="true" size={18} />
              Stop
            </button>
          </>
        )}
        <FastSwitch planner={planner} className={styles.fast ?? ""} />
      </div>
      <MiniTimer planner={planner} watch={card} className={styles.buoy ?? ""} />
    </section>
  )
}
