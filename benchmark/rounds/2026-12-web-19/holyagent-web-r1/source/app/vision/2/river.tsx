"use client"

import { Popover } from "@base-ui/react/popover"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconArrowsHorizontal,
  IconCalendarPlus,
  IconChevronLeft,
  IconChevronRight,
  IconCircleCheck,
  IconCircleCheckFilled,
  IconCircleDashed,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRipple,
  IconStackPop,
  IconTrash,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react"

import {
  byStart,
  type Category,
  CATEGORY_NAMES,
  clock,
  DAY_START,
  duration,
  HOURS,
  type Scheduled,
  span,
  STEP,
  stopwatch,
  type Task,
  totalsOf,
  waitingOf,
} from "../../tide/model"
import {
  dayNumber,
  isoDate,
  monthName,
  useMinute,
  useNow,
  useReady,
  useToday,
  useView,
  weekday,
} from "../../tide/time"
import {
  CATEGORY_ICONS,
  cx,
  IconButton,
  Notice,
  placerProps,
  PlacingBar,
  placingOf,
  type Tools,
  ToolsLayer,
  useTimer,
  useTools,
} from "../../tide/ui"
import { type Dragging, useDrag } from "../../tide/use-drag"
import { type Planner, readingOf, usePlanner } from "../../tide/use-planner"
import { WeekSheet } from "./week-sheet"

import styles from "./river.module.css"

const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2",
  weight: "200 900",
  variable: "--font-serif",
})
const sans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-humanist",
})

const theme = cx(styles.theme, serif.variable, sans.variable)

const WORDS = { schedule: "Put on the river", move: "Move", back: "Back to the shelf" }
const VIEWS = ["day", "week"] as const
const SETTLING = { duration: 620, easing: "cubic-bezier(0.22, 0.8, 0.24, 1)" }

const place = (start: number, minutes = 0) =>
  ({ "--from": (start - DAY_START) / STEP, "--length": minutes / STEP }) as CSSProperties

function Sign({ category, size = 18 }: { readonly category: Category; readonly size?: number }) {
  const Icon = CATEGORY_ICONS[category]
  return <Icon aria-hidden="true" size={size} stroke={1.75} />
}

/** The day as a river on which the tasks float. */
export function River() {
  return useReady() ? <Afloat /> : <main className={cx(theme, styles.page)} />
}

function Afloat() {
  const planner = usePlanner()
  const tools = useTools()
  const [view, setView] = useView(VIEWS)
  const river = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)
  const today = useToday()

  const dragging = useDrag({
    planner,
    scroller: river,
    settling: SETTLING,
    locate: ({ x, y, grabX }, task) => {
      const inside = (box: DOMRect | undefined) =>
        box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom
      const box = river.current?.getBoundingClientRect()
      if (box !== undefined && river.current !== null && inside(box)) {
        const quarter = river.current.scrollWidth / (HOURS.length * 4)
        const left = x - (task.start === null ? 24 : grabX) - box.left + river.current.scrollLeft
        return DAY_START + (left / quarter) * STEP
      }
      return inside(shelf.current?.getBoundingClientRect()) ? "shelf" : null
    },
  })
  const { drag } = dragging

  return (
    <Tooltip.Provider>
      <main className={cx(theme, styles.page)}>
        <header className={styles.top}>
          <h1>
            <time dateTime={isoDate(today)}>
              {weekday(today)}, {dayNumber(today)} {monthName(today)}
            </time>
          </h1>
          <div>
            <button type="button" className={styles.soft} onClick={() => setView("week")}>
              <IconRipple aria-hidden="true" size={20} stroke={1.75} />
              Last week
            </button>
            <button
              type="button"
              data-add=""
              className={styles.main}
              onClick={() => tools.openForm(null)}
            >
              <IconPlus aria-hidden="true" size={20} stroke={1.75} />
              Add a task
            </button>
          </div>
          <Notice planner={planner} className={styles.notice} />
        </header>
        <Plan planner={planner} river={river} />
        <Band planner={planner} tools={tools} dragging={dragging} river={river} />
        <div className={styles.bank}>
          <FocusCard planner={planner} />
          <Shelf planner={planner} tools={tools} dragging={dragging} area={shelf} />
        </div>
        <WeekSheet
          theme={theme}
          open={view === "week"}
          onOpenChange={(open) => setView(open ? "week" : "day")}
        />
        <ToolsLayer
          planner={planner}
          tools={tools}
          theme={theme}
          words={WORDS}
          mark={(category) => <Sign category={category} />}
        />
        {drag !== null && (
          <div
            ref={dragging.ghost}
            className={styles.ghost}
            data-category={drag.task.category}
            data-returning={drag.returning || undefined}
          >
            <Sign category={drag.task.category} />
            <strong>{drag.task.title}</strong>
            <span>
              {drag.place === null
                ? duration(drag.task.minutes)
                : drag.place.clash === undefined
                  ? span(drag.place.start, drag.task.minutes)
                  : `Taken by ${drag.place.clash.title}`}
            </span>
          </div>
        )}
      </main>
    </Tooltip.Provider>
  )
}

/** The thin line under the date: how much of the day's plan has been focused. */
function Plan({
  planner,
  river,
}: {
  readonly planner: Planner
  readonly river: RefObject<HTMLDivElement | null>
}) {
  const now = useNow()
  const minute = useMinute()
  const { planned, focused, done, count } = totalsOf(planner.tasks, (task) =>
    planner.focusedAt(task, now),
  )
  const drift = (part: number) =>
    river.current?.scrollBy({ left: river.current.clientWidth * part, behavior: "smooth" })
  const toNow = () => {
    const element = river.current
    if (element === null) return
    const at = ((minute - DAY_START) / STEP) * (element.scrollWidth / (HOURS.length * 4))
    element.scrollTo({ left: at - element.clientWidth * 0.3, behavior: "smooth" })
  }
  return (
    <div className={styles.plan}>
      <div className={styles.thread} aria-hidden="true">
        <span style={{ scale: `${planned === 0 ? 0 : Math.min(1, focused / planned)} 1` }} />
      </div>
      <p>
        {duration(focused)} of {duration(planned)} focused
        <span>
          , {done} of {count} tasks done
        </span>
      </p>
      <div className={styles.drift}>
        <IconButton
          label="Earlier"
          theme={theme}
          className={styles.round}
          onClick={() => drift(-0.7)}
        >
          <IconChevronLeft aria-hidden="true" size={20} />
        </IconButton>
        <button type="button" className={styles.soft} onClick={toNow}>
          Now
        </button>
        <IconButton label="Later" theme={theme} className={styles.round} onClick={() => drift(0.7)}>
          <IconChevronRight aria-hidden="true" size={20} />
        </IconButton>
      </div>
    </div>
  )
}

function Band({
  planner,
  tools,
  dragging,
  river,
}: {
  readonly planner: Planner
  readonly tools: Tools
  readonly dragging: Dragging
  readonly river: RefObject<HTMLDivElement | null>
}) {
  const minute = useMinute()
  const tasks = byStart(planner.tasks)
  const { drag } = dragging
  const placing = placingOf(planner)
  const outline =
    drag?.place === undefined || drag.place === null
      ? placing
      : { task: drag.task, start: drag.place.start, clash: drag.place.clash }
  const preview = useRef<HTMLDivElement>(null)
  const placingStart = planner.placing?.start

  const first = useRef(minute)
  useEffect(() => {
    const element = river.current
    if (element === null) return
    const quarter = element.scrollWidth / (HOURS.length * 4)
    const now = ((first.current - DAY_START) / STEP) * quarter
    element.scrollTo({
      left: now - Math.min(360, element.clientWidth * 0.35),
      behavior: "instant",
    })
  }, [river])
  useEffect(() => {
    if (placingStart !== undefined)
      preview.current?.scrollIntoView({ inline: "center", block: "nearest" })
  }, [placingStart])

  return (
    <section className={styles.band} aria-label="Today on the river">
      <div className={styles.sea} aria-hidden="true">
        <span />
      </div>
      <div className={styles.river} ref={river} data-scrolls="">
        <div className={styles.course}>
          <div aria-hidden="true">
            {HOURS.map((hour) => (
              <span key={hour} className={styles.hour} style={place(hour * 60)}>
                <span data-near={Math.abs(hour * 60 - minute) < 11 || undefined}>
                  {clock(hour * 60)}
                </span>
              </span>
            ))}
            {tasks.map((task) => (
              <Depth key={task.id} planner={planner} task={task} />
            ))}
          </div>
          <ol aria-label="Scheduled tasks">
            {tasks.map((task) => (
              <li
                key={task.id}
                {...dragging.bind(task)}
                className={styles.block}
                style={place(task.start, task.minutes)}
                data-block={task.id}
                data-category={task.category}
                data-done={task.done || undefined}
                data-short={task.minutes <= 15 || undefined}
                data-selected={planner.selectedId === task.id || undefined}
                data-lifted={drag?.task.id === task.id || undefined}
              >
                <Actions planner={planner} tools={tools} task={task}>
                  <Popover.Trigger data-task={task.id} onContextMenu={tools.menuAt(task.id)}>
                    <span className={styles.signs}>
                      <Sign category={task.category} />
                      {task.done && <IconCircleCheckFilled aria-hidden="true" size={18} />}
                    </span>
                    <strong>{task.title}</strong>
                    <small>
                      {span(task.start, task.minutes)}
                      <span className={styles.hidden}>
                        , {CATEGORY_NAMES[task.category]}
                        {task.done && ", done"}
                      </span>
                    </small>
                  </Popover.Trigger>
                </Actions>
              </li>
            ))}
          </ol>
          {minute >= DAY_START && (
            <div
              className={styles.now}
              style={place(minute)}
              data-running={planner.running || undefined}
            >
              <span>
                <span className={styles.hidden}>Now </span>
                {clock(minute)}
              </span>
            </div>
          )}
          {placing !== undefined && (
            <button
              type="button"
              tabIndex={-1}
              className={styles.aim}
              aria-label="Move the outline here"
              onClick={(event) => {
                const box = event.currentTarget.getBoundingClientRect()
                const quarters = ((event.clientX - box.left) / box.width) * HOURS.length * 4
                planner.movePlacing(DAY_START + Math.floor(quarters) * STEP)
              }}
            />
          )}
          {outline !== undefined && (
            <div
              ref={preview}
              className={styles.outline}
              style={place(outline.start, outline.task.minutes)}
              data-clash={outline.clash !== undefined || undefined}
              {...(drag === null ? placerProps(planner) : {})}
            >
              <span>{outline.clash === undefined ? clock(outline.start) : "Taken"}</span>
            </div>
          )}
        </div>
      </div>
      <div className={styles.foam} aria-hidden="true">
        <span />
      </div>
      <PlacingBar planner={planner} className={styles.placing} />
    </section>
  )
}

/** The water under a task, deeper as far as the task has been focused. */
function Depth({ planner, task }: { readonly planner: Planner; readonly task: Scheduled }) {
  const reading = readingOf(planner, task, useNow())
  return (
    <span
      className={styles.depth}
      style={place(task.start, task.minutes)}
      data-state={reading.state}
    >
      <span style={{ translate: `${(reading.share - 1) * 100}% 0` }} />
    </span>
  )
}

/** The row of actions of a task, which floats over the page beside it. */
function Actions({
  planner,
  tools,
  task,
  children,
}: {
  readonly planner: Planner
  readonly tools: Tools
  readonly task: Task
  readonly children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const isRunning = planner.running && planner.session?.taskId === task.id
  const act = (action: () => void) => () => {
    setOpen(false)
    action()
  }
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) planner.select(task.id)
      }}
    >
      {children}
      <Popover.Portal>
        <Popover.Positioner
          side="bottom"
          sideOffset={10}
          collisionPadding={8}
          className={styles.over}
        >
          <Popover.Popup className={cx(theme, styles.actions)}>
            <Popover.Title className={styles.hidden}>Actions for {task.title}</Popover.Title>
            <button type="button" onClick={act(() => planner.toggleDone(task.id))}>
              {task.done ? (
                <IconCircleDashed aria-hidden="true" size={22} stroke={1.75} />
              ) : (
                <IconCircleCheck aria-hidden="true" size={22} stroke={1.75} />
              )}
              {task.done ? "Not done" : "Done"}
            </button>
            <button
              type="button"
              onClick={act(() => (isRunning ? planner.pause() : planner.start(task.id)))}
            >
              {isRunning ? (
                <IconPlayerPause aria-hidden="true" size={22} stroke={1.75} />
              ) : (
                <IconPlayerPlay aria-hidden="true" size={22} stroke={1.75} />
              )}
              {isRunning ? "Pause" : "Start focus"}
            </button>
            <button type="button" onClick={act(() => planner.beginPlacing(task.id))}>
              {task.start === null ? (
                <IconCalendarPlus aria-hidden="true" size={22} stroke={1.75} />
              ) : (
                <IconArrowsHorizontal aria-hidden="true" size={22} stroke={1.75} />
              )}
              {task.start === null ? "Schedule" : "Move"}
            </button>
            {task.start !== null && (
              <button
                type="button"
                onClick={act(() => {
                  planner.unschedule(task.id)
                  planner.focusOn(task.id)
                })}
              >
                <IconStackPop aria-hidden="true" size={22} stroke={1.75} />
                To the shelf
              </button>
            )}
            <button type="button" onClick={act(() => tools.openForm(task.id))}>
              <IconPencil aria-hidden="true" size={22} stroke={1.75} />
              Edit
            </button>
            <button type="button" onClick={act(() => planner.remove(task.id))}>
              <IconTrash aria-hidden="true" size={22} stroke={1.75} />
              Remove
            </button>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

function FocusCard({ planner }: { readonly planner: Planner }) {
  const timer = useTimer(planner)
  if (timer === undefined)
    return (
      <section className={styles.focus} aria-label="Focus">
        <h2>All done for today</h2>
        <p className={styles.calm}>Add a task when you want to start the timer again.</p>
      </section>
    )
  const { task, state } = timer
  return (
    <section className={styles.focus} aria-labelledby="focus-task">
      <div className={styles.about}>
        <h2 id="focus-task">{task.title}</h2>
        <p>
          {task.start === null
            ? `On the shelf, ${duration(task.minutes)}`
            : `${span(task.start, task.minutes)}, ${CATEGORY_NAMES[task.category].toLowerCase()}`}
        </p>
      </div>
      <div className={styles.vessel} data-state={state}>
        <div
          className={styles.water}
          // The wave at the edge of the water stays out of sight until there is some water.
          style={{ translate: timer.share === 0 ? "-104% 0" : `${(timer.share - 1) * 100}% 0` }}
          aria-hidden="true"
        />
        <p role="timer">
          {stopwatch(timer.over > 0 ? timer.over : timer.left)}
          <small>{timer.over > 0 ? "over" : "left"}</small>
        </p>
      </div>
      <div className={styles.steer}>
        <button type="button" data-timer="" className={styles.main} onClick={timer.press}>
          {state === "running" ? (
            <IconPlayerPause aria-hidden="true" size={20} stroke={1.75} />
          ) : (
            <IconPlayerPlay aria-hidden="true" size={20} stroke={1.75} />
          )}
          {timer.label}
        </button>
        {state !== "idle" && (
          <button type="button" className={styles.soft} onClick={planner.stop}>
            <IconPlayerStop aria-hidden="true" size={20} stroke={1.75} />
            Stop
          </button>
        )}
        <p>
          {Math.floor(timer.focused / 60)} of {task.minutes} min focused
        </p>
      </div>
    </section>
  )
}

function Shelf({
  planner,
  tools,
  dragging,
  area,
}: {
  readonly planner: Planner
  readonly tools: Tools
  readonly dragging: Dragging
  readonly area: RefObject<HTMLElement | null>
}) {
  const waiting = waitingOf(planner.tasks)
  const { drag } = dragging
  return (
    <section
      ref={area}
      className={styles.shelf}
      aria-labelledby="shelf-title"
      data-over={(drag?.overShelf === true && drag.task.start !== null) || undefined}
    >
      <h2 id="shelf-title">On the shelf</h2>
      {waiting.length === 0 ? (
        <p className={styles.calm}>
          The shelf is empty. Drag a task here from the river to keep it for later.
        </p>
      ) : (
        <ul>
          {waiting.map((task) => (
            <li
              key={task.id}
              {...dragging.bind(task)}
              className={styles.chip}
              data-category={task.category}
              data-done={task.done || undefined}
              data-lifted={drag?.task.id === task.id || undefined}
            >
              <Actions planner={planner} tools={tools} task={task}>
                <Popover.Trigger data-waiting={task.id} onContextMenu={tools.menuAt(task.id)}>
                  <Sign category={task.category} size={20} />
                  <strong>{task.title}</strong>
                  <small>
                    {duration(task.minutes)}
                    <span className={styles.hidden}>
                      , {CATEGORY_NAMES[task.category]}
                      {task.done && ", done"}
                    </span>
                  </small>
                </Popover.Trigger>
              </Actions>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
