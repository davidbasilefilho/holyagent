"use client"

import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import { Tabs } from "@base-ui/react/tabs"
import {
  IconCalendarPlus,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPlayerStopFilled,
  IconPlus,
  IconRipple,
  IconX,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import { categoryOf, TODAY, WEEK } from "../../tide/data"
import {
  type CategoryId,
  DAY_END,
  DAY_START,
  formatClock,
  formatLength,
  formatSpan,
  formatTime,
  HOURS,
  leftOf,
  pastTotals,
  shareOf,
  totalsOf,
} from "../../tide/model"
import { cx, FastForward, Hidden, Messages, PlacingBar, TaskEditor } from "../../tide/parts"
import { isInside, reveal, type TaskDrag, useTaskDrag } from "../../tide/use-drag"
import { focusAction, taskActions, type Tide, useTide } from "../../tide/use-tide"

import styles from "./river.module.css"

const place = (start: number, minutes: number) =>
  ({ "--start": start - DAY_START, "--length": minutes }) as CSSProperties

function CategoryIcon({
  category,
  size = 18,
}: {
  readonly category: CategoryId
  readonly size?: number
}) {
  const { icon: Icon } = categoryOf(category)
  return <Icon size={size} stroke={1.75} aria-hidden="true" className={styles["categoryIcon"]} />
}

export function River() {
  const tide = useTide()
  const { store, state } = tide
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLOListElement>(null)
  const shelf = useRef<HTMLElement>(null)
  const [edge, setEdge] = useState<"start" | "end" | null>(null)

  const locate = (x: number, y: number) => {
    if (!isInside(scroller.current, x, y) || track.current === null) return null
    const box = track.current.getBoundingClientRect()
    return DAY_START + ((x - box.left) / box.width) * (DAY_END - DAY_START)
  }
  const drag = useTaskDrag(store, {
    locate,
    overShelf: (x, y) => isInside(shelf.current, x, y),
    scroller: () => scroller.current,
    axis: "x",
    onLift: () => reveal(scroller.current),
    settle: { duration: 700, easing: "cubic-bezier(0.22, 0.8, 0.3, 1)" },
  })

  const behavior = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"
  const showNow = (how: ScrollBehavior) => {
    const element = scroller.current
    const width = track.current?.clientWidth ?? 0
    if (element === null) return
    const toPixels = (minute: number) => ((minute - DAY_START) / (DAY_END - DAY_START)) * width
    const minute = store.getState().now / 60
    const here = toPixels(minute)
    // The task under way starts in view when there is room for both its start and the present.
    const current = tide.agenda.find(
      ({ start, minutes }) => start <= minute && minute < start + minutes,
    )
    const left = here - element.clientWidth * 0.3
    const start = current === undefined ? left : toPixels(current.start) + 8
    element.scrollTo({
      left: here - start < element.clientWidth * 0.7 ? Math.min(left, start) : left,
      behavior: how,
    })
  }
  useEffect(() => {
    showNow("instant")
    // Only as the page opens: from then on the person decides what is in view.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])
  const drift = (hours: number) => {
    const width = track.current?.clientWidth ?? 0
    scroller.current?.scrollBy({ left: (width / HOURS.length) * hours, behavior: behavior() })
  }

  const totals = totalsOf(state.tasks)

  return (
    <div className={cx(styles["theme"], styles["root"])}>
      <header className={styles["header"]}>
        <h1>
          <span>{TODAY.weekday}</span>
          <small>
            {TODAY.date} {TODAY.month}
          </small>
        </h1>
        <div className={styles["headerActions"]}>
          <Review />
          <Button
            className={styles["quiet"]}
            data-fallback-focus=""
            onClick={() => store.openEditor(null)}
          >
            <IconPlus size={18} aria-hidden="true" />
            Add a task
          </Button>
        </div>
        <div className={styles["plan"]}>
          <div className={styles["planLine"]} aria-hidden="true">
            <span style={{ scale: `${Math.min(1, totals.focused / (totals.planned || 1))} 1` }} />
          </div>
          <p>
            <strong>{formatLength(Math.floor(totals.focused))}</strong> focused of{" "}
            {formatLength(totals.planned)} planned
          </p>
          <p>
            <strong>{totals.done}</strong> of {totals.count} tasks done
          </p>
        </div>
      </header>

      <main className={styles["main"]}>
        <section className={styles["band"]} aria-labelledby="river-day">
          <div className={styles["bandHead"]}>
            <h2 id="river-day">Today’s water</h2>
            <div className={styles["bandNav"]}>
              <Button
                className={styles["quiet"]}
                disabled={edge === "start"}
                focusableWhenDisabled
                onClick={() => drift(-3)}
              >
                <IconChevronLeft size={18} aria-hidden="true" />
                Earlier
              </Button>
              <Button className={styles["quiet"]} onClick={() => showNow(behavior())}>
                Now, {formatTime(state.now / 60)}
              </Button>
              <Button
                className={styles["quiet"]}
                disabled={edge === "end"}
                focusableWhenDisabled
                onClick={() => drift(3)}
              >
                Later
                <IconChevronRight size={18} aria-hidden="true" />
              </Button>
            </div>
          </div>
          <div
            className={styles["scroller"]}
            ref={scroller}
            onScroll={(event) => {
              const { scrollLeft, clientWidth, scrollWidth } = event.currentTarget
              setEdge(
                scrollLeft < 2
                  ? "start"
                  : scrollLeft + clientWidth > scrollWidth - 2
                    ? "end"
                    : null,
              )
            }}
          >
            <Water tide={tide} drag={drag} trackRef={track} />
          </div>
          <div className={styles["row"]}>
            {tide.held?.mode === "keys" ? (
              <PlacingBar
                tide={tide}
                drag={drag}
                locate={locate}
                skin={styles}
                verb="Set it afloat"
              />
            ) : (
              <Actions tide={tide} />
            )}
          </div>
        </section>
        <Focus tide={tide} />
        <Shelf tide={tide} drag={drag} shelfRef={shelf} />
      </main>

      {tide.held?.mode === "pointer" ? (
        <div
          className={styles["ghost"]}
          data-category={tide.held.task.category}
          ref={drag.ghostRef}
          aria-hidden="true"
        >
          <CategoryIcon category={tide.held.task.category} />
          <span>{tide.held.task.title}</span>
        </div>
      ) : null}
      <TaskEditor
        tide={tide}
        skin={styles}
        mark={(category) => <CategoryIcon category={category} />}
        waitingName="On the shelf"
      />
      <Messages tide={tide} skin={styles} />
    </div>
  )
}

function Water({
  tide,
  drag,
  trackRef,
}: {
  readonly tide: Tide
  readonly drag: TaskDrag
  readonly trackRef: React.RefObject<HTMLOListElement | null>
}) {
  const { store, state, agenda, held } = tide
  return (
    <div className={styles["water"]}>
      {HOURS.map((hour) => (
        <span key={hour} className={styles["hour"]} style={place(hour * 60, 60)}>
          {formatTime(hour * 60)}
        </span>
      ))}
      <div className={styles["sea"]} aria-hidden="true">
        <span className={styles["waveBack"]} />
      </div>
      <span
        className={styles["now"]}
        data-live={tide.isRunning}
        style={place(state.now / 60, 0)}
        aria-hidden="true"
      />
      <ol className={styles["track"]} ref={trackRef} aria-label="Scheduled tasks">
        {agenda.map((task) => (
          <li
            key={task.id}
            className={styles["block"]}
            style={place(task.start, task.minutes)}
            data-task-el={task.id}
            data-category={task.category}
            data-held={held?.task.id === task.id ? held.mode : undefined}
            data-selected={state.selectedId === task.id}
            data-live={state.timer?.taskId === task.id}
            data-done={task.done}
            data-short={task.minutes < 30}
            data-narrow={task.minutes >= 30 && task.minutes < 45}
            onPointerDown={drag.lift(task)}
          >
            <span className={styles["soak"]} aria-hidden="true">
              <span style={{ scale: `${shareOf(task)} 1` }} />
            </span>
            <button
              type="button"
              data-task-button=""
              aria-pressed={state.selectedId === task.id}
              onClick={() => store.select(task.id)}
            >
              <span className={styles["blockIcon"]}>
                {task.done ? (
                  <IconCheck size={18} stroke={2.25} aria-hidden="true" />
                ) : (
                  <CategoryIcon category={task.category} />
                )}
              </span>
              <span className={styles["blockText"]}>
                <strong>{task.title}</strong>
                <span>
                  {formatTime(task.start)}
                  <span className={styles["until"]}>
                    {" "}
                    to {formatTime(task.start + task.minutes)}
                  </span>
                </span>
              </span>
              <Hidden>
                , {categoryOf(task.category).name}
                {task.done ? ", done" : ""}
              </Hidden>
            </button>
          </li>
        ))}
        {held === undefined || held.start === null ? null : (
          <li
            className={styles["preview"]}
            data-preview=""
            data-overlap={held.overlap !== undefined}
            style={place(held.start, held.task.minutes)}
            aria-hidden="true"
          >
            <span>
              {held.overlap === undefined
                ? formatSpan(held.start, held.task.minutes)
                : `Overlaps ${held.overlap.title}`}
            </span>
          </li>
        )}
      </ol>
      <span className={styles["waveFront"]} aria-hidden="true">
        <span />
      </span>
      {state.sessions.map((session) => (
        <span
          key={`${session.taskId}-${session.from}`}
          className={styles["deep"]}
          style={place(session.from / 60, (session.to - session.from) / 60)}
          aria-hidden="true"
        />
      ))}
    </div>
  )
}

function Actions({ tide }: { readonly tide: Tide }) {
  const { store, state, selected, focus } = tide
  if (selected === undefined)
    return <p className={styles["hint"]}>Choose a task to see what you can do with it.</p>
  return (
    <div className={styles["actions"]} role="toolbar" aria-label={`Actions for ${selected.title}`}>
      <p>
        <CategoryIcon category={selected.category} />
        <strong>{selected.title}</strong>
      </p>
      {taskActions(store, state, selected, "To the shelf")
        // The timer below already starts the task it shows.
        .filter(({ key }) => key !== "focus" || selected.id !== focus?.id)
        .map(({ key, label, icon: Icon, run }) => (
          <Button key={key} className={styles["quiet"]} onClick={run}>
            <Icon size={18} stroke={1.75} aria-hidden="true" />
            {label}
          </Button>
        ))}
    </div>
  )
}

function Focus({ tide }: { readonly tide: Tide }) {
  const { store, state, focus } = tide
  const main = useRef<HTMLButtonElement>(null)
  const action = focusAction(store, state, focus)
  const share = focus === undefined ? 0 : shareOf(focus)
  return (
    <section className={styles["focus"]} aria-labelledby="river-focus">
      <div className={styles["focusHead"]}>
        <div>
          <h2 id="river-focus">
            <Hidden>Focus: </Hidden>
            {focus?.title ?? "Nothing chosen yet"}
          </h2>
          <p>
            {focus === undefined
              ? "Pick a task from the water or the shelf."
              : focus.start === null
                ? `${formatLength(focus.minutes)}, on the shelf`
                : `${formatSpan(focus.start, focus.minutes)}, ${formatLength(focus.minutes)}`}
          </p>
        </div>
        <p
          className={styles["timer"]}
          role="timer"
          aria-label="Time left"
          data-long={focus !== undefined && leftOf(focus) >= 3600}
        >
          {formatClock(focus === undefined ? 0 : leftOf(focus))}
        </p>
      </div>
      <div className={styles["fill"]} data-live={tide.isRunning}>
        <span
          key={focus?.id}
          className={styles["tide"]}
          style={{ translate: share === 0 ? "calc(-100% - 14px) 0" : `${(share - 1) * 100}% 0` }}
          aria-hidden="true"
        />
        <p>
          <span>{formatLength(Math.floor((focus?.focused ?? 0) / 60))} in</span>
          <span>{formatLength(focus === undefined ? 0 : Math.ceil(leftOf(focus) / 60))} to go</span>
        </p>
      </div>
      <div className={styles["controls"]}>
        <Button
          ref={main}
          className={styles["primary"]}
          disabled={action.disabled}
          onClick={action.run}
        >
          <action.icon size={18} aria-hidden="true" />
          {action.label}
        </Button>
        <Button
          className={styles["quiet"]}
          disabled={state.timer === null}
          focusableWhenDisabled
          onClick={() => {
            store.stop()
            main.current?.focus()
          }}
        >
          <IconPlayerStopFilled size={16} aria-hidden="true" />
          Stop
        </Button>
        <FastForward tide={tide} className={cx(styles["quiet"], styles["fast"])} />
      </div>
    </section>
  )
}

function Shelf({
  tide,
  drag,
  shelfRef,
}: {
  readonly tide: Tide
  readonly drag: TaskDrag
  readonly shelfRef: React.RefObject<HTMLElement | null>
}) {
  const { store, state, waiting, held } = tide
  return (
    <section
      className={styles["shelf"]}
      ref={shelfRef}
      aria-labelledby="river-shelf"
      data-target={held?.mode === "pointer" && held.task.start !== null}
    >
      <h2 id="river-shelf">
        Waiting on the shelf <span>{waiting.filter((task) => !task.done).length}</span>
      </h2>
      <ul>
        {waiting.map((task) => (
          <li
            key={task.id}
            className={styles["chip"]}
            data-task-el={task.id}
            data-category={task.category}
            data-held={held?.task.id === task.id ? held.mode : undefined}
            data-selected={state.selectedId === task.id}
            data-done={task.done}
            onPointerDown={drag.lift(task)}
          >
            <button
              type="button"
              data-task-button=""
              aria-pressed={state.selectedId === task.id}
              onClick={() => store.select(task.id)}
            >
              {task.done ? (
                <IconCheck size={18} stroke={2.25} aria-hidden="true" />
              ) : (
                <CategoryIcon category={task.category} />
              )}
              <strong>{task.title}</strong>
              <span>{formatLength(task.minutes)}</span>
              <Hidden>
                , {categoryOf(task.category).name}
                {task.done ? ", done" : ""}
              </Hidden>
            </button>
            {task.done ? null : (
              <Button
                className={styles["chipAction"]}
                data-no-drag=""
                aria-label={`Schedule ${task.title}`}
                title="Schedule"
                onClick={() => store.pickUp(task.id, "keys")}
              >
                <IconCalendarPlus size={18} stroke={1.75} aria-hidden="true" />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {waiting.length === 0 ? (
        <p className={styles["hint"]}>The shelf is empty. Add a task, or bring one back here.</p>
      ) : null}
    </section>
  )
}

// The week as a swell: one smooth area of focused time, with the plan as a dashed line over it.

const CHART = { width: 700, height: 220, top: 34 }
const DAYS = WEEK.map((day) => ({ ...day, ...pastTotals(day.tasks) }))
const ALL = pastTotals(WEEK.flatMap((day) => day.tasks))
const PEAK = Math.max(...DAYS.map((day) => day.planned))
const BEST = DAYS.reduce((best, day) => (day.focused > best.focused ? day : best))

const xOf = (index: number) => ((index + 0.5) / DAYS.length) * CHART.width
const yOf = (minutes: number) => CHART.height - (minutes / PEAK) * (CHART.height - CHART.top)

const curve = (values: ReadonlyArray<number>) => {
  const points = [
    [0, yOf(values[0] ?? 0)] as const,
    ...values.map((value, index) => [xOf(index), yOf(value)] as const),
    [CHART.width, yOf(values.at(-1) ?? 0)] as const,
  ]
  return points
    .map(([x, y], index) => {
      const before = points[index - 1]
      if (before === undefined) return `M${x},${y}`
      const half = (x - before[0]) / 2
      return `C${before[0] + half},${before[1]} ${x - half},${y} ${x},${y}`
    })
    .join("")
}
const FOCUSED_LINE = curve(DAYS.map((day) => day.focused))
const PLANNED_LINE = curve(DAYS.map((day) => day.planned))

function Review() {
  const [open, setOpen] = useState<string>(BEST.short)
  const index = DAYS.findIndex((day) => day.short === open)
  const chosen = DAYS[index]
  return (
    <Dialog.Root>
      <Dialog.Trigger className={styles["quiet"]}>
        <IconRipple size={18} stroke={1.75} aria-hidden="true" />
        Last week
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className={cx(styles["theme"], styles["veil"])} />
        <Dialog.Popup className={cx(styles["theme"], styles["sheet"])}>
          <div className={styles["sheetHead"]}>
            <Dialog.Title>Last week</Dialog.Title>
            <Dialog.Close
              className={cx(styles["quiet"], styles["close"])}
              aria-label="Close last week"
            >
              <IconX size={20} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Description className={styles["summary"]}>
            You focused {formatLength(ALL.focused)} of the {formatLength(ALL.planned)} you planned
            and finished {ALL.done} of {ALL.count} tasks. {BEST.weekday} was the high water mark.
          </Dialog.Description>
          <Tabs.Root value={open} onValueChange={(value: string) => setOpen(value)}>
            <div className={styles["swell"]}>
              <svg
                viewBox={`0 0 ${CHART.width} ${CHART.height}`}
                preserveAspectRatio="none"
                role="img"
                aria-label="Focused time each day, with the planned time as a dashed line"
              >
                <path
                  className={styles["swellArea"]}
                  d={`${FOCUSED_LINE}L${CHART.width},${CHART.height}L0,${CHART.height}Z`}
                />
                <path className={styles["swellLine"]} d={FOCUSED_LINE} />
                <path className={styles["swellPlan"]} d={PLANNED_LINE} />
              </svg>
              {chosen === undefined ? null : (
                <span
                  className={styles["buoy"]}
                  style={{
                    left: `${(xOf(index) / CHART.width) * 100}%`,
                    top: `${(yOf(chosen.focused) / CHART.height) * 100}%`,
                  }}
                  aria-hidden="true"
                />
              )}
            </div>
            <p className={styles["key"]}>
              <span>Focused</span>
              <span data-kind="plan">Planned</span>
            </p>
            <Tabs.List className={styles["days"]} aria-label="Day">
              {DAYS.map((day) => (
                <Tabs.Tab key={day.short} value={day.short}>
                  <strong>{day.short}</strong>
                  <span>{formatLength(day.focused)}</span>
                </Tabs.Tab>
              ))}
            </Tabs.List>
            {DAYS.map((day) => (
              <Tabs.Panel key={day.short} value={day.short} className={styles["dayPanel"]}>
                <h3>
                  {day.weekday} {day.date} December
                </h3>
                <p>
                  {formatLength(day.focused)} focused of {formatLength(day.planned)} planned,{" "}
                  {day.done} of {day.count} tasks done
                </p>
                <ul>
                  {day.tasks.map((task) => (
                    <li key={task.title} data-category={task.category}>
                      <span className={styles["badge"]}>
                        <CategoryIcon category={task.category} />
                      </span>
                      <span>{task.title}</span>
                      <span>
                        {formatLength(task.focused)} of {formatLength(task.minutes)}
                      </span>
                      <span>{task.done ? "Done" : "Not finished"}</span>
                    </li>
                  ))}
                </ul>
              </Tabs.Panel>
            ))}
          </Tabs.Root>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
