"use client"

import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import { Popover } from "@base-ui/react/popover"
import {
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconClockHour4,
  IconGripVertical,
  IconPlus,
  IconRipple,
  IconX,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react"

import {
  BEST_DAY,
  categoryName,
  clock,
  DAY_MINUTES,
  DAY_START,
  HARDEST_DAY,
  HOURS,
  isScheduled,
  leftOf,
  length,
  percent,
  type ScheduledTask,
  shareOf,
  span,
  type Task,
  timer,
  TODAY,
  WEEK,
  WEEK_CATEGORIES,
  WEEK_NAME,
  WEEK_TOTALS,
} from "../../../lib/tide/model"
import {
  CategoryIcon,
  Digits,
  FastClock,
  FocusControls,
  Hidden,
  RunningElsewhere,
  type Styles,
  TextButton,
  Tide,
  useFocusTask,
  useTaskActions,
  useTide,
} from "../../../lib/tide/ui"
import { prefersCalm } from "../../../lib/tide/use-drag"
import { clashText, usePlanner } from "../../../lib/tide/use-planner"
import { useView } from "../../../lib/tide/use-view"

import sheet from "./vision.module.css"

const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/literata/files/literata-latin-opsz-normal.woff2",
  variable: "--serif",
  weight: "200 900",
  adjustFontFallback: "Times New Roman",
})
const sans = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  variable: "--sans",
  weight: "200 900",
})

const styles: Styles = { ...sheet, theme: `${sheet["theme"]} ${serif.variable} ${sans.variable}` }

const at = (minutes: number) => `${((minutes - DAY_START) / DAY_MINUTES) * 100}%`
const wide = (minutes: number) => `${(minutes / DAY_MINUTES) * 100}%`

const ACTIONS = ["done", "start", "place", "back", "edit", "remove"] as const

/** A task that opens the row of its actions beside it, over whatever lies there. */
function WithActions({
  task,
  className,
  children,
}: {
  readonly task: Task
  readonly className: string | undefined
  readonly children: ReactNode
}) {
  const { planner } = useTide()
  const [open, setOpen] = useState(false)
  const actions = useTaskActions()(task)
  return (
    <Popover.Root
      open={open && planner.drag === null}
      onOpenChange={(next) => {
        if (next) planner.select(task.id)
        setOpen(next)
      }}
    >
      <Popover.Trigger className={className} data-focus={task.id}>
        {children}
      </Popover.Trigger>
      <Popover.Portal className={styles.theme}>
        <Popover.Positioner sideOffset={10} collisionPadding={12} className={styles.above}>
          <Popover.Popup className={styles.actions}>
            <Popover.Title className={styles.actionsTitle}>{task.title}</Popover.Title>
            <ul>
              {ACTIONS.map((key) => {
                const action = actions[key]
                if (action === undefined) return null
                return (
                  <li key={key}>
                    <Button
                      onClick={() => {
                        setOpen(false)
                        action.run()
                      }}
                    >
                      <action.icon aria-hidden="true" size={22} stroke={1.5} />
                      {action.name}
                    </Button>
                  </li>
                )
              })}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

function Block({ task }: { readonly task: ScheduledTask }) {
  const { planner } = useTide()
  const running = planner.running?.id === task.id && !planner.paused
  return (
    <li
      className={styles.block}
      style={{ left: at(task.start), width: wide(task.minutes) }}
      data-category={task.category}
      data-done={task.done}
      data-short={task.minutes < 30}
      data-selected={planner.selectedId === task.id}
      data-running={running}
      {...planner.dragProps(task)}
    >
      <WithActions task={task} className={styles.blockMain}>
        <span
          className={styles.blockWater}
          style={{ transform: `scaleX(${shareOf(task)})` }}
          aria-hidden="true"
        />
        <span className={styles.blockName}>
          {task.done ? (
            <IconCheck aria-hidden="true" size={18} stroke={2.25} />
          ) : (
            <CategoryIcon id={task.category} />
          )}
          <span>{task.title}</span>
        </span>
        <span className={styles.blockTime}>
          {task.minutes < 30 ? clock(task.start) : span(task)}
        </span>
        <Hidden>
          {categoryName(task.category)}, {percent(shareOf(task))} focused
          {task.done ? ", done" : ""}
          {running ? ", timer running" : ""}
        </Hidden>
      </WithActions>
    </li>
  )
}

function Band({ lane }: { readonly lane: RefObject<HTMLDivElement | null> }) {
  const { planner } = useTide()
  const { minute, preview, sessions, focus, paused } = planner
  const scroller = useRef<HTMLDivElement>(null)

  const go = (left: number, smooth = true) =>
    scroller.current?.scrollTo({ left, behavior: smooth && !prefersCalm() ? "smooth" : "auto" })
  const toNow = (smooth: boolean) => {
    const area = scroller.current
    if (area === null || lane.current === null) return
    const now = ((minute - DAY_START) / DAY_MINUTES) * lane.current.offsetWidth
    go(now - area.clientWidth * 0.4, smooth)
  }
  const by = (hours: number) => {
    const area = scroller.current
    if (area !== null && lane.current !== null)
      go(area.scrollLeft + (lane.current.offsetWidth / HOURS.length) * hours)
  }
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    toNow(false)
  })

  return (
    <section className={styles.band} aria-labelledby="band-title">
      <header className={styles.bandHead}>
        <h2 id="band-title">Along the day</h2>
        <div className={styles.steer}>
          <TextButton onClick={() => by(-2)}>
            <IconArrowLeft aria-hidden="true" size={18} stroke={1.5} />
            Earlier
          </TextButton>
          <TextButton onClick={() => toNow(true)}>
            <IconClockHour4 aria-hidden="true" size={18} stroke={1.5} />
            Now
          </TextButton>
          <TextButton onClick={() => by(2)}>
            Later
            <IconArrowRight aria-hidden="true" size={18} stroke={1.5} />
          </TextButton>
        </div>
      </header>
      <div className={styles.scroller} ref={scroller} data-scroller="">
        <div className={styles.river} ref={lane}>
          <div className={styles.swell} aria-hidden="true" />
          <div className={styles.water} aria-hidden="true">
            {sessions.map(({ from, to }, index) => (
              <span
                key={from}
                className={styles.deep}
                data-running={focus !== null && !paused && index === sessions.length - 1}
                style={{ left: at(from / 60), width: wide((to - from) / 60) }}
              />
            ))}
          </div>
          {HOURS.map((hour) => (
            <span
              key={hour}
              className={styles.hour}
              style={{ left: at(hour * 60) }}
              aria-hidden="true"
            >
              {clock(hour * 60)}
            </span>
          ))}
          <div className={styles.now} style={{ left: at(minute) }}>
            <span>
              <Hidden>It is </Hidden>
              {clock(minute)}
            </span>
          </div>
          <ol className={styles.afloat} aria-label="Scheduled tasks">
            {planner.scheduled.map((task) => (
              <Block key={task.id} task={task} />
            ))}
          </ol>
          {preview === null ? null : (
            <div
              className={styles.preview}
              style={{ left: at(preview.start), width: wide(preview.minutes) }}
              data-preview=""
              data-clash={preview.clash !== undefined}
              aria-hidden="true"
            >
              <span>{preview.clash === undefined ? span(preview) : clashText(preview.clash)}</span>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

function Shelf() {
  const { planner } = useTide()
  const { waiting } = planner
  return (
    <section className={styles.shelf} aria-labelledby="shelf-title" data-shelf="">
      <header>
        <h2 id="shelf-title">On the bank</h2>
        <p>
          {waiting.length === 0
            ? "Nothing waiting"
            : `${waiting.length} waiting, ${length(waiting.reduce((sum, task) => sum + task.minutes, 0))}`}
        </p>
        <TextButton onClick={planner.openAdd} data-new-task="">
          <IconPlus aria-hidden="true" size={18} stroke={1.5} />
          New task
        </TextButton>
      </header>
      {waiting.length === 0 ? (
        <p className={styles.empty}>
          Everything is afloat. Bring a block back here when it can wait, or add a new task.
        </p>
      ) : (
        <ul className={styles.chips}>
          {waiting.map((task) => (
            <li
              key={task.id}
              className={styles.chip}
              data-category={task.category}
              data-done={task.done}
              data-selected={planner.selectedId === task.id}
              {...planner.dragProps(task)}
            >
              <span className={styles.grip} data-grip="" aria-hidden="true">
                <IconGripVertical size={18} stroke={1.5} />
              </span>
              <WithActions task={task} className={styles.chipMain}>
                <span className={styles.chipIcon}>
                  <CategoryIcon id={task.category} />
                </span>
                <span className={styles.chipName}>{task.title}</span>
                <span className={styles.chipLength}>{length(task.minutes)}</span>
                <Hidden>
                  {categoryName(task.category)}
                  {task.done ? ", done" : ""}
                </Hidden>
              </WithActions>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function FocusCard() {
  const { task, state } = useFocusTask()
  return (
    <section className={styles.card} aria-labelledby="focus-title" id="focus-card">
      {task === undefined ? (
        <div className={styles.cardHead}>
          <div>
            <h2 id="focus-title">Nothing chosen yet</h2>
            <p>Choose a block on the water or a chip on the bank.</p>
          </div>
        </div>
      ) : (
        <>
          <div className={styles.cardHead}>
            <div>
              <h2 id="focus-title">
                <Hidden>Focus: </Hidden>
                {task.title}
              </h2>
              <p>
                {isScheduled(task) ? span(task) : "Waiting on the bank"}, {length(task.minutes)}
              </p>
            </div>
            <p className={styles.timer} role="timer" data-long={timer(leftOf(task)).length > 5}>
              <Digits text={timer(leftOf(task))} />
            </p>
          </div>
          <div className={styles.tank} data-state={state}>
            <div
              className={styles.tankWater}
              style={{ transform: `translateX(${(shareOf(task) - 1) * 100}%)` }}
            />
            <p>
              {state === "over"
                ? "The planned time is used"
                : `${length(Math.floor(task.focused / 60))} focused`}
            </p>
          </div>
        </>
      )}
      <div className={styles.cardFoot}>
        <FocusControls className={styles.controls} />
        <RunningElsewhere />
        <FastClock />
      </div>
    </section>
  )
}

/** The timer while its card is further down a narrow page. */
function Buoy() {
  const { planner } = useTide()
  if (planner.running === undefined) return null
  return (
    <Button
      className={styles.buoy}
      onClick={() =>
        document
          .querySelector("#focus-card")
          ?.scrollIntoView({ behavior: prefersCalm() ? "auto" : "smooth", block: "center" })
      }
    >
      <IconRipple aria-hidden="true" size={20} stroke={1.5} />
      <span>{planner.running.title}</span>
      <span>{timer(leftOf(planner.running))}</span>
    </Button>
  )
}

const CHART = { width: 700, height: 220, top: 36, bottom: 32 } as const
const MOST = Math.max(...WEEK.map((day) => day.planned))

const points = (value: (index: number) => number) =>
  WEEK.map((_, index) => ({
    x: ((index + 0.5) / WEEK.length) * CHART.width,
    y:
      CHART.height -
      CHART.bottom -
      (value(index) / MOST) * (CHART.height - CHART.top - CHART.bottom),
  }))

/** A smooth line through the points, level at both ends so that it runs out like a swell. */
const swell = (line: ReadonlyArray<{ readonly x: number; readonly y: number }>) =>
  line
    .map(({ x, y }, index) => {
      const before = line[index - 1]
      if (before === undefined) return `M0 ${y} L${x} ${y}`
      const middle = (before.x + x) / 2
      return `C${middle} ${before.y} ${middle} ${y} ${x} ${y}`
    })
    .join(" ")

function Swell() {
  const focused = points((index) => WEEK[index]?.focused ?? 0)
  const planned = points((index) => WEEK[index]?.planned ?? 0)
  const line = swell(focused)
  return (
    <svg
      className={styles.chart}
      viewBox={`0 0 ${CHART.width} ${CHART.height}`}
      role="img"
      aria-label={`Focused time each day: ${WEEK.map((day) => `${day.weekday} ${length(day.focused)}`).join(", ")}`}
    >
      <path className={styles.area} d={`${line} H${CHART.width} V${CHART.height} H0 Z`} />
      <path className={styles.crest} d={`${line} H${CHART.width}`} />
      <path className={styles.plan} d={`${swell(planned)} H${CHART.width}`} />
      {WEEK.map((day, index) => (
        <g key={day.weekday} transform={`translate(${focused[index]?.x ?? 0} 0)`}>
          <circle cy={focused[index]?.y} r={4.5} />
          <text y={CHART.height - 10}>{day.short}</text>
        </g>
      ))}
    </svg>
  )
}

function WeekSheet({ open, onClose }: { readonly open: boolean; readonly onClose: () => void }) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal className={styles.theme}>
        <Dialog.Backdrop className={styles.sheetBackdrop} />
        <Dialog.Popup className={styles.sheet}>
          <header className={styles.sheetHead}>
            <div>
              <Dialog.Title>Last week</Dialog.Title>
              <p>{WEEK_NAME}</p>
            </div>
            <Dialog.Close className={styles.close} aria-label="Close last week">
              <IconX aria-hidden="true" size={22} stroke={1.5} />
            </Dialog.Close>
          </header>
          <p className={styles.lead}>
            You focused for {length(WEEK_TOTALS.focused)} of the {length(WEEK_TOTALS.planned)} you
            planned. {BEST_DAY.weekday} was high water, and {HARDEST_DAY.weekday} ran shallow.
          </p>
          <Swell />
          <p className={styles.legend}>
            <span /> Focused
            <span /> Planned
          </p>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Planned</th>
                <th scope="col">Focused</th>
                <th scope="col">Tasks done</th>
              </tr>
            </thead>
            <tbody>
              {WEEK.map((day) => (
                <tr key={day.weekday}>
                  <th scope="row">{day.weekday}</th>
                  <td>{length(day.planned)}</td>
                  <td>{length(day.focused)}</td>
                  <td>
                    {day.done} of {day.tasks.length}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Week</th>
                <td>{length(WEEK_TOTALS.planned)}</td>
                <td>{length(WEEK_TOTALS.focused)}</td>
                <td>
                  {WEEK_TOTALS.done} of {WEEK_TOTALS.tasks}
                </td>
              </tr>
            </tfoot>
          </table>
          <h3>Where it flowed</h3>
          <ul className={styles.where}>
            {WEEK_CATEGORIES.map(({ id, name, focused }) => (
              <li key={id} data-category={id}>
                <span className={styles.chipIcon}>
                  <CategoryIcon id={id} />
                </span>
                <span>{name}</span>
                <span>{length(focused)}</span>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** Vision 2, Tide Coming In: the day as a river that the tasks float on. */
export function Vision() {
  const [view, show] = useView(["day", "week"])
  const lane = useRef<HTMLDivElement>(null)
  const planner = usePlanner({
    locate: (x, y) => {
      const box = lane.current?.getBoundingClientRect()
      const view = lane.current?.parentElement?.getBoundingClientRect()
      if (box === undefined || view === undefined) return null
      if (y < view.top - 24 || y > view.bottom + 24 || x < view.left || x > view.right) return null
      return DAY_START + ((x - box.left) / box.width) * DAY_MINUTES
    },
    settle: { duration: 520, easing: "cubic-bezier(0.22, 0.8, 0.3, 1)" },
  })
  const { totals } = planner
  return (
    <Tide
      planner={planner}
      styles={styles}
      className={styles.page ?? ""}
      mark={(id) => <CategoryIcon id={id} />}
      ghost={(task) => (
        <div className={styles.ghost} data-category={task.category}>
          <CategoryIcon id={task.category} />
          {task.title}
          <span>{length(task.minutes)}</span>
        </div>
      )}
    >
      <header className={styles.top}>
        <h1>
          <time dateTime={TODAY.iso}>
            {TODAY.weekday}, {TODAY.day} {TODAY.month}
          </time>
        </h1>
        <TextButton onClick={() => show("week", false)}>Last week</TextButton>
        <div className={styles.plan}>
          <div aria-hidden="true">
            <span style={{ transform: `scaleX(${totals.share})` }} />
          </div>
          <p>
            {length(Math.floor(totals.focused))} of {length(totals.planned)} focused, {totals.done}{" "}
            of {totals.count} tasks done
          </p>
        </div>
      </header>
      <main className={styles.main}>
        <Band lane={lane} />
        <Shelf />
        <Buoy />
        <FocusCard />
      </main>
      <WeekSheet open={view === "week"} onClose={() => show("day", false)} />
    </Tide>
  )
}
